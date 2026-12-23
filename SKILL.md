---
name: task-notify
description: |
  DSH 任务提醒插件（@local/dsh-task-notify）的开发与维护指南：架构、信号机制、
  代码地图、修改配方、验证流程与踩坑记录。修改这个插件的代码前必读；
  用户询问该插件的安装、配置、排错或扩展时也应参考。
  Development & maintenance guide for the DSH task-notify plugin — read
  before modifying its code.
---

# task-notify 插件开发与维护指南

> 单文件 skill。改这个插件的任何代码之前，先通读本文，尤其是「信号机制」和「坑清单」。
> 插件功能：agent 运行结束 / 需要用户选择 / 需要审批时，发浏览器系统通知 + 提示音；覆盖所有会话，子 agent 不提醒；默认仅页面失焦时提醒。

## 1. 架构总览（为什么长这样）

**纯客户端插件。** 通知引擎、设置存储、设置页全部在 `client.js`（浏览器模块）；host 侧 `index.js` 是空 `apply() {}`，唯一作用是把 client 模块带进页面。

**零裸导入原则（最重要的一条）。** `index.js` 和 `client.js` 里**永远不要**加
`import ... from '@deepseek-ai/...'`、`import ... from 'yaml'` 这类裸导入。原因：
通过"本地目录"安装的 bundle 走 pnpm link，Node 从 bundle 的**真实路径**（clone 到的位置）
向上解析裸导入，永远够不到 DSH 安装目录或 profile 的 node_modules → 激活直接报
`ERR_MODULE_NOT_FOUND`。允许的导入只有：`node:` 内置模块、client 工厂里的
`require('react')`（由浏览器模块加载器提供）。

> 历史教训（别再走一遍）：初版 host 侧 Config schema 用了 `@deepseek-ai/schemastery`，
> 靠 bundle 内手工符号链接才能解析；发布后别人 clone 安装必然失败。后来整体迁移到
> localStorage，彻底零依赖。**通知行为本来就是浏览器级的事，按浏览器存储反而更合理。**

**设置存 localStorage**（key：`dsh-task-notify`），每次事件触发时实时读取——所以改设置
立即生效，不用刷新。

**文件清单：**

| 文件 | 作用 |
|---|---|
| `client.js` | 全部功能：引擎、设置、设置页、声音、权限处理 |
| `index.js` | host 占位（空 apply），保持零依赖 |
| `cordis.patch.yml` | 插入插件行 `task-notify` |
| `package.json` | `dsh.client` 清单（platform/immediately/inject） |
| `locale/en.json`、`locale/zh.json` | 插件页的标题/描述元信息（meta.title 等） |
| `docs/DETAIL.md` | **GUI 插件详情页显示给用户看的文档** |
| `README.md` | 仓库主页文档（安装、安全上下文前提、排错） |
| `icon.svg` | 插件图标 |

## 2. 代码地图（client.js 内部结构）

```
window.__ModuleLoader__.load({ id, factory(require) })   ← 浏览器模块注册，id 必须等于包名
├─ 常量：NS('taskNotify') / ROW_KEY / STORAGE_KEY / DEFAULTS
├─ ZH / EN        —— 文案字典（通知正文、设置页、测试结果提示）
├─ CSS            —— 注入 <style>，全部用 --dsw-alias-* 主题令牌
├─ readSettings() / writeSetting()   —— localStorage 读写，异常回退默认值
├─ SwitchControl  —— 自绘开关（role="switch" + aria-checked，不用 UI 库）
├─ TaskNotifyConfig —— 设置页组件（props: view/onTest/t）
└─ factory 返回 { inject: [...], apply(ctx) }
   ├─ locale 注册 + 样式注入（都在 ctx.effect 里，返回清理函数）
   ├─ 通知引擎：
   │   pageFocused / playSound / requestPermission / openSession
   │   showNotification / notify / evaluate(seenRunning, seenPending, seeded)
   │   └─ ctx.uiSession.sessionStatus 订阅（核心信号源，见 §3）
   └─ 设置页注册：plugins.row.config 槽位（见 §3.4）
```

`inject: ['sessions', 'uiSession', 'uiSession.sessionStatus', 'slots', 'locale']`
——cordis 服务注入，缺一个插件就不会激活（这是有意的：信号源必须存在）。

## 3. 信号机制（核心，改通知逻辑前必读）

### 3.1 数据源：`ctx.uiSession.sessionStatus`

DSH 自带的共享会话状态表（`dsh-client-ui-session-status` 包提供），**覆盖所有会话**
（包括没在主视图打开的）。用法：

```js
const status = ctx.uiSession.sessionStatus
status.subscribe(check)          // 状态变化时回调
status.getSnapshot()             // Map<SessionId, SessionStatus>
// SessionStatus = { running, pendingInteraction, completionUnread, completionFailed }
```

### 3.2 三类事件的检测方式

| 事件 | 检测 | 说明 |
|---|---|---|
| Agent 运行结束 | `running` 从 `true` → `false` 的跃迁 | host 的 `api-session/status` 事件驱动；页面加载时从会话列表 seed |
| 需要选择 | `pendingInteraction` 从 `undefined` → 有值，或 `key` 变化 | `kind` 为 `'question'`（ask_user_question）或 `'plan-review'`（计划评审） |
| 需要审批 | 同上 | `kind === 'approval'` |

**⚠️ 不要用 `completionUnread` 检测"运行结束"**：它对"正在主视图查看的会话"不置位
（用户正看着，不算未读），且手动标记未读也会置位（误报）。`running` 跃迁才是干净的
turn/end 信号，且不受页面焦点影响——焦点门控由我们自己控制（见 3.3）。

### 3.3 过滤与门控（evaluate + notify）

- **子 agent 过滤**：`sessions.list.getSnapshot().byId[id].origin === 'subagent'` → 跳过。
  用户明确要求子 agent 不提醒，别删这个过滤。
- **无列表行的会话跳过**：`byId[id]` 不存在时 origin 未知（可能是还没加载的子 agent），跳过。
- **seeded 标志**：第一次 evaluate 只记录状态、**不通知**——避免页面加载/HMR 注入时
  对历史状态误报。保持这个语义。
- **焦点门控**（notify 内）：`onlyWhenAway`（默认开）且 `document.hasFocus()` → 不提醒。
  判断发生在事件时刻，不是订阅时刻。
- **去重**：Notification 的 `tag = task-notify:<sessionId>:<kind>`，同 tag 新通知替换旧的。
- **点击行为**：`window.focus()` + `ctx.get('uiWorkspace')?.openSession(sessionId)`（尽力而为）。

### 3.4 设置页（plugins.row.config 槽位）

```js
ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
  name: 'plugins.row.config',
  key: '@local/dsh-task-notify#task-notify',   // 格式：<包名>#<patch 行 id>
  locale: NS,                                   // 注册后组件 props 里会有 t
  inject: () => ({ onTest: testNotification }), // 注入的键成为组件 props
}, TaskNotifyConfig))
```

- 槽位由插件管理器声明；owner 渲染时传 `{ view: 'summary' | 'page', form }`。
  `view === 'summary'` 渲染一句话简介（插件列表卡片上），`'page'` 渲染完整设置页。
- 组件里 `t` 是 locale 绑定函数：`t('key', { title })`，`{name}` 占位符插值；
  字典缺失时回退链最后到 `en`。
- 用户入口：插件页 → 任务提醒 → `task-notify` 行 → 配置。

### 3.5 权限与安全上下文（requestPermission）

检查顺序：`isSecureContext === false` → `'insecure'`（设置页直接显示解决办法）→
`Notification` 未定义 → `'unsupported'` → 已 granted/denied → 否则请求。
**HTTP + IP 地址（如 http://192.168.123.99:3080）不是安全上下文，Chrome 彻底禁用
Notification API**——这是本项目用户实测踩过的最大坑，README/DETAIL/设置页三处都有提示。
权限按 origin 隔离，换地址要重新授权。

## 4. 常见修改配方

### 4.1 改通知文案
改 `client.js` 顶部的 `ZH` / `EN` 字典。键名约定：`body.<kind>`（通知正文）、
`testResult.*`（测试结果）、设置页文案。插值用 `{title}` 这类占位符。
**两种语言都要改**，漏了会回退英文。

### 4.2 加一个设置项
1. `DEFAULTS` 加默认值；
2. `readSettings()` 里加解析（注意 `!== false` 的默认方向）；
3. `TaskNotifyConfig` 里加一行 `SwitchControl`（或别的控件）；
4. 在 `notify()` 的门控处使用它。
localStorage 结构变了不用迁移——读不到就回默认值。

### 4.3 加一种新的触发事件
1. 在 `evaluate()` 里找到（或新增）信号源，仿照现有跃迁检测写状态跟踪
   （`seenXxx` Map + `seeded` 保护）；
2. `notify(id, '<新kind>')`；
3. `ZH`/`EN` 加 `body.<新kind>` 文案；
4. 同步更新 `docs/DETAIL.md` 和 `README.md` 的触发事件列表（用户看的文档）。

### 4.4 改提醒时机/门控
只动 `notify()` 开头的门控段。想加"免打扰时段"之类的，也在这里读设置做判断。

### 4.5 改提示音
`playSound(force)`：WebAudio 双音（880Hz→659Hz，0.4s）。`force=true` 无视声音开关
（测试按钮用）。注意 AudioContext 在用户首次交互前可能被浏览器挂起——resume 失败
静默忽略，测试按钮（有用户手势）是兜底。

### 4.6 改通知点击行为
`showNotification()` 的 `onclick`。目前：聚焦窗口 + 打开会话。

## 5. 修改后的验证流程（必做）

1. **语法**：`node --check index.js && node --check client.js`
2. **送达方式**：
   - 只改 `client.js` → Client HMR 自动推到已打开的页面，**不用重装**；
   - 改了 `index.js` / `package.json` / `cordis.patch.yml` → 必须重装：
     `plugin_manager` 的 `remove_bundle` + `install_bundle`（target 指向 bundle 目录），
     或重启 DSH。
3. **行状态**：插件页确认 `task-notify` 行存在且启用（host 侧报错会显示在行上）。
4. **设置页**：配置页三个开关 + "发送测试通知"能弹权限框、出通知、出声。
5. **真实事件**：切走到别的标签页 → 发条消息给 agent → 运行结束后应收到通知。
6. **控制台**：无 `[task-notify]` 开头的报错。

## 6. 坑清单（全部实测踩过或验证过）

1. **安全上下文**：HTTP+IP 地址下 Notification API 被 Chrome 禁用（有声无通知、无授权
   入口）。解法：`chrome://flags/#unsafely-treat-insecure-origin-as-secure` 加地址重启，
   或 localhost/HTTPS。改通知相关代码时别破坏 `isSecureContext` 检测。
2. **零裸导入**（见 §1）——发布可用性的生死线。
3. **别用 `completionUnread` 检测运行结束**（见 §3.2）。
4. **seeded 语义别动**——否则页面加载即误报轰炸。
5. **子 agent 过滤别删**——用户明确要求。
6. **client.js 是浏览器直接执行的普通 JS**：没有 TS/JSX/构建步骤，别引入需要编译的语法。
7. **不用 UI 组件库**（`dsh-client-ui-primitives` 等）：插件规范禁止加载其他 Harness
   Client 包，开关/按钮都自己写（照 `SwitchControl` 的样子扩展）。
8. **样式只用 `--dsw-alias-*` 主题令牌**，字面颜色仅用于图标类美术资源。
9. **localStorage 按浏览器隔离**：换浏览器/设备/清站点数据后设置回默认，这是已知且接受的行为。
10. **host 侧改动不热重载**：改完 index.js 记得重装（§5.2）。
11. **locale JSON（meta.title/description）与 client.js 里的 ZH/EN 字典是两回事**：
    前者是插件页元信息，后者是运行时文案，改文案别改混。
12. **Android 上网页通知被平台层面禁用**（Chrome/Edge/Firefox 全都一样）：
    `new Notification()` 抛 TypeError、`requestPermission()` 直接返回 `'denied'` 且不弹窗——
    和"用户手动拒绝"无法区分，所以插件用 UA 检测（`isAndroid()`），在 `requestPermission`
    里最先返回 `'android'`，设置页显示 `testResult.android` 诚实文案。**别试图用权限逻辑
    "修复"它**——任何权限/设置改动都无效。唯一能到手机通知栏的是 Service Worker +
    Web Push（本插件未实现）：Chrome Android 需装成 PWA 才可靠（DSH 前端已带
    manifest.webmanifest），Edge Android 的 Web Push 投递 2026 年仍有已知故障，
    推送经 FCM 中转（载荷 E2E 加密、元数据过 Google），host 需能出外网。
    iOS Safari 16.4+ 仅支持已安装 PWA 的网页通知。

## 7. 发布流程

1. 改代码 → 按 §5 验证；
2. 同步文档：`README.md`（用户视角）、`docs/DETAIL.md`（插件详情页）；
3. 需要的话 bump `package.json` 的 version；
4. `git add -A && git commit && git push`（remote 已是 SSH：
   `git@github.com:zerorooot/dsh-task-notify.git`，分支 `main`）；
5. 已装用户通过插件页更新/重装。

## 8. 关键 API 速查

| API | 用途 |
|---|---|
| `ctx.uiSession.sessionStatus` | 会话状态表（running/pendingInteraction），subscribe + getSnapshot |
| `ctx.sessions.list.getSnapshot().byId[id]` | 会话行：displayTitle、origin（过滤 subagent） |
| `ctx.locale.register(NS, { zh, en })` / `ctx.locale.bind(NS)` | 文案注册 / 绑定 t 函数 |
| `ctx.slots.inject(槽名, () => ctx.slots.register(opts, 组件))` | 槽位注册（effects 包裹，自动清理） |
| `ctx.get('uiWorkspace')?.openSession(id)` | 打开会话（尽力而为，可能不存在） |
| `ctx.effect(fn, '名字')` | 注册资源并拿清理函数；返回的清理函数必须返回 |
| Notification API | 仅安全上下文可用；permission: default/granted/denied |
| `window.isSecureContext` | 安全上下文判断 |

主题令牌常用：`--dsw-alias-label-primary/secondary/tertiary/caption`、
`--dsw-alias-state-business-primary`、`--dsw-alias-state-error-primary`、
`--dsw-alias-interactive-bg-hover`、`--dsw-alias-bg-base`、`--dsw-alias-label-dimmed`。
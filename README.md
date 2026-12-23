# Task notifications 任务提醒

`@local/dsh-task-notify` — DeepSeek Harness（DSH）插件：当 Agent 需要你处理时发送浏览器系统通知和提示音，即使 DSH 页面不在前台也能注意到。

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin: sends a browser notification and a sound when an agent needs you, even when the DSH page is not focused.

## 触发事件 Triggers

覆盖所有会话（包括未在主视图打开的会话），子 agent 会话不提醒：

- **Agent 运行结束** — 一轮回复完成、agent 停下来
- **需要你选择** — agent 在等你回答 `ask_user_question` 或评审计划
- **需要审批** — 有工具调用/命令在等审批

Covers every session (including ones not open in the main view); subagent sessions never notify.

## ⚠️ 重要前提：访问地址必须是"安全上下文" Important prerequisite

**Chrome 只在安全上下文（HTTPS、`localhost`、`127.0.0.1`）中开放 Notification API。**

如果你通过 **HTTP + IP 地址**访问 DSH（例如 `http://192.168.123.99:3080`），Chrome 会在此类地址上**彻底禁用系统通知**。典型症状：

- ✅ 能听到提示音（Web Audio 不需要权限）
- ❌ 系统通知永远不弹，浏览器里也找不到允许通知的入口

**Chrome only exposes the Notification API in secure contexts (HTTPS, `localhost`, `127.0.0.1`).** On an **HTTP + IP origin** (e.g. `http://192.168.123.99:3080`) Chrome disables system notifications entirely: the sound plays but no notification can ever appear, and no allow/deny entry shows up in the browser.

### 解决办法 Solution（以 `http://192.168.123.99:3080` 为例）

用 Chrome 官方的例外开关把该地址标记为安全来源：

1. 地址栏打开 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
   （搜 "**Insecure origins treated as secure**" / 中文版"**将不安全来源视为安全**"）
2. 设为 **Enabled**，并在文本框中填入你的 DSH 地址（含端口），如 `http://192.168.123.99:3080`
3. 点右下角 **Relaunch** 重启 Chrome
4. 重新打开 DSH → **插件 → 任务提醒 → `task-notify` 行 → 配置 → 发送测试通知** → 在权限弹窗中选 **允许**

Mark the origin as secure with Chrome's official flag:

1. Open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
2. Set it to **Enabled** and add your DSH origin (with port), e.g. `http://192.168.123.99:3080`
3. Click **Relaunch**
4. Reopen DSH → **Plugins → Task notifications → the `task-notify` row → configure → Send a test notification** → choose **Allow**

> 注意：通知权限按"来源"隔离。换用别的地址（如从 IP 换到 localhost）后需要重新授权一次。
> Notification permission is per-origin: after switching addresses (e.g. IP → localhost), grant it once again.

### 移动端通知 / Mobile notifications

**Android 的 Chrome / Edge / Firefox 在平台层面禁用了网页 Notification API**（MDN 明确说明这在移动端不会改变：移动网页不在后台运行，而后台正是通知的核心场景）。表现为：点"发送测试通知"只有声音、没有通知，权限请求直接返回"拒绝"且不弹窗。**这是平台限制，不是配置问题，任何设置都打不开。**

**Android Chrome/Edge/Firefox disable the web Notification API platform-wide** (MDN: this is unlikely to change — mobile pages don't run in the background, which is the core notification use case). Symptom: the test button yields sound but no notification, and the permission request returns "denied" with no prompt. **This is a platform limitation, not a configuration problem — no setting can enable it.**

唯一可能到达手机通知栏的网页机制是 **Service Worker + Web Push**，但当前限制很多，本插件**未实现**：

- **Chrome Android**：需把站点"添加到主屏幕"（安装为 PWA）后，后台推送才可靠；普通标签页切后台后 Service Worker 会被回收。DSH 前端已自带 PWA manifest，算是有基础。
- **Edge Android**：Web Push 投递存在已知故障（2026 年多个报告，至今未修复），即使实现正确也大概率收不到。
- 推送经 Google FCM 通道中转（消息载荷端到端加密，但发送时间等元数据经过 Google 服务器），且 DSH 主机需要能访问外网。

The only mechanism that can reach the Android notification shade is **Service Worker + Web Push**; this plugin does **not** implement it, and current caveats are significant:

- **Chrome Android**: reliable background push requires the site installed as a PWA ("Add to Home screen"); a normal tab's Service Worker is reclaimed in the background. The DSH frontend already ships a PWA manifest, so the groundwork exists.
- **Edge Android**: Web Push delivery has a known, unresolved failure (multiple 2026 reports) — even a correct implementation likely won't deliver.
- Push relays through Google FCM (payload end-to-end encrypted; metadata such as timing passes through Google's servers), and the DSH host needs outbound internet.

> iOS 备注：Safari 16.4+ 支持网页通知，但仅限"添加到主屏幕"的 PWA；普通 Safari 标签页同样收不到。
> iOS note: Safari 16.4+ supports web notifications, but only for PWAs added to the Home Screen; ordinary Safari tabs receive nothing.

## 安装 Install

**前提 / Requires:** 一台正在运行的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（Web 版）。本插件零运行时依赖 / zero runtime dependencies.

### 方式一：GUI 安装（推荐，一步完成）/ Method 1: GUI (recommended, one step)

1. 打开 DSH Web GUI → **插件（Plugins）** → **添加插件（Add plugin）**
2. 输入 `github:zerorooot/dsh-task-notify`（或仓库地址 `https://github.com/zerorooot/dsh-task-notify`），确认安装
3. 安装完成后插件自动启用，无需其他操作

1. In the DSH Web GUI open **Plugins → Add plugin**
2. Enter `github:zerorooot/dsh-task-notify` (or the repo URL `https://github.com/zerorooot/dsh-task-notify`) and confirm
3. The plugin installs and enables automatically — nothing else needed

### 方式二：命令行 / Method 2: CLI

```sh
dsh plugin --profile web add github:zerorooot/dsh-task-notify
```

`--profile web` 对应 Web 版默认 profile；其他 profile 请替换名称。注意该命令是底层的 pnpm 透传——它把插件包装进 profile，但**不会自动启用 bundle**：装完后到 **插件（Plugins）** 页面把 **任务提醒（Task notifications）** 启用一下即可。

`--profile web` matches the web edition's default profile; substitute your own profile name otherwise. Note this command is a low-level pnpm passthrough — it installs the package into the profile but does **not** enable the bundle itself: afterwards open the **Plugins** page and enable **Task notifications** (one click).

### 方式三：本地目录（开发者）/ Method 3: local directory (developers)

```sh
git clone https://github.com/zerorooot/dsh-task-notify.git
```

然后 **插件 → 添加插件 → 选择 clone 出来的目录**（或让 DSH agent 执行 `plugin_manager` 的 `install_bundle`，`target` 指向该目录的绝对路径）。改代码后无需重装，DSH 会自动热重载。

Then **Plugins → Add plugin → pick the cloned directory** (or have a DSH agent run `plugin_manager` `install_bundle` with that directory's absolute path). Edits hot-reload without reinstalling.

### 安装后首次设置 / First-time setup after installing

打开 **插件 → 任务提醒 → `task-notify` 行 → 配置 → 发送测试通知**，在浏览器弹窗中允许通知权限。用 HTTP + IP 地址访问的用户请先看上方"重要前提"。

Open **Plugins → Task notifications → the `task-notify` row → configure → Send a test notification** and allow the browser permission prompt. If you reach DSH over an HTTP + IP origin, read the "Important prerequisite" section above first.

## 配置 Settings

**插件 → 任务提醒 → `task-notify` 行 → 配置**：

| 配置项 | 默认 | 说明 |
|---|---|---|
| 启用提醒 enabled | 开 | 总开关 |
| 仅页面失焦时提醒 onlyWhenAway | 开 | 开：仅 DSH 页面不在前台时提醒；关：任何时候都提醒 |
| 提示音 sound | 开 | 通知同时播放提示音 |
| 发送测试通知 | — | 请求通知权限并发一条测试通知 |

点击系统通知会聚焦窗口并打开对应会话。

> 设置保存在**当前浏览器的 localStorage** 中（键 `dsh-task-notify`），不随 DSH 配置同步，也不跨浏览器/设备。对"浏览器提醒"这类行为来说，按浏览器存储正好合适。

Clicking a notification focuses the window and opens the related session.

> Settings live in **this browser's localStorage** (key `dsh-task-notify`); they do not sync with DSH configuration and do not carry across browsers or devices. For browser-level reminder behavior, per-browser storage is a good fit.

## 故障排查 Troubleshooting

| 现象 | 原因与处理 |
|---|---|
| 有声音、无通知，浏览器无授权入口 | 地址不是安全上下文 → 见上方"重要前提" |
| Android 上只有声音、提示"平台禁用" | 平台限制，无解 → 见上方"移动端通知" |
| 提示"浏览器已拒绝通知权限" | `chrome://settings/content/notifications` 里把该站点改回"允许"，再点测试按钮 |
| 通知发了但看不到横幅 | 检查系统级设置：Windows 专注助手/勿扰；macOS 系统设置 → 通知 → Google Chrome |
| 设置页开关不生效 | 确认插件行处于启用状态（插件列表里 `task-notify` 行的开关） |

| Symptom | Cause & fix |
|---|---|
| Sound but no notification, no allow entry | Not a secure context → see "Important prerequisite" above |
| Sound only on Android, "platform disabled" message | Platform limitation, no fix → see "Mobile notifications" above |
| "The browser denied notification permission" | Set the site back to Allow in `chrome://settings/content/notifications`, retry |
| Notification sent but no banner | Check OS-level focus/notification settings |
| Settings toggles have no effect | Make sure the `task-notify` row is enabled in the Plugins list |

## 已知限制 Limits

- DSH 标签页必须保持打开；标签页关闭后插件无法工作、收不到任何提醒。
- 通知正文只含会话名和事件类型，不含对话内容（锁屏安全）。
- 声音在后台标签页可播放，但要求系统未静音。
- 设置按浏览器存储（localStorage），不跨设备同步。

- The DSH browser tab must stay open; a closed tab stops the plugin.
- Notification bodies carry the session name and event type only, never conversation content.
- The sound needs the system volume unmuted; background tabs can still play it.
- Settings are per-browser (localStorage) and do not sync across devices.

## 开发与维护 Development & maintenance

修改这个插件前，请先读仓库根目录的 **[SKILL.md](SKILL.md)**：架构与设计决策、信号机制、
代码地图、常见修改配方、验证流程、踩坑清单都在里面（单文件 skill，中英混排）。

Before modifying this plugin, read **[SKILL.md](SKILL.md)** at the repo root: architecture
and design decisions, the signal mechanism, code map, modification recipes, verification
checklist, and hard-won pitfalls.

## 许可 License

[MIT](LICENSE) © 2026 zerorooot
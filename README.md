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

## 安装 Install

**前提：已安装并运行 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（Web 版）。** 本插件零依赖，从任意本地目录安装均可。

1. Clone 或下载本仓库到本地任意目录：

   ```sh
   git clone https://github.com/zerorooot/dsh-task-notify.git
   ```

2. 打开 DSH Web GUI → **插件（Plugins）** → **添加插件（Add plugin）** → 选择本目录。
   （也可以让 DSH 里的 agent 执行 `plugin_manager` 的 `install_bundle`，`target` 指向本目录的绝对路径。）

3. 安装后打开 **插件 → 任务提醒 → `task-notify` 行 → 配置**，点 **"发送测试通知"** 并在浏览器弹窗中允许通知权限。

**Install.** Requires a running DeepSeek Harness (web). The plugin has zero runtime dependencies and installs from any local directory:

1. Clone or download this repo to any local directory:

   ```sh
   git clone https://github.com/zerorooot/dsh-task-notify.git
   ```

2. In the DSH Web GUI open **Plugins → Add plugin** and pick this directory.
   (Or have a DSH agent run `plugin_manager` `install_bundle` with `target` pointing at this directory's absolute path.)

3. After installing, open **Plugins → Task notifications → the `task-notify` row → configure**, click **Send a test notification**, and allow the browser permission prompt.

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
| 提示"浏览器已拒绝通知权限" | `chrome://settings/content/notifications` 里把该站点改回"允许"，再点测试按钮 |
| 通知发了但看不到横幅 | 检查系统级设置：Windows 专注助手/勿扰；macOS 系统设置 → 通知 → Google Chrome |
| 设置页开关不生效 | 确认插件行处于启用状态（插件列表里 `task-notify` 行的开关） |

| Symptom | Cause & fix |
|---|---|
| Sound but no notification, no allow entry | Not a secure context → see "Important prerequisite" above |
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

## 许可 License

[MIT](LICENSE) © 2026 zerorooot
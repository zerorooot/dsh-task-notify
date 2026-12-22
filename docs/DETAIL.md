# Task notifications 任务提醒

Sends a browser notification and a sound when an agent needs you, even when the DSH page is not focused.

当 Agent 需要你处理时（哪怕 DSH 页面不在前台），发送浏览器通知和提示音。

## What it does 功能

Watches the shared Session status table and notifies for **every session** (including sessions not open in the main view):

- **Agent run finished** — a session's agent stopped running after a turn.
- **Your choice is needed** — the agent is waiting on `ask_user_question` or a plan review.
- **Approval needed** — a tool call or command is waiting for approval.

通知三种事件（覆盖所有会话，包括未在主视图打开的会话）：Agent 运行结束、需要你选择、需要审批。

Subagent sessions never notify. 子 Agent 会话不会触发通知。

## Settings 设置

Open **Plugins → Task notifications → the `task-notify` row → configure**:

- **Enable notifications / 启用提醒** — master switch.
- **Only when the page is not focused / 仅页面失焦时提醒** — on (default): notify only while the DSH page is not focused; off: always notify.
- **Sound / 提示音** — play a short tone alongside a notification.
- **Send a test notification / 发送测试通知** — requests the Chrome notification permission and sends one test notification.

Settings persist in this browser's localStorage; they do not sync with DSH configuration. 设置保存在当前浏览器的 localStorage 中，不随 DSH 配置同步。

Notification clicks focus the window and open the related session. 点击通知会聚焦窗口并打开对应会话。

## Limits 限制

- **The page address must be a secure context.** Chrome only enables system notifications on HTTPS, `localhost`, or `127.0.0.1`. On an HTTP + IP origin (e.g. `http://192.168.123.99:3080`) notifications are disabled by the browser: the sound plays but no notification can appear. Fix it by adding the origin to "Insecure origins treated as secure" in `chrome://flags` and relaunching, or by using localhost/HTTPS. See the package README for steps. **页面地址必须是安全上下文**：Chrome 只在 HTTPS/localhost/127.0.0.1 上开放系统通知；HTTP + IP 地址（如 `http://192.168.123.99:3080`）下通知会被浏览器禁用（只剩声音）。解决办法：在 `chrome://flags` 的 "Insecure origins treated as secure" 中添加该地址并重启 Chrome，或改用 localhost/HTTPS。详见包内 README。
- The DSH browser tab must stay open. A closed tab stops the plugin; nothing is delivered. 标签页关闭后无法提醒。
- System notifications require the Chrome site permission for this origin. If denied, only the sound plays; re-allow it in Chrome site settings. 系统通知需要 Chrome 站点权限；被拒时只剩声音。
- The sound needs the system volume unmuted; background tabs can still play it. 声音需要系统未静音。
- Notification bodies carry the session name and event type only, never conversation content. 通知正文只含会话名和事件类型，不含对话内容。
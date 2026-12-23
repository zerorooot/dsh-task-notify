/**
 * Task notifications for the DSH web page.
 *
 * Watches the shared Session status table (`uiSession.sessionStatus`) and, when
 * an agent run ends or a session starts waiting for the user (approval,
 * question, plan review), sends a system notification and plays a tone.
 * Subagent sessions are excluded. Notifications are gated by the
 * `onlyWhenAway` setting: by default they fire only while the page is not
 * focused. Clicking a notification focuses the window and opens the session.
 *
 * Settings persist in the browser's localStorage (per browser profile, which
 * matches where notifications are a browser concern). The package has no host
 * configuration and no runtime dependencies, so it installs from any local
 * directory. The settings page renders in the Plugins page's row configuration.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-task-notify',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState } = React

    const NS = 'taskNotify'
    const ROW_KEY = '@local/dsh-task-notify#task-notify'
    const STORAGE_KEY = 'dsh-task-notify'
    const DEFAULTS = { enabled: true, onlyWhenAway: true, sound: true }

    /**
     * Android browsers disable the web Notification API platform-wide (the
     * constructor throws and requestPermission() resolves 'denied' with no
     * prompt). That failure is indistinguishable from a user denial, so detect
     * the platform by user agent and report it honestly instead.
     */
    const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent ?? '')

    const ZH = {
      'notify.title': 'DSH 任务提醒',
      'body.done': '「{title}」：Agent 运行结束',
      'body.question': '「{title}」：需要你选择',
      'body.approval': '「{title}」：需要审批',
      'summary': 'Agent 运行结束或需要你处理时，发送浏览器通知和提示音。',
      'enabled': '启用提醒',
      'enabled.desc': '总开关。关闭后不再发送任何通知或声音。',
      'onlyWhenAway': '仅页面失焦时提醒',
      'onlyWhenAway.desc': '开启：只有 DSH 页面不在前台时才提醒；关闭：任何时候都提醒。',
      'sound': '提示音',
      'sound.desc': '发送通知时播放一声提示音。',
      'test': '发送测试通知',
      'test.desc': '请求通知权限并发送一条测试通知；同时播放提示音。',
      'test.body': '这是一条测试通知。能看到它，说明提醒功能工作正常。',
      'testResult.granted': '通知权限已允许，测试通知已发送。',
      'testResult.denied': '浏览器已拒绝通知权限，只会播放声音。可在 Chrome 的站点设置中重新允许。',
      'testResult.default': '已向浏览器请求通知权限，请在弹窗中选择允许。',
      'testResult.unsupported': '当前浏览器不支持系统通知，只会播放声音。',
      'testResult.insecure': '当前地址不是安全上下文（HTTP 且非 localhost），Chrome 在此类地址上禁用了系统通知。解决办法：在 chrome://flags 搜索 "Insecure origins treated as secure"，添加当前地址并重启浏览器；或改用 localhost/HTTPS 访问。',
      'testResult.android': 'Android 浏览器（Chrome/Edge/Firefox）在平台层面禁用了网页系统通知——这不是权限问题，任何设置都无法开启。声音仍会正常播放。手机通知栏的唯一途径是 Service Worker + Web Push，限制较多，详见 README 的"移动端通知"一节。',
      'storageHint': '设置保存在当前浏览器（localStorage），不随 DSH 配置同步。',
    }

    const EN = {
      'notify.title': 'DSH task',
      'body.done': '"{title}": agent run finished',
      'body.question': '"{title}": your choice is needed',
      'body.approval': '"{title}": approval needed',
      'summary': 'Sends a browser notification and a sound when an agent finishes or needs you.',
      'enabled': 'Enable notifications',
      'enabled.desc': 'Master switch. While off, no notification or sound is sent.',
      'onlyWhenAway': 'Only when the page is not focused',
      'onlyWhenAway.desc': 'On: notify only while the DSH page is not focused. Off: always notify.',
      'sound': 'Sound',
      'sound.desc': 'Play a short tone alongside a notification.',
      'test': 'Send a test notification',
      'test.desc': 'Requests notification permission and sends one test notification; also plays the tone.',
      'test.body': 'This is a test notification. Seeing it means the reminder works.',
      'testResult.granted': 'Notification permission granted; the test notification was sent.',
      'testResult.denied': 'The browser denied notification permission; only the sound plays. Re-allow it in Chrome site settings.',
      'testResult.default': 'Notification permission was requested; choose Allow in the browser prompt.',
      'testResult.unsupported': 'This browser does not support system notifications; only the sound plays.',
      'testResult.insecure': 'This address is not a secure context (HTTP on a non-localhost origin), so Chrome disables system notifications here. Add this origin to "Insecure origins treated as secure" in chrome://flags and relaunch, or use localhost/HTTPS.',
      'testResult.android': 'Android browsers (Chrome/Edge/Firefox) disable web system notifications platform-wide — this is not a permission issue and cannot be enabled in any setting. The sound still plays. The only route to the Android notification shade is Service Worker + Web Push, with many caveats; see the "Mobile notifications" section in the README.',
      'storageHint': 'Settings live in this browser (localStorage) and do not sync with DSH configuration.',
    }

    const CSS = `
.${NS}-page { display: flex; flex-direction: column; gap: 4px; max-width: 620px; }
.${NS}-summary { color: var(--dsw-alias-label-secondary); font-size: 13px; margin: 0; }
.${NS}-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-interactive-bg-hover); }
.${NS}-rowText { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.${NS}-label { color: var(--dsw-alias-label-primary); font-size: 13px; }
.${NS}-desc { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 1.5; }
.${NS}-switch { position: relative; width: 36px; height: 20px; flex-shrink: 0; padding: 0; border: none; border-radius: 10px; cursor: pointer; background: var(--dsw-alias-label-dimmed); transition: background 0.15s ease; }
.${NS}-switchOn { background: var(--dsw-alias-state-business-primary); }
.${NS}-switch:disabled { opacity: 0.5; cursor: default; }
.${NS}-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 8px; background: var(--dsw-alias-bg-base); transition: transform 0.15s ease; }
.${NS}-switchOn .${NS}-knob { transform: translateX(16px); }
.${NS}-button { flex-shrink: 0; padding: 5px 12px; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary-foreground); }
.${NS}-button:hover { filter: brightness(1.08); }
.${NS}-hint { color: var(--dsw-alias-label-caption); font-size: 12px; margin-top: 8px; }
`

    /** Read the persisted settings; malformed or unavailable storage falls back to defaults. */
    const readSettings = () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return { ...DEFAULTS }
        const parsed = JSON.parse(raw)
        return {
          enabled: parsed?.enabled !== false,
          onlyWhenAway: parsed?.onlyWhenAway !== false,
          sound: parsed?.sound !== false,
        }
      } catch {
        return { ...DEFAULTS }
      }
    }

    /** Persist one setting field; storage-unavailable environments keep defaults silently. */
    const writeSetting = (field, value) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readSettings(), [field]: value }))
      } catch {
        // Private mode or quota errors: the toggle still updates this page's state.
      }
    }

    function SwitchControl(props) {
      const { NS: ns, checked, disabled, label, desc, onChange } = props
      return h('div', { className: `${ns}-row` },
        h('div', { className: `${ns}-rowText` },
          h('div', { className: `${ns}-label` }, label),
          desc === undefined ? null : h('div', { className: `${ns}-desc` }, desc),
        ),
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          disabled,
          className: `${ns}-switch${checked ? ` ${ns}-switchOn` : ''}`,
          onClick: () => onChange(!checked),
        }, h('span', { className: `${ns}-knob` })),
      )
    }

    /** The Plugins page row configuration: three switches and the test button. */
    function TaskNotifyConfig(props) {
      const { view, onTest, t } = props
      const tt = typeof t === 'function' ? t : (key) => key
      const [settings, setSettings] = useState(readSettings)
      const [testState, setTestState] = useState(null)
      const update = (field, value) => {
        writeSetting(field, value)
        setSettings((previous) => ({ ...previous, [field]: value }))
      }
      if (view === 'summary') {
        return h('p', { className: `${NS}-summary` }, tt('summary'))
      }
      return h('div', { className: `${NS}-page` },
        h(SwitchControl, {
          NS, checked: settings.enabled,
          label: tt('enabled'), desc: tt('enabled.desc'),
          onChange: (next) => update('enabled', next),
        }),
        h(SwitchControl, {
          NS, checked: settings.onlyWhenAway,
          label: tt('onlyWhenAway'), desc: tt('onlyWhenAway.desc'),
          onChange: (next) => update('onlyWhenAway', next),
        }),
        h(SwitchControl, {
          NS, checked: settings.sound,
          label: tt('sound'), desc: tt('sound.desc'),
          onChange: (next) => update('sound', next),
        }),
        h('div', { className: `${NS}-row` },
          h('div', { className: `${NS}-rowText` },
            h('div', { className: `${NS}-label` }, tt('test')),
            h('div', { className: `${NS}-desc` }, testState === null ? tt('test.desc') : tt(testState)),
          ),
          h('button', {
            type: 'button',
            className: `${NS}-button`,
            onClick: () => { setTestState(null); void onTest().then(setTestState) },
          }, tt('test')),
        ),
        h('div', { className: `${NS}-hint` }, tt('storageHint')),
      )
    }

    return {
      inject: ['sessions', 'uiSession', 'uiSession.sessionStatus', 'slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'task-notify: locale')
        ctx.effect(() => {
          const style = document.createElement('style')
          style.textContent = CSS
          document.head.append(style)
          return () => style.remove()
        }, 'task-notify: styles')

        // ---- notification engine -------------------------------------------------
        const pageFocused = () => typeof document !== 'undefined' && document.hasFocus()
        let audio = undefined
        let permissionAsked = false

        /** @param force - play regardless of the sound setting (test button). */
        const playSound = (force) => {
          if (!force && !readSettings().sound) return
          try {
            const Ctor = window.AudioContext ?? window.webkitAudioContext
            if (typeof Ctor !== 'function') return
            audio ??= new Ctor()
            if (audio.state === 'suspended') audio.resume().catch(() => {})
            const start = audio.currentTime
            const osc = audio.createOscillator()
            const gain = audio.createGain()
            osc.type = 'sine'
            osc.frequency.setValueAtTime(880, start)
            osc.frequency.setValueAtTime(659.25, start + 0.13)
            gain.gain.setValueAtTime(0.0001, start)
            gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02)
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4)
            osc.connect(gain)
            gain.connect(audio.destination)
            osc.start(start)
            osc.stop(start + 0.45)
          } catch {
            // Audio unavailable or blocked until a user gesture; the test button covers that path.
          }
        }

        /** @returns the permission state after any request this call was allowed to make. */
        const requestPermission = async (interactive) => {
          if (isAndroid()) return 'android'
          if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure'
          if (typeof Notification === 'undefined') return 'unsupported'
          if (Notification.permission === 'granted') return 'granted'
          if (Notification.permission === 'denied') return 'denied'
          if (!interactive && permissionAsked) return 'default'
          permissionAsked = true
          try {
            return await Notification.requestPermission()
          } catch {
            return 'denied'
          }
        }

        const openSession = (sessionId) => {
          try {
            const workspace = ctx.get('uiWorkspace')
            if (workspace !== undefined && typeof workspace.openSession === 'function') {
              workspace.openSession(sessionId)
            }
          } catch {
            // Navigation is best-effort; the window focus below still helps.
          }
        }

        const showNotification = (title, body, tag, sessionId) => {
          try {
            const notification = new Notification(title, { body, tag })
            notification.onclick = () => {
              try { window.focus() } catch { /* ignore */ }
              if (sessionId !== undefined) openSession(sessionId)
              notification.close()
            }
          } catch {
            // Construction can fail on some platforms; the sound already played.
          }
        }

        const notify = (sessionId, kind) => {
          const settings = readSettings()
          if (!settings.enabled) return
          if (settings.onlyWhenAway && pageFocused()) return
          const t = ctx.locale.bind(NS)
          const title = (() => {
            try {
              const row = ctx.sessions.list.getSnapshot().byId[sessionId]
              return row?.displayTitle ?? row?.title ?? sessionId
            } catch {
              return sessionId
            }
          })()
          playSound(false)
          void requestPermission(false).then((permission) => {
            if (permission !== 'granted') return
            showNotification(t('notify.title'), t(`body.${kind}`, { title }), `task-notify:${sessionId}:${kind}`, sessionId)
          })
        }

        // Track per-session running state and pending-interaction keys; only
        // transitions after the first observation raise a notification, and
        // subagent sessions never notify.
        const seenRunning = new Map()
        const seenPending = new Map()
        let seeded = false

        const evaluate = (snapshot) => {
          let list
          try {
            list = ctx.sessions.list.getSnapshot()
          } catch {
            return
          }
          for (const [id, status] of snapshot) {
            const row = list.byId[id]
            // Without a catalog row the origin is unknown; skip until it arrives.
            if (row === undefined) continue
            if (row.origin === 'subagent') {
              seenRunning.delete(id)
              seenPending.delete(id)
              continue
            }
            if (status.running !== undefined) {
              const was = seenRunning.get(id)
              seenRunning.set(id, status.running)
              if (seeded && was === true && status.running === false) notify(id, 'done')
            }
            const interaction = status.pendingInteraction
            const nextKey = interaction?.key
            const prevKey = seenPending.get(id)
            if (nextKey !== prevKey) {
              seenPending.set(id, nextKey)
              if (seeded && nextKey !== undefined && prevKey !== nextKey) {
                notify(id, interaction.kind === 'approval' ? 'approval' : 'question')
              }
            }
          }
          for (const id of seenRunning.keys()) {
            if (!snapshot.has(id)) {
              seenRunning.delete(id)
              seenPending.delete(id)
            }
          }
          seeded = true
        }

        ctx.effect(() => {
          const status = ctx.uiSession.sessionStatus
          const check = () => {
            try {
              evaluate(status.getSnapshot())
            } catch (error) {
              console.error('[task-notify] Session status evaluation failed:', error)
            }
          }
          const dispose = status.subscribe(check)
          check()
          return dispose
        }, 'task-notify: session status watch')

        // ---- settings page ------------------------------------------------------
        const testNotification = async () => {
          playSound(true)
          const permission = await requestPermission(true)
          if (permission === 'granted') {
            const t = ctx.locale.bind(NS)
            showNotification(t('notify.title'), t('test.body'), 'task-notify:test')
            return 'testResult.granted'
          }
          return `testResult.${permission}`
        }

        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: ROW_KEY,
          locale: NS,
          inject: () => ({ onTest: testNotification }),
        }, TaskNotifyConfig)), 'task-notify: settings page')
      },
    }
  },
})
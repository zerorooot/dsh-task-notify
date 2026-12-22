/**
 * Host half of the task-notify bundle.
 *
 * The plugin is fully client-side: the notification engine, its settings
 * (persisted in the browser's localStorage), and the settings page all live
 * in the browser module (`client.js`). The host row exists only to carry the
 * bundle's client module into the page; it declares no configuration of its
 * own, so the package has zero runtime dependencies and installs from any
 * local directory without resolution hacks.
 */
export function apply() {}
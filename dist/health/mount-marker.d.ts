import { type MountSignal } from "../mount/index.js";
export interface MountMarkerOptions {
    appId: string;
    release: string;
    /** CSS selector of the element the admin renders into (default `#root`). */
    rootSelector?: string;
    /** How long the root must stay rendered before the marker is set (default 1000 ms). */
    settleMs?: number;
    /** "auto" (default): the watcher decides. "explicit": only markMounted() marks. */
    mountSignal?: MountSignal;
}
/** The inline script that maintains html[data-glow-mounted]. */
export declare function mountWatcherScript(release: string, rootSelector?: string, settleMs?: number, mountSignal?: MountSignal): string;
/**
 * Insert the static meta tags right after `<head>` and the watcher script last
 * in `<head>`.
 *
 * The script goes last because an admin that hydrates the whole document
 * (React Router 7 framework mode) has React 19 own `<head>`: React skips the
 * `<meta>` and `<link>` tags it did not render, but takes the first `<script>`
 * it meets for the next one it rendered, unless that script is both src and
 * async. First in `<head>`, the Kit's inline script was taken for the App's
 * own synchronous `<script src>`, hydration failed (React error 418), and React's
 * client re-render cleared the meta tags (glow-platform#3401). Last, every
 * script the App rendered comes before it. It still runs while `<head>` is
 * parsed, before the body and before any deferred or module script.
 */
export declare function injectMountMarker(html: string, opts: MountMarkerOptions): string;

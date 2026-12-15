import { AsyncLocalStorage } from "node:async_hooks";
import { clientErrorOf } from "./client/errors.js";
import { errors } from "./errors.js";
export const actionFrames = new AsyncLocalStorage();
export function refuseAfterTimeout(call) {
    for (let f = actionFrames.getStore(); f; f = f.parent) {
        if (f.timedOutAfterMs !== undefined)
            throw clientErrorOf(errors.actionTimeout(f.timedOutAfterMs, call).body);
    }
}
let defaultHost;
export function setDefaultHost(host) {
    defaultHost = host;
}
export function currentHost() {
    const host = actionFrames.getStore()?.host ?? defaultHost;
    if (!host)
        throw new Error("glow-kit compat: no App is running (build the server with a manifest before using gadget-server's api)");
    return host;
}

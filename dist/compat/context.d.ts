import { AsyncLocalStorage } from "node:async_hooks";
import type { Principal } from "../tenancy/index.js";
import type { GadgetRecord } from "./client/records.js";
import type { ModelMeta } from "./schema.js";
export interface ShimHost {
    save(record: GadgetRecord, principal: Principal): Promise<void>;
    deleteRecord(record: GadgetRecord, principal: Principal): Promise<void>;
    model(name: string): ModelMeta | undefined;
    /** The sync seam (#13); `principal` is the caller's, so a Shop's session can only sync its own Shop. */
    sync(kind: "run" | "abort" | "global", params: Record<string, unknown>, record?: GadgetRecord, principal?: Principal): Promise<unknown>;
    /** The bytes of a file param (`readUploadedFile`). */
    readFile(file: unknown, principal: Principal): Promise<Buffer>;
    /** The backend `api` (for `import { api } from "gadget-server"`). */
    api(): Record<string, any>;
    logger(): unknown;
}
export interface ActionFrame {
    host: ShimHost;
    principal: Principal;
    model: ModelMeta | null;
    actionType: string;
    /** The action that called this one through `api`, when one did. */
    parent?: ActionFrame;
    /** Set when the action ran past its `timeoutMS`, to that limit: its caller has been answered, though its code may still be running. */
    timedOutAfterMs?: number;
}
export declare const actionFrames: AsyncLocalStorage<ActionFrame>;
/**
 * Refuse `call` when the action making it, or one that called that action, has timed out (glow-kit#353). JavaScript
 * cannot stop the action's code, so without this it goes on changing the merchant's store after its caller was told it
 * failed. Asked when the call is made, never when a client is: an action usually takes its Shopify client at the start.
 * Only for work that leaves the App's own records (Shopify, jobs, global actions, syncs): the records stay writable, so
 * a `catch` or `finally` can still store what happened. The error has a `code`, as App code reads it.
 */
export declare function refuseAfterTimeout(call: string): void;
export declare function setDefaultHost(host: ShimHost | undefined): void;
export declare function currentHost(): ShimHost;

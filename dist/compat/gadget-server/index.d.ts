import type { ActionOptions as KitActionOptions } from "../actions.js";
import type { GadgetRecord } from "../client/records.js";
export declare function applyParams(params: Record<string, unknown>, record: GadgetRecord): void;
export declare function save(record: GadgetRecord): Promise<void>;
/**
 * The bytes of an uploaded file param, whichever way it arrived
 * (`{ base64 }` or `{ directUploadToken }`; from the backend also a stored
 * `{ key }`). Kit only: Gadget's action context has no such function (its
 * `params.<model>.<field>.url` is the portable read, and the Kit gives it
 * one too). Read before `save(record)`.
 */
export declare function readUploadedFile(file: unknown): Promise<Buffer>;
export declare function deleteRecord(record: GadgetRecord): Promise<void>;
/**
 * Gadget's guard for actions a Shop's browser session may call: a create
 * gets the caller's Shop; an update may not touch another Shop's record or
 * move one to another Shop. For the backend (internal) caller it does
 * nothing, as on Gadget. The engine re-checks the saved record's Shop after
 * run() whatever the action does.
 *
 * In a global action (no model, and no engine check behind it) the record is
 * one the App read itself with the unscoped `api`, so the Shop it carries must
 * be the caller's; one that carries none is refused, so a `select` that left
 * it out cannot pass. Gadget checks nothing there (glow-kit#504).
 */
export declare function preventCrossShopDataAccess(params: Record<string, unknown>, record: GadgetRecord, options?: {
    shopBelongsToField?: string;
}): Promise<void>;
export declare function shopifySync(params: Record<string, unknown>, record: GadgetRecord): Promise<unknown>;
export declare function abortSync(params: Record<string, unknown>, record: GadgetRecord): Promise<unknown>;
export declare function globalShopifySync(params: Record<string, unknown>): Promise<unknown>;
/** The running App's backend api (`import { api } from "gadget-server"`). */
export declare const api: Record<string, any>;
/** The running App's logger (`import { logger } from "gadget-server"`). */
export declare const logger: Record<string, any>;
export type ActionOptions = KitActionOptions;
/**
 * Also a value, `undefined`: Gadget's JavaScript action template imports the type as one
 * (`import { applyParams, save, ActionOptions } from "gadget-server"`) for its JSDoc. Gadget compiled
 * that to CommonJS, where a missing name is just undefined; under native ESM and in the bundle a missing
 * export fails the whole module, and `tsc` refuses a type-only name imported in a .js file (TS18042).
 */
export declare const ActionOptions: undefined;
export type ActionContext = Record<string, any> & {
    params: Record<string, any>;
    record: any;
    api: any;
    logger: any;
    connections: any;
    currentAppUrl: string | undefined;
    scope: Record<string, any>;
    signal: AbortSignal;
};
export type GlobalActionContext = Omit<ActionContext, "record">;
/** What Gadget passes code that runs outside an action (a route, a helper given the App's context). */
export type AmbientContext = {
    api: any;
    logger: any;
    connections: any;
    signal: AbortSignal;
    emails: any;
} & Record<string, any>;
/** The App's `connections` (Gadget generates one per App; the Kit's is loose). */
export type AppConnections = any;
export type ActionRun = (context: ActionContext) => Promise<unknown> | unknown;
export type ActionOnSuccess = (context: ActionContext) => Promise<unknown> | unknown;
export type GlobalActionRun = (context: GlobalActionContext) => Promise<unknown> | unknown;
export type GlobalActionOnSuccess = GlobalActionRun;
declare global {
    type ActionRun = import("./index.js").ActionRun;
    type ActionOnSuccess = import("./index.js").ActionOnSuccess;
    type GlobalActionRun = import("./index.js").GlobalActionRun;
    type GlobalActionOnSuccess = import("./index.js").GlobalActionOnSuccess;
}
export type { RouteHandler } from "../../app/types.js";
export type Logger = Record<string, any>;
export type GadgetModel = Record<string, any>;
export type { GadgetPermissions } from "../permissions.js";
export type GadgetSettings = Record<string, any>;
export type Server = Record<string, any>;
export type RunShopifySyncActionContext = ActionContext;
export type CompleteShopifySyncActionContext = ActionContext;
export type ErrorShopifySyncActionContext = ActionContext;
export type AbortShopifySyncActionContext = ActionContext;

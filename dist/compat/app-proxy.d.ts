import type { FastifyInstance } from "fastify";
import type { WireError } from "./client/errors.js";
import type { Engine } from "./engine.js";
import type { ShopLookup } from "./shopify.js";
export declare const APP_PROXY_PATH = "/_kit/app-proxy";
/** The largest body: one action's params, from a storefront page. */
export declare const APP_PROXY_BODY_LIMIT: number;
export interface AppProxyCall {
    action: string;
    params: Record<string, unknown>;
    /** The answer for this call's outcome, holding the fields the document selected. */
    answer(outcome: {
        result: unknown;
    } | {
        errors: readonly WireError[];
    }): {
        data: Record<string, unknown>;
    };
}
/** Read `{ query, variables }` as a call of one global action; throws a 400 for anything else. */
export declare function parseAppProxyCall(body: unknown): AppProxyCall;
export interface AppProxyOptions {
    shops: Pick<ShopLookup, "idOf">;
    /** The app's client secrets: the current one, and the previous while a rotation overlaps. */
    apiSecret: readonly string[];
    /** Whether the Shop reads installed. Absent when the App stores no install state. */
    installed?: (shopId: string) => Promise<boolean>;
}
export declare function mountAppProxy(fastify: FastifyInstance, engine: Engine, options: AppProxyOptions): void;

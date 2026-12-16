/** Who a verified app proxy request is from: `connections.shopify.currentAppProxy` in the action it runs. */
export interface AppProxyIdentity {
    /** The Shop's myshopify domain. */
    readonly shop: string;
    /** The customer signed in to the storefront; null for a signed-out visitor. */
    readonly loggedInCustomerId: string | null;
    /** The storefront path the request came in on, e.g. `/apps/subscriptions`. */
    readonly pathPrefix: string | null;
}
export type AppProxyRefusal = "missing" | "malformed" | "signature" | "expired";
export declare class AppProxyError extends Error {
    readonly reason: AppProxyRefusal;
    constructor(reason: AppProxyRefusal, detail: string);
}
export interface VerifyAppProxyOptions {
    /** The app's client secret. A list allows a secret rotation window. */
    apiSecret: string | readonly string[];
    /** How far `timestamp` may be from now, either way, in seconds (default 90). */
    toleranceSeconds?: number;
    /** Current time in ms (tests). */
    now?: number;
}
export declare const DEFAULT_APP_PROXY_TOLERANCE_SECONDS = 90;
/** The signature Shopify puts on these query parameters (any `signature` among them is left out). */
export declare function signAppProxyQuery(query: URLSearchParams, secret: string): string;
/** Verify a forwarded request by its URL (path and query, as received); returns who it is from, or throws AppProxyError. */
export declare function verifyAppProxyRequest(url: string, options: VerifyAppProxyOptions): AppProxyIdentity;

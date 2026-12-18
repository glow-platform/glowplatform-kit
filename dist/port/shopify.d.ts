import type { ShopifyConfigEnv } from "../webhooks/types.js";
/** The Platform's address for an App: `https://<platform id>.glowplatform.app`. */
export declare const platformUrl: (platformId: string) => string;
/** Where Shopify sends a merchant back after the Kit's OAuth. */
export declare const AUTH_CALLBACK = "/_kit/auth/callback";
/** The `[[webhooks.subscriptions]]` app.ts declares for `env`: the App's topics, the Kit's own, and the compliance topics. */
export declare function portSubscriptions(source: string, env: ShopifyConfigEnv, input: {
    appId: string;
    topics: string[];
    apiVersion: string;
    pubsubTopic: string;
}): string;
/** Set `key` in `table` (null: the top level) to `value` (TOML), replacing a multi-line array too; added at the table's end when absent. */
export declare function setTomlKey(source: string, table: string | null, key: string, value: string): string;
/** Remove a top-level `key = ...` line. */
export declare function dropTomlKey(source: string, key: string): string;
/** The header the port puts on a config it wrote, once. */
export declare function withHeader(source: string, lines: string[]): string;
/** The config without the header `withHeader` put on it. */
export declare function withoutHeader(source: string): string;
export interface ConfigInput {
    url: string | null;
    clientId: string | null;
}
/** Point a config at the Platform: client_id, application_url and the OAuth callback. Values that are null stay as they are. */
export declare function pointAtPlatform(source: string, input: ConfigInput): string;

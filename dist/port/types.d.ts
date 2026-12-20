import type { Code } from "../assess/index.js";
/** Something the port left for an agent or a person: one checkbox in PORTING.md. */
export interface Todo {
    /** Repository-relative; "" for the App as a whole. */
    file: string;
    /** 1-based; 0 when the item has no line. */
    line: number;
    /** The playbook section that says how (an assess finding code, or one of the port's own). */
    code: Code | PortCode;
    title: string;
    detail: string;
}
/** Playbook sections for what only the port reports (not an assess finding). The playbook's link test reads this list. */
export declare const PORT_CODES: readonly ["port-schema", "port-lockfile", "port-shopify-config", "port-webhook-handlers", "port-gdpr", "port-admin", "port-ci", "port-engines", "port-package"];
export type PortCode = (typeof PORT_CODES)[number];
export interface PortOptions {
    /** defineApp's id. Default: the inventory's Source slug. */
    appId?: string;
    /** The production Shopify app's client ID. Default: the one shopify.app.toml already names (a move keeps the Shopify app). */
    clientId?: string;
    /** The dev Shopify app's client ID: shopify.app.dev.toml is written only with it. */
    devClientId?: string;
    /** The production Platform id (`https://<id>.glowplatform.app`). Default: the prefix of `pubsubTopic`. */
    platformId?: string;
    /**
     * The dev Shopify app's own name, for shopify.app.dev.toml's `name` (glow-kit#405). Without it the name is copied from
     * production and left as a PORTING.md item. A Move's Dev App often shares the Source's development app, whose name
     * the Platform's survey knows.
     */
    devName?: string;
    /** The dev App's address, for shopify.app.dev.toml's application_url. */
    devUrl?: string;
    /** The production Pub/Sub topic the Platform made for the App (`<platform id>-shopify-<suffix>`). */
    pubsubTopic?: string;
    /** The dev one. */
    devPubsubTopic?: string;
    /** A types snapshot (`glow-kit introspect-types`): with it, port-schema runs and writes db/. */
    types?: string;
    /** Write nothing; say what would be written. */
    dryRun?: boolean;
}
export type ChangeKind = "create" | "rewrite" | "remove";
export interface Change {
    file: string;
    kind: ChangeKind;
    /** Absent for a removal. */
    content?: string;
    why: string[];
}
export declare class PortError extends Error {
}

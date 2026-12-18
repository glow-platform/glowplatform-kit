import { type CompareCase, type ReadMethod, type SkippedCall } from "./cases.js";
/** A case as the scan writes it: `computed` names the options it left out because they are built at run time. */
export interface ScannedCase extends CompareCase {
    computed?: string[];
}
/** A call the scan found and could not turn into a case (or turned into one without some of its options). */
export interface UnreadCall {
    site: string;
    call: string;
    reason: string;
}
export interface AdminScan {
    cases: ScannedCase[];
    skipped: SkippedCall[];
    couldNotRead: UnreadCall[];
    /** Files read, relative to the admin directory. */
    files: string[];
}
export interface ScanOptions {
    /** The prefix of every site (default: the admin directory's own name, so `web/routes/index.tsx:74`). */
    sitePrefix?: string;
    /** The App's global actions, to say which call Shopify (default `<admin dir>/../api/actions`; null for none). */
    actionsDir?: string | null;
}
export declare const READ_HOOKS: Record<string, ReadMethod>;
export declare const ACTION_HOOKS: readonly ["useAction", "useGlobalAction", "useBulkAction", "useActionForm"];
export declare const REASONS: {
    readonly write: "a model action: it writes the record; compare never writes";
    readonly globalAction: "a global action: compare never runs actions (whatever it calls, Shopify included)";
    readonly globalShopify: "a global action that calls Shopify's Admin API: compare never calls Shopify";
    readonly enqueue: "starts an action as a background job: compare never starts jobs";
    readonly route: "a call to one of the App's own routes (api.fetch): not a model read";
    readonly raw: "a raw GraphQL request (api.query / api.mutate): compare reads models only";
    readonly shopifyFetch: "a direct call to Shopify's Admin API: compare never calls Shopify";
    readonly session: "useGet reads a singleton (the current session), not a model's rows";
    readonly handsApi: "hands api on: the reads it makes there happen where this scan cannot follow; write cases for them by hand";
};
/** Scan the admin directory. Throws only when the directory cannot be read; a file that does not parse is reported. */
export declare function scanAdmin(webDir: string, options?: ScanOptions): AdminScan;

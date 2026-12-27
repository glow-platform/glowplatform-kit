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
/** A Babel AST node, loosely: the scan only reads it. */
export type N = {
    type: string;
    start?: number | null;
    end?: number | null;
    loc?: {
        start: {
            line: number;
            column: number;
        };
    } | null;
    [key: string]: any;
};
export declare function childrenOf(n: N): N[];
export declare const WRAPPERS: Set<string>;
export declare function unwrap(n: N | null | undefined): N | null | undefined;
export declare const isIdent: (n: N | null | undefined, name?: string) => n is N & {
    type: "Identifier";
    name: string;
};
export declare const isMember: (n: N | null | undefined) => n is N & {
    type: "MemberExpression" | "OptionalMemberExpression";
};
export declare const isCall: (n: N | null | undefined) => n is N & {
    type: "CallExpression" | "OptionalCallExpression";
};
/** A member's property name when it is written `a.b` or `a["b"]`. */
export declare function propName(m: N): string | null;
export interface Scope {
    /** The node's ancestors, outermost first. */
    ancestors: N[];
    text: (n: N) => string;
}
/** The `const` the name means at this point, with the ancestors it was declared under, or null. */
export declare function lookup(name: string, scope: Scope): {
    init: N;
    ancestors: N[];
} | null;
export declare function pluginsFor(file: string): ("typescript" | "jsx")[];
/** Collapse whitespace and keep a call's text short enough to read on one line. */
export declare function oneLine(s: string, max?: number): string;
/** Scan the admin directory. Throws only when the directory cannot be read; a file that does not parse is reported. */
export declare function scanAdmin(webDir: string, options?: ScanOptions): AdminScan;

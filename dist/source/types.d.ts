import type { Finding } from "../assess/findings.js";
import type { At, Inventory, ScheduleEntry } from "../assess/inventory.js";
import type { Tree } from "../assess/tree.js";
import type { TokenSetImport } from "../auth/index.js";
import type { ExportSource } from "../export/types.js";
/** A GraphQL answer, as a Source's API returns it (compare reads Gadget's this way). */
export interface GraphqlBody<T> {
    data?: T;
    errors?: Array<{
        message: string;
        path?: Array<string | number>;
        extensions?: {
            code?: string;
        };
    }>;
}
/** Reads an App's repository into the inventory. Reads files only: no network, no account, none of the App's code run. */
export interface InventoryReader {
    /** True when the tree is an App on this Source (Gadget: `settings.gadget.ts`, `api/models`, `api/actions` or a `gadget-server` dependency). */
    recognises(tree: Tree): boolean;
    /**
     * The inventory, and what the reader found on the way (assess's findings, which its report sorts).
     * `generatedBy` is the writer's name and version, recorded in the inventory.
     */
    read(tree: Tree, generatedBy: string): {
        inventory: Inventory;
        findings: Finding[];
    };
}
/** How a command reaches one environment of an App on a Source: the export's and the handover's connection. */
export interface SourceConnection {
    /** The Source's name for the App (Gadget's app slug). */
    app: string;
    /** Which of its environments (Gadget: `development`, `production`, …). */
    environment: string;
    /** A read credential for that environment. Kept in memory only, and scrubbed from every message. */
    key: string;
    /** Tests point it at a fake; a command may wrap it in a guard. */
    fetch?: typeof fetch;
    /** Attempts per request, retries included. */
    attempts?: number;
    /** Base backoff between attempts, in ms. */
    backoffMs?: number;
}
/** One Shop as the Source lists it, with no token: how the handover finds the Shops to move. */
export interface ShopListing {
    /** The Source's own id for the Shop's record (recorded in kit.token_handover, never interpreted). */
    id: string;
    /** The myshopify domain, as stored: the engine parses it and skips one that is not a domain. */
    domain: unknown;
    /** The install state, as stored: the engine reads it with readInstallState and fails closed. */
    state: unknown;
}
/** One Shop's tokens, as the Source holds them. */
export interface ShopTokens {
    domain: unknown;
    /** Read again with the tokens: a Shop that uninstalled since it was listed is not imported. */
    state: unknown;
    /** Null when the Source holds no access token for the Shop. */
    set: Omit<TokenSetImport, "shop"> | null;
}
/**
 * The Shopify token sets a Source holds. Tokens are read only by `readTokens`, only for the Shops the
 * handover still needs them for, and leave memory with their Shop; nothing here logs or stores them.
 */
export interface TokenReader {
    /** What it reads, for the handover's progress lines and summary. */
    readonly label: string;
    /** Every Shop the Source holds, a page at a time, without tokens. */
    listShops(): AsyncIterable<ShopListing[]>;
    /** The tokens of these Shops (by `ShopListing.id`), in one read. A Shop missing from the answer gets no set. */
    readTokens(shops: ReadonlyArray<{
        id: string;
    }>): Promise<ShopTokens[]>;
    /** Requests made so far, per bucket, retries included: the handover's report. */
    requests(): Record<string, number>;
    /** The command's request limit, called before every request, retries included; throws to stop. */
    setRequestGate?(gate: (() => void) | undefined): void;
}
export interface QuietRequest {
    /** The App, as the inventory reader read it: its schedules, routes and the Source's name for it. */
    inventory: Inventory;
    /** Where the App answers on the Platform now: `https://<host>`, no path. The old address is sent here. */
    forwardTo: string;
}
export interface QuietStep {
    /** `quiet`: stop a schedule. `forward`: send the old address on. `check`: prove the step held. */
    kind: "quiet" | "forward" | "check";
    /** `person`: done by hand in the Source's console or CLI. `change`: one of the plan's `changes`, pushed to the Source by a person. */
    by: "person" | "change";
    text: string;
    at?: At;
}
/** A file to write into the App's repository on the Source (its pre-move code), not into the ported App. */
export interface QuietChange {
    file: string;
    content: string;
    why: string;
}
/** What stopping the Source and sending its address on takes, for one App. Nothing in it has been done. */
export interface QuietPlan {
    /** The Source's registry name. */
    source: string;
    /** The Source's address for the App, when the inventory names it; null when it cannot be said. */
    from: string | null;
    to: string;
    /** The schedules that must stop, from the inventory. */
    schedules: ScheduleEntry[];
    /** In order. */
    steps: QuietStep[];
    changes: QuietChange[];
    /** What a person does to undo it, in order, when a cutover is rolled back. */
    undo: string[];
}
/** Plans only: reads nothing beyond its request, calls nothing, writes nothing. */
export interface QuietAndForward {
    plan(request: QuietRequest): QuietPlan;
}
export interface Source {
    /** The registry name, as `--source` takes it: `gadget`. */
    readonly name: string;
    /** For people: `Gadget`. */
    readonly title: string;
    readonly inventory: InventoryReader;
    rows(connection: SourceConnection): ExportSource;
    tokens(connection: SourceConnection): TokenReader;
    readonly quiet: QuietAndForward;
}

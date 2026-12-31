import type { Manifest } from "../codegen/types.js";
import type { Database } from "../db/database.js";
export declare const BUCKETS: readonly ["redacted", "orphaned", "kit_created", "kit_changed", "gadget_changed", "conflict", "kept_newer", "different"];
export type Bucket = (typeof BUCKETS)[number];
/** The buckets that do not explain a difference: they count toward exit 4. */
export declare const UNEXPLAINED: ReadonlySet<Bucket>;
/** The buckets that explain a difference. */
export declare const EXPLAINED: ReadonlySet<Bucket>;
export interface RowFacts {
    /** The row's Shop (its own id for the Shop model), from whichever side has it. */
    shopId: string | null;
    onPlatform: boolean;
    onGadget: boolean;
    /** Gadget's createdAt, epoch ms: what a row missing on the Platform is judged by. Unknown explains nothing. */
    gadgetCreatedAt: number | null;
    /** Gadget's updatedAt, epoch ms. */
    gadgetUpdatedAt: number | null;
    /** kit.export_row for the row, or null when there is none. */
    ledger: {
        digest: string | null;
    } | null;
    /** The Platform row's rowDigest now (null when it is not on the Platform). */
    platformDigest: string | null;
    /** The Platform row's updatedAt, epoch ms: only for a model whose digests could not be checked. */
    platformUpdatedAt?: number | null;
    /** kit.export_conflict's reason for the row, if any. */
    conflict: string | null;
    /** The export left the row out for a missing parent, and Gadget has no such parent either (run.ts, parentGone). */
    parentGone?: boolean;
    /** Each side's shopifyUpdatedAt, epoch ms (Shopify models), for kept_newer. */
    gadgetShopifyUpdatedAt?: number | null;
    platformShopifyUpdatedAt?: number | null;
}
export interface ModelLedger {
    /** Shops with a done shop/redact, and when the latest one was received, epoch ms. */
    redactedShops: ReadonlyMap<string, number>;
    /** When the import last finished (or last moved) for the model, epoch ms. */
    importedAt: number | null;
    /** False when the ledger is missing, unreadable or does not check out for the model: then only `redacted`, `orphaned` and `kit_created` explain a row. */
    available: boolean;
    /**
     * True when kit.export_row can be asked whether the export saw a row (the
     * tables exist and kit.export_progress has rows for the App), even if the
     * model's digests are not trusted: enough for orphaned, kit_created and kept_newer.
     */
    rows?: boolean;
    /**
     * True when the model is not available only because no row compared the
     * same, so there was nothing to check its digests against: then a row the
     * export wrote is still explained by an update after the import.
     */
    unchecked?: boolean;
    /** Why it is not available. */
    reason?: string;
}
/** The bucket a non-matching row falls in. Pure: the facts come from the ledger. */
export declare function classify(row: RowFacts, ledger: ModelLedger): Bucket;
/** What the ledger says about the App as a whole: redacted Shops, and when each model's import finished. */
export declare function loadLedger(db: Database, app: string): Promise<{
    redactedShops: Map<string, number>;
    importedAt: Map<string, number>;
    available: boolean;
    reason?: string;
}>;
/** A parent the export's last pass found missing for a row (kit.export_orphan). */
export interface OrphanNote {
    field: string;
    parentModel: string;
    parentId: string;
}
export interface RowLedger {
    ledger: {
        digest: string | null;
    } | null;
    platformDigest: string | null;
    conflict: string | null;
    orphan: OrphanNote[];
}
/** Per row of `ids`: its ledger row, its conflict, the parents the export found missing, and its rowDigest on the Platform now. One read-only transaction. */
export declare function rowLedger(db: Database, manifest: Manifest, app: string, model: string, ids: string[]): Promise<Map<string, RowLedger>>;
/**
 * Check a model's ledger against rows that compared the same on both sides:
 * each such row's rowDigest now must be the ledger's digest. None to check, or
 * any that differs, and the model's ledger explains nothing.
 */
export declare function verifyLedger(db: Database, manifest: Manifest, app: string, model: string, sameIds: string[]): Promise<{
    ok: boolean;
    reason?: string;
    checked: number;
    unchecked?: boolean;
}>;

import type { ExportManifest } from "./types.js";
type ManifestModel = ExportManifest["models"][string];
type ManifestColumn = ManifestModel["columns"][string];
export interface ImportColumn {
    /** The manifest key (`shopId`). */
    key: string;
    /** The source field it is read from (`shop` for a belongsTo). */
    source: string;
    column: string;
    pg: ManifestColumn["pg"];
    gadgetType: string;
    notNull: boolean;
    encrypted: boolean;
    /** belongsTo: the parent model. */
    parent?: string;
}
export interface ModelPlan {
    model: string;
    table: string;
    /** Imported by the row upsert (everything but files). */
    columns: ImportColumn[];
    /** File fields: copied by the file pass. */
    files: Array<{
        field: string;
        column: string;
        public: boolean;
    }>;
    /** Fields to ask the source for. */
    select: string[];
    scope: ManifestModel["scope"];
}
export declare class ExportPlanError extends Error {
    constructor(message: string);
}
export declare function planModel(manifest: ExportManifest, model: string): ModelPlan;
/**
 * A RecordState in either shape Gadget hands out, as the dotted string:
 * `"created.installed"` as is, or `{created: "installed"}` (nested to any
 * depth up to 8) joined with dots. Anything else is refused, never guessed:
 * every level an object with exactly one key, the last a non-empty string,
 * and no segment empty or holding a dot. So `{created: null}`, `{created: {}}`,
 * `{created: 5}`, `{created: {a, b}}`, arrays and empty strings all throw, and
 * the row fails with its model and id (upsertRows) rather than landing as
 * `created`.
 */
export declare function dottedState(v: unknown): string | null;
/** One column's value as a pg parameter. */
export declare function columnValue(c: ImportColumn, raw: unknown): unknown;
export declare function quoteIdent(id: string): string;
/**
 * The md5 of a row's imported columns (everything but files) as text. Fixed
 * output settings make it stable: the page transaction sets them.
 */
export declare function rowDigest(plan: ModelPlan, alias: string): string;
/** The columns rowDigest hashes, in order: what kit.export_row.digest_columns records beside the digest. */
export declare function digestColumns(plan: ModelPlan): string[];
/**
 * The ledger's digest still matches the row (glow-platform#3532). A digest is compared over the columns it was
 * taken over (`l.digest_columns`), not over the model's columns now: a model that gained a column since the
 * export wrote a row would otherwise read every such row as changed by the Kit. `older` are the other column
 * lists this model's ledger holds, each already checked to name only columns the plan still imports. A row
 * whose list is neither the current one nor one of those (it hashed a column since dropped) compares as not
 * matching, the guard's safe answer. A null list (a ledger from before #3532) is read as the current columns.
 *
 * A digest over an older list cannot see the columns added since, so a row counts as the one last written only
 * when those columns are null in it, on either side. Gadget can hold a value in one the export never wrote (the
 * field existed in Gadget before the port imported it), and the Kit's own migration can fill one in every row
 * (a default or a backfill) without moving `updated_at`: either is a change the export must not write over
 * (Vera on glow-kit#438). A migration that fills the column therefore leaves those rows to be decided.
 */
export declare function ledgerDigestMatches(plan: ModelPlan, alias: string, older?: string[][]): string;
/**
 * The row's digest over the columns its ledger row `l` names (null when it names a list that cannot be recomputed),
 * as ledgerDigestMatches compares it. `glow-kit compare` reads it too, so its kit_changed label means what the
 * export's does. With no ledger row (`l` all null) it is rowDigest.
 */
export declare function ledgerDigestOf(plan: ModelPlan, alias: string, older?: string[][]): string;
/** The sql text[] literal of a plan's digest columns (the value written to kit.export_row.digest_columns). */
export declare function digestColumnsLiteral(plan: ModelPlan): string;
/**
 * The md5 of a row's file pointer columns as the Kit holds them, or null for a
 * model without file fields. Kept apart from rowDigest because the source row
 * has no pointer to compare (the file pass writes it after the copy).
 */
export declare function filesDigest(plan: ModelPlan, alias: string): string | null;
/** The parameter cast for a column, so the whole VALUES list types cleanly. */
export declare function castOf(c: ImportColumn, sqlType: string | undefined): string;
export {};

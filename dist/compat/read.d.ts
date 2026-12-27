import { type Principal, type ScopeTarget } from "../tenancy/index.js";
import type { PageInfo } from "./client/wire.js";
import { DEFAULT_PAGE_SIZE } from "./client/wire.js";
import { type ColumnMeta, type FieldRef, type ModelMeta, type Schema } from "./schema.js";
import { Sql } from "./sql.js";
import type { Runner } from "./tx.js";
import { type ValueHooks } from "./values.js";
export { DEFAULT_PAGE_SIZE };
export declare const MAX_PAGE_SIZE = 250;
/** Relations nested inside relations in one `select`. */
export declare const MAX_SELECT_DEPTH = 5;
/** Rows one read may return, counting every nested row: the product of the page sizes along each path, summed. */
export declare const MAX_SELECT_NODES = 25000;
/** AND / OR / NOT (and relationship filters, and lists of filters) nested in one filter. */
export declare const MAX_FILTER_DEPTH = 32;
/** Values in one `in` / `notIn` list. */
export declare const MAX_IN_LIST = 10000;
/** Words in one `search`. */
export declare const MAX_SEARCH_WORDS = 64;
/** Bound parameters in one statement (Postgres allows 65535). */
export declare const MAX_SQL_PARAMS = 30000;
export interface ReadContext {
    schema: Schema;
    runner: Runner;
    principal: Principal;
    hooks: ValueHooks;
    /**
     * The read grants of the caller's role, set for a Shop session's calls
     * (Engine.ctx). A related model the role may not read is refused wherever a
     * read reaches it: a nested selection, or a filter on a parent's fields.
     * The model the call names is the caller's to check (Engine #checkGrant).
     */
    canRead?: (model: string) => boolean;
    /**
     * Told when a read that states no size left rows out: the model, and for a nested list the parent's model and field.
     * Every read fetches one row past its page for `hasNextPage`, so knowing this takes no query. Never given the
     * arguments or a row.
     */
    onUnsized?: (model: string, list?: string) => void;
    /** Set by readThenSignUrls: file URLs wait here until the read's transaction has committed. */
    laterUrls?: LaterUrls;
}
export interface LaterUrls {
    /** Calls the fileUrl hook for one file. */
    start: Array<() => void>;
    /** Settles once that file's record holds its url. */
    done: Promise<void>[];
}
/**
 * Run a read in its transaction, then sign its file URLs once that has committed (glow-kit#516): signing
 * calls IAM, and a pooled connection must not sit idle in transaction meanwhile. Inside an action's
 * transaction there is no commit to wait for, so the URLs are signed as the rows are shaped.
 */
export declare function readThenSignUrls<T>(ctx: ReadContext, read: (ctx: ReadContext) => Promise<T>): Promise<T>;
export interface FindArgs {
    select?: unknown;
    filter?: unknown;
    sort?: unknown;
    search?: unknown;
    first?: unknown;
    last?: unknown;
    after?: unknown;
    before?: unknown;
}
export type Row = Record<string, unknown>;
export interface Page {
    records: Row[];
    pageInfo: PageInfo;
}
interface ScalarOut {
    out: string;
    column: ColumnMeta;
    sub: unknown;
}
interface RelationOut {
    out: string;
    ref: Extract<FieldRef, {
        relation: unknown;
    }>;
    plan: SelectPlan;
    /** hasMany / hasManyThrough only */
    connection?: {
        args: FindArgs;
        edges: {
            node: boolean;
            cursor: boolean;
        } | null;
        pageInfo: Record<string, boolean> | null;
    };
}
export interface SelectPlan {
    model: ModelMeta;
    scalars: ScalarOut[];
    relations: RelationOut[];
    typename: boolean;
}
export declare function planSelect(schema: Schema, model: ModelMeta, select: unknown, root: boolean, depth?: number): SelectPlan;
/**
 * Refuses `select` on `model` before anything runs, exactly as the read of it
 * would: an unknown field, or a related model the caller may not read. An
 * action checks its response's selection with this first, so a refused
 * selection never follows a write that already happened.
 */
export declare function checkSelect(ctx: ReadContext, model: ModelMeta, select: unknown): void;
/** Rows a read of `rows` parent rows may return through `plan`, counting nested rows; refused above MAX_SELECT_NODES. */
export declare function checkSelectCost(plan: SelectPlan, rows: number): void;
export interface Compiler {
    sql: Sql;
    ctx: ReadContext;
    /** The whole filter variable, for error messages. */
    rootFilter: unknown;
    /** Refuse incomplete conditions before a destructive bulk delete. */
    strictDeleteFilter?: boolean;
}
export declare function scopeTargetResolver(ctx: ReadContext): (name: string) => ScopeTarget | undefined;
export declare function asScopeTarget(m: ModelMeta): ScopeTarget;
/** The tenancy condition on `alias`, or "true". */
export declare function scopeSql(c: Compiler, model: ModelMeta, alias: string): string;
export declare function compileFilter(c: Compiler, model: ModelMeta, filter: unknown, alias: string, depth?: number): string;
/** Lower-case, split on whitespace and hyphens ("." and "_" stay inside a word). */
export declare function searchWords(search: string): string[];
export interface SearchSql {
    where: string;
    rank: string;
}
export declare function compileSearch(c: Compiler, model: ModelMeta, search: unknown, alias: string): SearchSql | null;
/**
 * A sorted read's direction with where its nulls go, as Gadget orders them (glow-kit#422): Postgres's own default,
 * nulls last when Ascending and first when Descending. Measured on Gadget development environments: swam's compare
 * for Descending, stockglow's `contactMessage.topic` for Ascending. Lists and relationship pages both use it.
 */
export declare function orderDirection(desc: boolean): string;
export declare function findMany(ctx: ReadContext, model: ModelMeta, args?: FindArgs): Promise<Page>;
export declare function findOne(ctx: ReadContext, model: ModelMeta, id: unknown, args?: FindArgs): Promise<Row | null>;
export declare function findFirst(ctx: ReadContext, model: ModelMeta, args?: FindArgs): Promise<Row | null>;

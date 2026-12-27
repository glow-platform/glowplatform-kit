import type { PageInfo } from "./wire.js";
declare const STATE: unique symbol;
/**
 * Which baseline a record's changes are measured from, as Gadget's own:
 * the fields it was loaded with (the default everywhere), or those last saved.
 * `save(record)` moves only the second.
 */
export declare const ChangeTracking: {
    readonly SinceLoaded: 0;
    readonly SinceLastPersisted: 1;
};
export type ChangeTracking = (typeof ChangeTracking)[keyof typeof ChangeTracking];
interface RecordState {
    baselines: Record<ChangeTracking, Record<string, unknown>>;
    /** Server-side only: which model the record belongs to and whether it is stored yet. */
    meta: {
        model?: string;
        persisted?: boolean;
    };
}
export declare class GadgetRecord<Shape extends Record<string, unknown> = Record<string, any>> {
    [STATE]: RecordState;
    [field: string]: any;
    constructor(fields: Shape, meta?: RecordState["meta"]);
    getField(name: string): unknown;
    setField(name: string, value: unknown): void;
    /** With a field name: whether that field changed. Without: whether any did. Since load, unless `tracking` says otherwise. */
    changed(tracking?: ChangeTracking): boolean;
    changed(name: string, tracking?: ChangeTracking): boolean;
    /** `{ field: { current, previous } }` for every changed field, or one field's `{ changed, current, previous }`. Since load, unless `tracking` says otherwise. */
    changes(tracking?: ChangeTracking): Record<string, unknown>;
    changes(name: string, tracking?: ChangeTracking): Record<string, unknown>;
    /** Forget changes: what is set now becomes that baseline. The other baseline is left alone. */
    flushChanges(tracking?: ChangeTracking): void;
    revertChanges(tracking?: ChangeTracking): void;
    /** The fields as JSON primitives (Dates as ISO strings), as Gadget's `toJSON()` gives them. */
    toJSON(): Shape;
}
/** A record's fields as they are held (Dates stay Dates), for compat's own use. */
export declare function fieldsOf(record: GadgetRecord): Record<string, any>;
/** The record's server-side bookkeeping (model, persisted), for compat's save() and friends. */
export declare function recordMeta(record: GadgetRecord): RecordState["meta"];
export declare function isGadgetRecord(value: unknown): value is GadgetRecord;
export interface PageLoader<T> {
    (cursor: {
        after?: string;
        before?: string;
    }): Promise<GadgetRecordList<T>>;
}
export declare class GadgetRecordList<T = GadgetRecord> extends Array<T> {
    #private;
    static get [Symbol.species](): ArrayConstructor;
    static build<T>(records: T[], pageInfo: PageInfo, load?: PageLoader<T>): GadgetRecordList<T>;
    get hasNextPage(): boolean;
    get hasPreviousPage(): boolean;
    get startCursor(): string | null;
    get endCursor(): string | null;
    get pagination(): {
        pageInfo: PageInfo;
    };
    /** The first record, or undefined. */
    get first(): T | undefined;
    nextPage(): Promise<GadgetRecordList<T>>;
    previousPage(): Promise<GadgetRecordList<T>>;
    toJSON(): T[];
}
/**
 * What a `live: true` poll compares to tell whether a result changed. A list's
 * JSON is its records only, as Gadget's, so its page info is added here: a row
 * past the page moves `hasNextPage` and no record.
 */
export declare function liveKey(value: unknown): string | undefined;
export {};

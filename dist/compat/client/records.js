const STATE = Symbol("kit.record");
export const ChangeTracking = { SinceLoaded: 0, SinceLastPersisted: 1 };
function snapshot(value) {
    return JSON.stringify(value instanceof Date ? value.toISOString() : (value ?? null));
}
export class GadgetRecord {
    constructor(fields, meta = {}) {
        Object.defineProperty(this, STATE, { value: { baselines: { [ChangeTracking.SinceLoaded]: { ...fields }, [ChangeTracking.SinceLastPersisted]: { ...fields } }, meta }, enumerable: false, writable: true });
        Object.assign(this, fields);
    }
    getField(name) {
        return this[name];
    }
    setField(name, value) {
        this[name] = value;
    }
    changed(a, b) {
        const [name, tracking] = trackingArgs(a, b);
        const original = this[STATE].baselines[tracking];
        if (name !== undefined)
            return snapshot(this[name]) !== snapshot(original[name]);
        return Object.keys(fieldsOf(this)).some((k) => this.changed(k, tracking)) || Object.keys(original).some((k) => !(k in this));
    }
    changes(a, b) {
        const [name, tracking] = trackingArgs(a, b);
        const original = this[STATE].baselines[tracking];
        if (name !== undefined) {
            return { changed: this.changed(name, tracking), current: this[name], previous: original[name] };
        }
        const out = {};
        for (const k of new Set([...Object.keys(fieldsOf(this)), ...Object.keys(original)])) {
            if (this.changed(k, tracking))
                out[k] = { current: this[k], previous: original[k] };
        }
        return out;
    }
    flushChanges(tracking = ChangeTracking.SinceLoaded) {
        this[STATE].baselines[tracking] = { ...fieldsOf(this) };
    }
    revertChanges(tracking = ChangeTracking.SinceLoaded) {
        const original = this[STATE].baselines[tracking];
        for (const k of Object.keys(fieldsOf(this)))
            delete this[k];
        Object.assign(this, original);
    }
    toJSON() {
        return toPrimitive(fieldsOf(this));
    }
}
function trackingArgs(a, b) {
    return typeof a === "number" ? [undefined, a] : [a, b ?? ChangeTracking.SinceLoaded];
}
export function fieldsOf(record) {
    return { ...record };
}
function toPrimitive(v) {
    if (v instanceof Date)
        return v.toISOString();
    if (Array.isArray(v))
        return v.map(toPrimitive);
    if (v && typeof v === "object") {
        if (typeof v.toJSON === "function")
            return v.toJSON();
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toPrimitive(x)]));
    }
    return v;
}
export function recordMeta(record) {
    return record[STATE]?.meta ?? {};
}
export function isGadgetRecord(value) {
    return value instanceof GadgetRecord;
}
export class GadgetRecordList extends Array {
    static get [Symbol.species]() {
        return Array;
    }
    #pageInfo = { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null };
    #load;
    static build(records, pageInfo, load) {
        const list = new GadgetRecordList();
        list.push(...records);
        list.#pageInfo = pageInfo;
        list.#load = load;
        return list;
    }
    get hasNextPage() {
        return this.#pageInfo.hasNextPage;
    }
    get hasPreviousPage() {
        return this.#pageInfo.hasPreviousPage;
    }
    get startCursor() {
        return this.#pageInfo.startCursor;
    }
    get endCursor() {
        return this.#pageInfo.endCursor;
    }
    get pagination() {
        return { pageInfo: { ...this.#pageInfo } };
    }
    get first() {
        return this[0];
    }
    async nextPage() {
        if (!this.#pageInfo.hasNextPage || !this.#pageInfo.endCursor)
            throw new Error("Cannot request next page because there isn't one, should check 'hasNextPage' to see if it exists");
        return this.#loader()({ after: this.#pageInfo.endCursor });
    }
    async previousPage() {
        if (!this.#pageInfo.hasPreviousPage || !this.#pageInfo.startCursor)
            throw new Error("Cannot request previous page because there isn't one, should check 'hasPreviousPage' to see if it exists");
        return this.#loader()({ before: this.#pageInfo.startCursor });
    }
    #loader() {
        if (!this.#load)
            throw new Error("this record list cannot load more pages");
        return this.#load;
    }
    toJSON() {
        return [...this];
    }
}
export function liveKey(value) {
    return JSON.stringify(value instanceof GadgetRecordList ? [value, value.pagination.pageInfo] : value);
}

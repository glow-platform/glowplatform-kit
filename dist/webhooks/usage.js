import { logLimiter } from "../health/log-limit.js";
export const USAGE_FLUSH_MS = 1_000;
export const CLOSE_WAIT_MS = 2_000;
const ASK_AGAIN_MS = 50;
const FLUSH_SQL = `insert into kit.usage_daily (day, shop_domain, events, updated_at)
select d, s, n, $4 from unnest($1::date[], $2::text[], $3::bigint[]) as t(d, s, n)
on conflict (day, shop_domain) do update set events = kit.usage_daily.events + excluded.events, updated_at = excluded.updated_at`;
const live = new Set();
const FLUSH_SETUP = "set local idle_in_transaction_session_timeout = '5s'";
const XID_SQL = "select pg_current_xact_id()::text as xid";
const OUTCOMES_SQL = "select x as xid, pg_xact_status(x::xid8) as status from unnest($1::text[]) as x";
const OUTCOME_SQL = "select pg_xact_status($1::xid8) as status";
export async function flushUsageCounts() {
    await Promise.all([...live].map((m) => m.flush()));
}
export class UsageMeter {
    deps;
    #pending = new Map();
    #unsettled;
    #writing;
    #doubtful = new Map();
    #shouldLog = logLimiter();
    #running = false;
    #askUntil;
    #closed = false;
    #closing;
    #flushing;
    #timer;
    constructor(deps) {
        this.deps = deps;
    }
    add(shopDomain, storedAt) {
        this.#keep([[keyOf(shopDomain, storedAt), 1]]);
        this.#came();
    }
    addIfCommitted(shopDomain, storedAt, xid) {
        this.#doubtful.set(xid, keyOf(shopDomain, storedAt));
        this.#came();
    }
    pendingEvents() {
        let n = this.#doubtful.size;
        for (const v of this.#pending.values())
            n += v;
        for (const [, v] of this.#unsettled?.batch ?? [])
            n += v;
        return n;
    }
    flush() {
        return (this.#flushing ??= this.#flush().finally(() => {
            this.#flushing = undefined;
            if (this.#open())
                this.#arm();
        }));
    }
    close() {
        this.#closed = true;
        clearTimeout(this.#timer);
        this.#timer = undefined;
        return (this.#closing ??= this.#close().finally(() => {
            this.#closing = undefined;
            if (this.#open())
                void this.close();
        }));
    }
    async #close() {
        let timer;
        const over = new AbortController();
        const waited = new Promise((resolve) => (timer = setTimeout(resolve, CLOSE_WAIT_MS)));
        this.#askUntil ??= performance.now() + CLOSE_WAIT_MS;
        await Promise.race([this.#writeRest(this.#askUntil, over.signal), waited]);
        over.abort();
        clearTimeout(timer);
        live.delete(this);
        const missing = [...this.#pending];
        const unknown = [];
        if (this.#unsettled)
            unknown.push({ xid: this.#unsettled.xid, usage: named(this.#unsettled.batch) });
        if (this.#writing?.xid)
            unknown.push({ xid: this.#writing.xid, usage: named(this.#writing.batch) });
        else if (this.#writing)
            missing.push(...this.#writing.batch);
        const webhooks = [...this.#doubtful].map(([xid, key]) => ({ xid, ...named([[key, 1]])[0] }));
        this.#pending.clear();
        this.#unsettled = undefined;
        this.#writing = undefined;
        this.#doubtful.clear();
        if (!missing.length && !unknown.length && !webhooks.length)
            return;
        this.deps.logger?.error({ usage: named(missing), ...(unknown.length ? { unknown } : {}), ...(webhooks.length ? { webhooks } : {}) }, "webhook usage counts not written before this process closed. `usage` is missing from kit.usage_daily. `unknown` is missing unless pg_xact_status(xid) is 'committed'. `webhooks` is missing only if pg_xact_status(xid) is 'committed'. Add any shortfall by hand");
    }
    async #writeRest(askUntil, over) {
        await this.flush();
        let another = true;
        while (this.#open() && !over.aborted) {
            if (this.#running && performance.now() < askUntil) {
                await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
                if (over.aborted)
                    return;
            }
            else if (another)
                another = false;
            else
                return;
            await this.flush();
        }
    }
    #open() {
        return this.#pending.size > 0 || this.#unsettled !== undefined || this.#doubtful.size > 0;
    }
    #came() {
        if (this.#closed)
            return void this.close();
        live.add(this);
        this.#arm();
    }
    #arm() {
        if (this.#closed)
            return;
        this.#timer ??= setTimeout(() => {
            this.#timer = undefined;
            void this.flush();
        }, this.deps.flushMs).unref();
    }
    async #flush() {
        this.#running = false;
        if (this.#unsettled && !(await this.#settle()))
            return;
        if (this.#doubtful.size && !(await this.#settleDoubtful()))
            return;
        if (!this.#pending.size)
            return;
        const batch = [...this.#pending].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        this.#pending.clear();
        const days = [];
        const shops = [];
        const counts = [];
        for (const [key, n] of batch) {
            const bar = key.indexOf("|");
            days.push(key.slice(0, bar));
            shops.push(key.slice(bar + 1));
            counts.push(n);
        }
        const writing = (this.#writing = { batch });
        try {
            await this.deps.db.transaction(async (tx) => {
                const { xid } = (await tx.query(XID_SQL)).rows[0];
                if (this.#writing !== writing)
                    throw new Error("this process closed before the counts were sent");
                writing.xid = xid;
                await tx.query(FLUSH_SQL, [days, shops, counts, new Date(this.deps.now()).toISOString()]);
            }, { setup: FLUSH_SETUP });
            if (this.#writing === writing)
                this.#writing = undefined;
        }
        catch (error) {
            if (this.#writing !== writing)
                return;
            this.#writing = undefined;
            if (writing.xid === undefined)
                this.#keep(batch);
            else {
                this.#unsettled = { batch, xid: writing.xid };
                await this.#settle();
            }
            if (this.#open())
                this.#warn(error);
        }
    }
    async #settle() {
        const asked = this.#unsettled;
        const { batch, xid } = asked;
        let status;
        try {
            status = (await this.deps.db.query(OUTCOME_SQL, [xid])).rows[0]?.status;
        }
        catch (error) {
            if (!isUnknownXid(error)) {
                this.#warn(error);
                return false;
            }
        }
        if (this.#unsettled !== asked)
            return true;
        if (status === "in progress") {
            this.#running = true;
            this.#warn(new Error("the last write is still running on the server"));
            return false;
        }
        this.#unsettled = undefined;
        if (status === "aborted")
            this.#keep(batch);
        else if (status !== "committed") {
            this.deps.logger?.error({ xid, usage: named(batch) }, "webhook usage counts may or may not have been written, and the database no longer knows; not written again, so they are never counted twice. Check kit.usage_daily for these rows and add any shortfall by hand");
        }
        return true;
    }
    async #settleDoubtful() {
        const asked = [...this.#doubtful.keys()];
        let answers;
        try {
            answers = (await this.deps.db.query(OUTCOMES_SQL, [asked])).rows;
        }
        catch (error) {
            if (!isUnknownXid(error)) {
                this.#warn(error);
                return false;
            }
            answers = asked.map((xid) => ({ xid, status: null }));
        }
        const forgotten = [];
        for (const { xid, status } of answers) {
            const key = this.#doubtful.get(xid);
            if (key === undefined)
                continue;
            if (status === "in progress") {
                this.#running = true;
                continue;
            }
            this.#doubtful.delete(xid);
            if (status === "committed")
                this.#keep([[key, 1]]);
            else if (status !== "aborted")
                forgotten.push({ xid, ...named([[key, 1]])[0] });
        }
        if (forgotten.length) {
            this.deps.logger?.error({ webhooks: forgotten }, "webhooks whose COMMIT failed, and the database no longer knows whether they were saved; not counted, so they are never counted twice. A webhook of these that is in kit.webhook_inbox may be missing from kit.usage_daily");
        }
        return true;
    }
    #keep(batch) {
        for (const [key, n] of batch)
            this.#pending.set(key, (this.#pending.get(key) ?? 0) + n);
    }
    #warn(error) {
        if (this.#closed)
            return;
        const err = error;
        if (!this.#shouldLog(`flush:${err?.code ?? ""}`))
            return;
        this.deps.logger?.warn({ err: { message: err?.message, code: err?.code }, pendingEvents: this.pendingEvents() }, "webhook usage counts not written yet; kept for the next flush");
    }
}
const isUnknownXid = (error) => error?.code === "22023";
const keyOf = (shopDomain, at) => `${new Date(at).toISOString().slice(0, 10)}|${shopDomain}`;
function named(batch) {
    return batch.map(([key, events]) => ({ day: key.slice(0, key.indexOf("|")), shopDomain: key.slice(key.indexOf("|") + 1), events }));
}

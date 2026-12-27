import type { Logger } from "pino";
import type { Database } from "../db/database.js";
export declare const USAGE_FLUSH_MS = 1000;
/** How long close waits for its last write. The process has 8 s in all (serve.ts), and other closers and the pool come after. */
export declare const CLOSE_WAIT_MS = 2000;
/** Write every live meter's pending counts now. For a test or a script that reads `kit.usage_daily` and needs it exact. */
export declare function flushUsageCounts(): Promise<void>;
export interface UsageMeterDeps {
    db: Pick<Database, "query" | "transaction">;
    logger?: Logger | undefined;
    now: () => number;
    flushMs: number;
}
export declare class UsageMeter {
    #private;
    readonly deps: UsageMeterDeps;
    constructor(deps: UsageMeterDeps);
    /** Count one stored webhook for `shopDomain` on the UTC day of `storedAt`. Synchronous: nothing waits on the database. */
    add(shopDomain: string, storedAt: number): void;
    /** Count one webhook whose COMMIT failed, if Postgres says that transaction `xid` was committed after all. Synchronous too. */
    addIfCommitted(shopDomain: string, storedAt: number, xid: string): void;
    /** Counted webhooks not known to be written, and those whose own COMMIT is not settled yet. */
    pendingEvents(): number;
    /** Write the sums. One write at a time; a failure keeps them for the next. */
    flush(): Promise<void>;
    /** Write what is left, for CLOSE_WAIT_MS at most, and log by name what is not known to be written. */
    close(): Promise<void>;
}

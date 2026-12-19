import pg from "pg";
import type { KitApi } from "../app/types.js";
import type { AppDefinition } from "../app/types.js";
import type { Env } from "../host/types.js";
import { type RunningApp } from "../runtime/start.js";
export { grantAll } from "./grants.js";
/** Seed a test Shop through the backend Internal API, without install actions or OAuth. */
export declare function seedShopifyShop(api: KitApi, fields: {
    id: string;
    myshopifyDomain: string;
    [field: string]: unknown;
}): Promise<Record<string, any>>;
export declare const DEFAULT_TEST_ADMIN_URL = "postgres://postgres@127.0.0.1:5418/postgres";
export declare const MIN_POSTGRES_MAJOR = 18;
export declare function testAdminUrl(env?: Env): string;
export interface TestDatabase {
    name: string;
    /** Connection string for the App (same credentials as the admin URL). */
    url: string;
    /** e.g. "18.1" */
    serverVersion: string;
    /** The role the tests connect as (`current_user` on the admin URL), so an assertion never assumes `postgres`. */
    role: string;
    /** Refuse new connections to this database and terminate the open ones. */
    block(): Promise<void>;
    /** Accept connections again. */
    unblock(): Promise<void>;
    /** Run SQL as the admin, inside this database. */
    sql<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params?: unknown[]): Promise<R[]>;
    drop(): Promise<void>;
}
/** Create a fresh, empty database for one suite on the test cluster. */
/**
 * Refuse a test server the seam tests would misread. Postgres 18+ (MIN_POSTGRES_MAJOR), and UTF8: a database
 * made from a SQL_ASCII template1 (`initdb` under `LC_ALL=C` without `-E UTF8`) compares bytes, not
 * characters, so the GDPR redaction's Unicode separators stop matching and dozens of tests fail for a reason
 * that has nothing to do with the code (seen 2026-11-28). Initialize a local server with
 * `initdb -E UTF8 --locale=en_US.UTF-8` (and start it with `LC_ALL=en_US.UTF-8` on macOS).
 */
export declare function checkTestServer(server: {
    version: string;
    encoding: string;
}, where: string): void;
export declare function createTestDatabase(opts?: {
    adminUrl?: string;
    prefix?: string;
}): Promise<TestDatabase>;
/** A Postgres URL on a local port where nothing listens: a stopped database server. */
export declare function stoppedDatabaseUrl(): Promise<string>;
export interface TestApp extends RunningApp {
    /** fetch() against the App's base URL. */
    fetch(path: string, init?: RequestInit): Promise<Response>;
    /** GET a path and parse JSON. */
    get<T = any>(path: string, init?: RequestInit): Promise<{
        status: number;
        headers: Headers;
        body: T;
    }>;
    /**
     * The App's KIT_SERVICE_SECRET: the one passed in `env`, else a random one startTestApp made, so an App that
     * declares a Pub/Sub delivery starts (glow-platform#3373). Send it as `Authorization: Bearer <secret>` on a push or tick.
     */
    serviceSecret: string;
    /**
     * Deliver a webhook the way Shopify does, through the door the App mounts: a Pub/Sub push (the body base64 in
     * message.data, Shopify's headers as attributes, the service secret as the push's identity) when its declared
     * delivery is Pub/Sub, a signed HTTPS POST when it is HTTPS. Signed with SHOPIFY_API_SECRET from `env`. The answer
     * is the door's own (200 `stored`, `duplicate`, `dropped`, ...).
     */
    deliverWebhook(webhook: TestWebhook): Promise<Response>;
}
export interface TestWebhook {
    /** e.g. `products/update`. */
    topic: string;
    /** The Shop's myshopify domain. */
    shop: string;
    /** The JSON body: an object is serialised, a string sent as it is. */
    body: unknown;
    /** X-Shopify-Webhook-Id (default random). */
    webhookId?: string;
    /** X-Shopify-Event-Id (default `event-<webhookId>`). */
    eventId?: string;
    /** X-Shopify-API-Version (default the App's webhooks.apiVersion). */
    apiVersion?: string;
    /** Which door, when the App mounts both (WEBHOOKS_CUTOVER=on, or no delivery declared). */
    door?: "pubsub" | "https";
    /** Sign with this secret instead of SHOPIFY_API_SECRET. */
    secret?: string;
}
export interface StartTestAppOptions {
    /** The App definition, or the path of its module. */
    app: AppDefinition | string;
    /** A database from createTestDatabase(), or a bare connection string. */
    database?: TestDatabase | string;
    /** Extra env. The App gets only this env (plus DATABASE_URL, GLOW_RELEASE, and HEALTH_CACHE_MS=0 unless given), not the test runner's. */
    env?: Record<string, string>;
    /** Default `local`. */
    adapter?: string;
}
export declare function startTestApp(opts: StartTestAppOptions): Promise<TestApp>;

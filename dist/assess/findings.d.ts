import type { At } from "./inventory.js";
export type Category = "script" | "agent" | "differs" | "unsupported";
export interface Rule {
    category: Category;
    /** Listed among the traps as well as in its category. */
    trap?: true;
    title: string;
    /** What to do about it. */
    fix: string;
}
export interface Finding {
    code: keyof typeof RULES;
    category: Category;
    trap: boolean;
    title: string;
    /** The specific case: names, counts, values that are not secret. */
    detail: string;
    at: At[];
    fix: string;
}
/** The front door (Cloudflare in front of the host) ends a request at about 100 s (README, "Enqueueing from the browser"). */
export declare const FRONT_DOOR_MS = 100000;
export declare const RULES: {
    readonly models: {
        readonly category: "script";
        readonly title: "Models convert to a Drizzle schema";
        readonly fix: "`glow-kit port-schema api/models --app <id> --types <snapshot> --out <dir>`.";
    };
    readonly "unscoped-unique": {
        readonly category: "script";
        readonly title: "A field declares uniqueness across Shops";
        readonly fix: "Confirm that a value used by one Shop should prevent another Shop from using it.";
    };
    readonly "model-actions": {
        readonly category: "script";
        readonly title: "Action files load unchanged through the compat layer";
        readonly fix: "None: `api/models/<model>/actions/*` and `api/actions/*` load as they are.";
    };
    readonly schedules: {
        readonly category: "script";
        readonly title: "Schedules become Kit schedules";
        readonly fix: "`fromGadgetScheduler(action, options.triggers.scheduler)` in `defineApp({ jobs: { schedules } })`.";
    };
    readonly routes: {
        readonly category: "script";
        readonly title: "Routes load unchanged";
        readonly fix: "None: `api/routes` files load by the same names.";
    };
    readonly permissions: {
        readonly category: "script";
        readonly title: "Roles and grants are read by the compat layer";
        readonly fix: "Pass the permissions export to `createCompat({ permissions })`.";
    };
    readonly "shopify-config": {
        readonly category: "script";
        readonly title: "Shopify app configs are regenerated for the Platform";
        readonly fix: "`glow-kit webhooks toml --env <env> --write` rewrites the webhook subscriptions; the move sets `application_url` and `redirect_urls` to the Platform's address.";
    };
    readonly "config-host": {
        readonly category: "script";
        readonly title: "A Shopify app config names the Source's host";
        readonly fix: "Rewritten with the config (above): the Source's address goes out of `application_url`, `redirect_urls` and the webhook `uri`.";
    };
    readonly "source-env": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "A variable the Source sets is read";
        readonly fix: "The Platform does not set it. Replace the read: a switch on the environment becomes `GLOW_ENV` (exactly `production`) or an App setting, an address becomes `GLOW_APP_URL`.";
    };
    readonly "source-host": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "The Source's host is written into code";
        readonly fix: "Replace it with the Platform's address, read from a setting (`GLOW_APP_URL` on the server; a build-time value in an extension), and keep the old host only where the forwarder needs it.";
    };
    readonly "extension-lockfile": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "An extension has its own lockfile";
        readonly fix: "Pick one package manager: the Platform builds with npm. Delete the extension's yarn or pnpm lockfile and install it as a workspace of the App, or keep its own package-lock.json.";
    };
    readonly "extension-built-output": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "An extension's output is built and not stored";
        readonly fix: "The Platform deploys what the repository holds: add the build to the release (a script the deploy runs) or commit its output.";
    };
    readonly "vendored-tarball": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "A package is vendored as a tarball";
        readonly fix: "Publish it to a registry the Platform's build can read, or commit it where the lockfile's path will still resolve.";
    };
    readonly symlink: {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "The tree holds a symlink";
        readonly fix: "A build from a git archive keeps it, a copy may not: replace it with the file, or make sure what it points at is in the repository.";
    };
    readonly "app-proxy-source": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "The app proxy points at the Source";
        readonly fix: "Point `[app_proxy] url` at the Platform's `/_kit/app-proxy` and turn on `compat: { appProxy: true }`; check that the theme's calls are global actions granted to `unauthenticated` or `shopify-storefront-customers`.";
    };
    readonly "network-access": {
        readonly category: "agent";
        readonly trap: true;
        readonly title: "The storefront's network access is not declared for the Platform";
        readonly fix: "Shopify refuses the config deploy of a storefront app without it, and the cutover is a config deploy. In each Shopify config, list in `[network_access] allowed_sources` every external host the App's storefront code loads from or calls, with the Platform's address in place of the Source's. Read that code to make the list: an empty one states that nothing external is used.";
    };
    readonly "source-dependency": {
        readonly category: "agent";
        readonly title: "A package from the Source";
        readonly fix: "Replace it: `gadget-server` with the Kit's shim, the Source's React client with `…/compat/client` and `…/react`, a forked tool with its upstream.";
    };
    readonly "source-import": {
        readonly category: "agent";
        readonly title: "An import the Kit's `gadget-server` shim does not export";
        readonly fix: "Rewrite it: a generated context type (`UpdateWidgetActionContext`) to `ActionContext`, `connections` to the one the action's context passes, and a `gadget-server/*` plugin or error boundary (`/vite`, `/react-router`) to the App's own.";
    };
    readonly "sentry-connection": {
        readonly category: "agent";
        readonly title: "Sentry is connected by the Source";
        readonly fix: "Install `@sentry/node` in the App and set `SENTRY_DSN`: the Kit reports the same errors (README, \"Error reporting (Sentry)\").";
    };
    readonly "options-unread": {
        readonly category: "agent";
        readonly title: "An action's options are not a plain literal";
        readonly fix: "Read them by hand: the timeout, the transaction and the triggers below are a best effort.";
    };
    readonly "schema-unread": {
        readonly category: "agent";
        readonly title: "A model schema is not a plain literal";
        readonly fix: "port-schema reads only a plain object literal: inline what it imports.";
    };
    readonly "schedule-unread": {
        readonly category: "agent";
        readonly title: "A schedule in a form the Kit's reader does not know";
        readonly fix: "Write the cron by hand in `defineApp({ jobs: { schedules } })`.";
    };
    readonly "route-unread": {
        readonly category: "agent";
        readonly title: "A route file the Kit's loader does not accept";
        readonly fix: "Rename it to `<METHOD>-<path>.ts`, or move it out of `api/routes`.";
    };
    readonly "reserved-route": {
        readonly category: "agent";
        readonly title: "A route on a path the Kit reserves";
        readonly fix: "Move the route: the Kit answers this path itself.";
    };
    readonly "second-shopify-app": {
        readonly category: "agent";
        readonly title: "A second Shopify app in the repository";
        readonly fix: "Only the root app moves with the App. Decide where the other one is hosted.";
    };
    readonly "other-deployable": {
        readonly category: "agent";
        readonly title: "Something else in the repository is deployed on its own";
        readonly fix: "It does not move with the App: decide who deploys it, and repoint whatever it calls on the Source.";
    };
    readonly "shopify-sync": {
        readonly category: "agent";
        readonly title: "The Source's Shopify sync is called";
        readonly fix: "The Kit's sync replaces it (`defineApp({ sync })`); the shims answer 501 until then.";
    };
    readonly "current-shop": {
        readonly category: "agent";
        readonly title: "`connections.shopify.currentShop` is read";
        readonly fix: "Not in the Kit yet: read the Shop record by `currentShopId`.";
    };
    readonly "customer-authentication": {
        readonly category: "agent";
        readonly title: "Customers sign in to the App";
        readonly fix: "The Kit accepts storefront customers through the app proxy only; anything else they use needs a plan before the move.";
    };
    readonly "unknown-config": {
        readonly category: "agent";
        readonly title: "A Source config file could not be read";
        readonly fix: "Read it by hand: it is not a plain literal.";
    };
    readonly "raw-graphql": {
        readonly category: "agent";
        readonly title: "Raw GraphQL from the browser";
        readonly fix: "The Kit has no GraphQL endpoint: rewrite each query as the `useFindMany` / `api` read it stands for (same filter, sort and selection). A query no model read can express (an aggregate, a field the models do not hold) needs a global action instead.";
    };
    readonly "unsized-read": {
        readonly category: "agent";
        readonly title: "A read that states no size";
        readonly fix: "It returns 50 rows at most, on the Source and on the Kit, and says nothing about the rest: state `first`, read every page, or mark it `check-reads-ok: <reason>`. `glow-kit check-reads` lists these, and the reads it could not follow.";
    };
    readonly connection: {
        readonly category: "agent";
        readonly title: "A connection other than Shopify";
        readonly fix: "The Kit connects to Shopify only: replace it with the service's own SDK and a secret.";
    };
    readonly "live-query": {
        readonly category: "differs";
        readonly title: "A live query";
        readonly fix: "The Kit polls every 2 s instead of pushing (`liveIntervalMs`): check the screen still works at that rate, or drop `live`.";
    };
    readonly "long-request": {
        readonly category: "differs";
        readonly title: "A browser request longer than the front door allows";
        readonly fix: "The Kit runs it as a job the admin polls rather than one long request (the front door ends a request at about 100 s): call it with `api.enqueue(api.x, params)` and `await handle.result()`.";
    };
    readonly "long-transaction": {
        readonly category: "differs";
        readonly title: "A model action allowed more than the Kit's 8 seconds";
        readonly fix: "The Kit runs it, but commits a transaction within 8 s whatever `timeoutMS` says (`GGT_TRANSACTION_TIMEOUT`): check how long it really takes, and move a slow part out of the transaction (a global action, or a job it enqueues).";
    };
    readonly "encrypted-string": {
        readonly category: "differs";
        readonly title: "An encrypted string field";
        readonly fix: "The Kit stores it as plain `text` (the export reads it decrypted). Decide whether the App encrypts it itself before the move, and say so to the Client.";
    };
    readonly "unsupported-field": {
        readonly category: "unsupported";
        readonly title: "A field type the Kit does not store";
        readonly fix: "port-schema stops on it. `computed`: reimplement as code. `password`: needs the Source's hashes and a sign-in the Kit does not have. `vector`: needs pgvector, which the App's role cannot create.";
    };
    readonly "unknown-field-type": {
        readonly category: "unsupported";
        readonly title: "A field type the Kit does not know";
        readonly fix: "Add it to the Kit's field types, or change the model, before the move.";
    };
    readonly "non-shopify-auth": {
        readonly category: "unsupported";
        readonly title: "A user model or sign-in that is not Shopify's";
        readonly fix: "The Kit signs in Shops and storefront customers only: the App's own users need an auth module first.";
    };
    readonly "filtered-grant": {
        readonly category: "unsupported";
        readonly title: "A filtered grant the Kit cannot honour";
        readonly fix: "The App does not start with it, on a model for `shopify-app-users` or on a global action for any role: rewrite the filter as Shop scope, or remove the grant and check it in a server route or action.";
    };
    readonly "namespaced-action": {
        readonly category: "unsupported";
        readonly title: "A namespaced global action";
        readonly fix: "The compat loader takes `api/actions/<action>` only: flatten it and rename its callers (`api.ns.x` → `api.nsX`).";
    };
    readonly "namespaced-model": {
        readonly category: "unsupported";
        readonly title: "A namespaced model";
        readonly fix: "port-schema reads `api/models/<model>` only: flatten it and rename its callers.";
    };
    readonly upsert: {
        readonly category: "unsupported";
        readonly title: "`upsert`";
        readonly fix: "Not in the compat api: find by the unique field, then `create` or `update`.";
    };
    readonly atomics: {
        readonly category: "unsupported";
        readonly title: "`_atomics`";
        readonly fix: "Not in the compat api: do the increment in SQL in the action's transaction, or under a lock.";
    };
    readonly "timeout-over-max": {
        readonly category: "unsupported";
        readonly title: "An action allowed longer than any job can run";
        readonly fix: "Split it: the Kit refuses a `timeoutMS` above 24 hours less a minute.";
    };
    readonly "customer-account-extension": {
        readonly category: "unsupported";
        readonly title: "A customer-account extension";
        readonly fix: "The Kit does not accept customer-account session tokens yet: the extension's calls to the App need that first.";
    };
};
export type Code = keyof typeof RULES;
export declare function finding(code: Code, detail: string, at?: At[]): Finding;

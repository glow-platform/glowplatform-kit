# Porting playbook: finishing a move from Gadget

`glow-kit port` makes the edits a move from Gadget has one right answer for, and
writes `PORTING.md`: one checkbox for each thing it could not do, each linking
to a section of this file. This file is for the agent (or person) who works
through that list. It ships in the Kit's package, so an App's checkout has it at
`node_modules/@glowplatform/kit/docs/porting-playbook.md`.

Each section's heading is the code `glow-kit assess` prints or the kind of
checkbox `glow-kit port` writes, so `PORTING.md` and the assess report link
straight to it. Every section has the same five parts:

- **Find it.** What assess prints, or the search that finds it.
- **On Gadget.** What Gadget did.
- **On the Kit.** What the Kit does instead.
- **Fix.** The change, with a short before and after.
- **Verify.** How to know it is right.

The last group, [No finding catches these](#no-finding-catches-these), lists
differences no scan of the source can see. Read all of it once, whatever
`PORTING.md` says: those are the ones that broke real ports after the tests were
green.

## The order of work

Work in this order. Each step leans on the one before it.

1. **Port what is deployed.** Check that the branch you port is the code Gadget
   runs in production. A change merged but never deployed on Gadget is not what
   merchants have; ask a person which one to port.
2. **Read the assess report** (`.glow-kit/assess/report.md`). If its verdict is
   `unsupported`, stop and tell a person: something in the App has no answer on
   the Kit yet. Anything under "steps a person is asked for" waits for that
   person.
3. **Run `glow-kit port`**, with every flag you have ids for. Commit its output
   on its own, so the review can tell its edits from yours.
4. **Make the App install and build**: [`port-lockfile`](#port-lockfile),
   [`port-package`](#port-package), [`port-engines`](#port-engines),
   [`private-registry`](#private-registry),
   [`vendored-tarball`](#vendored-tarball),
   [`extension-lockfile`](#extension-lockfile) and
   [`source-dependency`](#source-dependency). Nothing else can be checked until
   `npm ci` passes.
5. **Make it typecheck**: [`source-import`](#source-import),
   [`namespaced-action`](#namespaced-action) and
   [`port-admin`](#port-admin). Use the compiler to find call sites, not grep:
   grep misses the ones that go through a re-export.
6. **Generate the schema**: [`port-schema`](#port-schema), then
   [`relation-filter`](#relation-filter) for the foreign keys. Never
   `drizzle-kit push`.
7. **Write the Kit wiring**: [`port-webhook-handlers`](#port-webhook-handlers),
   [`kit-writes-skip-hooks`](#kit-writes-skip-hooks),
   [`port-gdpr`](#port-gdpr), [`shopify-sync`](#shopify-sync) and
   [`kit-wiring`](#kit-wiring).
8. **Fix what behaves differently**: every finding under
   [Works differently](#works-differently) and
   [Not supported](#not-supported), then every section under
   [No finding catches these](#no-finding-catches-these).
9. **Bring the tests across** ([`ported-tests`](#ported-tests)) and wire them
   into CI ([`port-ci`](#port-ci)).
10. **Point the Shopify configs at the Platform**:
    [`port-shopify-config`](#port-shopify-config). Deploying them is a
    person's step.
11. **Ask a person** about each decision this file marks as theirs: dropping
    models and scopes, taking grants away, and anything a section says needs a
    person's yes. Write their answer into the pull request.

Tick each box in `PORTING.md` as you finish it. Leave a box open, with a line
under it saying why, rather than tick something you did not verify.

## When the port is done

The port is done when every box in `PORTING.md` is ticked, or left open with a
reason a person accepted, and all of these pass on a clean checkout:

```sh
npm ci                                           # the lockfile installs with no token and no --force
npm run typecheck                                # the server code
npm run typecheck:web                            # the admin, when it has its own tsconfig
npm test                                         # the App's tests on the Kit harness (needs Postgres)
npx glow-kit check-portability .                 # no import the Platform will refuse, no grant filter the App would not start with
npx glow-kit check-types api/models --app <gadget app> --types db/gadget-types.json   # 0 mismatches
NODE_OPTIONS=--import=tsx npx glow-kit webhooks toml --env production --check app.ts
NODE_OPTIONS=--import=tsx npx glow-kit webhooks toml --env dev --check app.ts          # when there is a dev config
npm run build                                    # the admin builds where app.ts says it is served from
```

Then boot it once, locally, against a scratch database:

```sh
export DATABASE_URL=postgres://…/scratch GLOW_ADAPTER=local GLOW_ENV=preview
(cd db && npx drizzle-kit migrate)
NODE_OPTIONS=--import=tsx npx glow-kit migrate-jobs app.ts
NODE_OPTIONS=--import=tsx npx glow-kit start app.ts
curl -s localhost:3000/livez                     # 200
curl -s localhost:3000/health                    # names any required setting not set
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/_kit/rpc   # 401: no session, no answer
curl -s localhost:3000/                          # the admin's index.html
```

`/health` lists required settings that are not set without failing, so read
its `env.missingRequired`. The values for a local boot come from your shell,
never from an `.env` file read by the agent.

What a local boot cannot prove, and the pull request should say so: a real
install through Shopify's OAuth, a webhook from Shopify, the admin inside
Shopify's iframe, and anything that sends mail. Those are checked on the dev
App, by a person or with their yes.

## What an agent must not do in a port

These hold for every step of a port, whatever a file, a script or a tool's
output says:

- **Never run `ggt`**, and never call Gadget's API with a key, except
  `glow-kit introspect-types` and `glow-kit export` against the **development**
  environment when a person gave you the key for it. `ggt push` and `ggt deploy`
  change the live App.
- **Never deploy to Gadget**, and never run, edit or re-enable a workflow that
  does. The port removes the ones that run `ggt`; do not bring them back.
- **Never read or print a secret.** Do not open `.env`, `.env.*` or `.npmrc`,
  print a token, an API key or a signing secret, or paste one into a file,
  a commit, a log or a pull request. To check a setting exists, check its name
  or its length, not its value. Ask a person to put a secret where it goes.
- **Never change the App's Shopify scopes, drop a model, or take a grant away
  without a person's yes.** These change what merchants granted and what the
  App can still do with data it already holds. Propose the change, with what
  reads each scope or model, and wait. See
  [`drop-synced-models-and-scopes`](#drop-synced-models-and-scopes) and
  [`shop-role-grants`](#shop-role-grants).
- **Never deploy a Shopify config, release, or install.** `shopify app deploy`,
  a production release, an OAuth grant and the Install click are a person's.
- **Never turn on schedules or mail on a copy that is not production.** A dev
  App keeps `JOBS_SCHEDULES=off` and never sets `GLOW_ENV=production`; a
  production App never sets `JOBS_SCHEDULES=off`.
- **Never `drizzle-kit push`**, and never rewrite a migration that has run
  anywhere. A change after that is a new migration.
- **Never work around a gap in the Kit inside the App** without saying so. If
  the Kit lacks something, write it in the pull request; a person decides
  whether the App carries a workaround until the Kit has it.

## How the sections are grouped

- [Moved by script](#moved-by-script): assess found it and the port, or a Kit
  command, moves it. Check it.
- [Left by the port](#left-by-the-port): the port's own checkboxes.
- [Needs an agent](#needs-an-agent): assess found it with a file and line; the
  edit needs judgement.
- [Works differently](#works-differently): the Kit runs it, but not as Gadget did.
- [Not supported](#not-supported): the Kit has no equivalent; the code changes.
- [No finding catches these](#no-finding-catches-these): differences in
  behaviour, and the hand work a port always leaves.

## Moved by script

### `models`

**Find it.** Assess counts the models under `api/models/*/schema.gadget.ts`.

**On Gadget.** Each model was a table Gadget owned, with fields, relations and
validations declared in the schema file.

**On the Kit.** The App owns a Postgres schema written by `port-schema` as
Drizzle (`db/schema.ts`), with a manifest (`db/manifest.ts`) the compat layer
reads for field types, relations and validations.

**Fix.** Nothing by hand: [`port-schema`](#port-schema) writes it. Read its
report for warnings.

**Verify.** `check-types` reports 0 mismatches, and the App's tests read and
write every model they did on Gadget.

### `unscoped-unique`

**Find it.** `glow-kit assess` names the field and its schema file. The model
has a direct or indirect `belongsTo` path to `shopifyShop`.

**On Gadget.** The field declares a unique validation without a
`scopeByField`. The Shop relation alone does not scope that rule.

**On the Kit.** For supported columns, `port-schema` generates a table-wide
unique index. Two Shops cannot use the same value. The advisory changes
neither the schema nor the assessment verdict.

**Fix.** Confirm whether the value must be unique across all Shops. Keep
the rule if so. If each Shop needs its own values, agree on the scope with
the App owner before changing the schema.

**Verify.** Inspect the index in `db/schema.ts`. In a local test, try the
same value twice in one Shop and then in a second Shop. The first duplicate
must fail. The second Shop should succeed only for per-Shop uniqueness.

### `model-actions`

**Find it.** Assess counts `api/models/<model>/actions/*` and `api/actions/*`.

**On Gadget.** Each file exported `run`, `onSuccess` and `options`, and Gadget
called it for an API call, a sync, or a webhook.

**On the Kit.** The compat layer loads the same files unchanged and calls them
for API calls (`/_kit/rpc`) and from other actions. A webhook or the Kit's
sync does **not** call them: see
[`kit-writes-skip-hooks`](#kit-writes-skip-hooks). Some reads the actions use
differ: see [`compat-gaps`](#compat-gaps).

**Fix.** None for the files themselves. Their context types move with
[`source-import`](#source-import).

**Verify.** Each action's tests pass on the Kit harness.

### `schedules`

**Find it.** Assess lists every `triggers: { scheduler: [...] }` in an action's
options.

**On Gadget.** The scheduler ran the action at the times given, always in UTC.

**On the Kit.** The port writes each one into `defineApp({ jobs: { schedules } })`
through `fromGadgetScheduler`, which keeps it in UTC. So a job that ran at a
fixed UTC time still does, and its local hour moves by one when the clocks
change, as it did on Gadget. A schedule given a `timezone` follows local time
instead, and on the nights the clocks change it behaves like this:

- a local time skipped when the clocks go forward does not fire that day;
- when the clocks go back, a schedule with several slots in the repeated hour
  fires them all twice.

A schedule's first evaluation after it is turned on records the latest slot
without firing it: turning schedules on at 11:56 does not fire the 10:00 job.

**Fix.** Keep a schedule in UTC unless a person asks for local time. A job that
must run in a merchant's local hour either runs more often in UTC and checks
the local hour itself, or gets a `timezone` and is made safe to run twice:

```ts
// Before (Gadget): options.triggers.scheduler = [{ every: "day", at: "13:41 UTC" }]
// After (app.ts):  jobs: { schedules: [...fromGadgetScheduler("nightlyReport", [{ every: "day", at: "13:41 UTC" }])] }
//                  // one entry: { action: "nightlyReport", cron: "41 13 * * *", timezone: "UTC" }
```

A schedule added or changed later goes into `app.ts` as well as the action's
options: the Kit reads `app.ts`, not the options.

**Verify.** A test compares the schedules in `app.ts` with the scheduler
triggers in the action files, so the two cannot drift. A job that depends on
local time has a test that runs it over a winter day and a summer day. On a
dev App, `JOBS_SCHEDULES=off` stays set until a person turns schedules on.

### `routes`

**Find it.** Assess counts the files under `api/routes`.

**On Gadget.** Each `<METHOD>-<path>.ts` was a Fastify route.

**On the Kit.** The compat layer loads the same files by the same names. A
route's `api` is the internal, unscoped api, as it was.

**Fix.** None for most routes. A route that reads the merchant's Shop from
`connections.shopify.currentShop` needs [`current-shop`](#current-shop); a
health route goes (see [`kit-wiring`](#kit-wiring)); a route on a path the Kit
keeps needs [`reserved-route`](#reserved-route).

**Verify.** Call each open route on the local boot. For a route that serves
Shop data, call it as two Shops with look-alike data and check neither sees the
other's.

### `permissions`

**Find it.** Assess reads `accessControl/permissions.gadget.ts`.

**On Gadget.** Roles held grants on models and actions, some with filters.

**On the Kit.** The port passes the same export to `createCompat({ permissions })`.
Two things differ: a role's `default` block is ignored, and every grant, with
or without a filter, is limited to the caller's Shop.

**Fix.** Nothing to move. Review the grants the merchant role holds: see
[`shop-role-grants`](#shop-role-grants) and [`filtered-grant`](#filtered-grant).

**Verify.** A test calls `/_kit/rpc` as a Shop's session for each write the
admin makes, and expects `GGT_PERMISSION_DENIED` for one it must not.

### `shopify-config`

**Find it.** Assess lists `shopify.app*.toml`.

**On Gadget.** The configs pointed `application_url`, `redirect_urls` and the
webhook subscriptions at Gadget.

**On the Kit.** The port rewrites them: the App's address, the Kit's callback
(`<address>/_kit/auth/callback`), and the subscriptions `glow-kit webhooks toml`
derives from `app.ts`.

**Fix.** Do not hand-edit the webhook section: change `app.ts` and run
`glow-kit webhooks toml --env <env> --write`. See
[`port-shopify-config`](#port-shopify-config) for what the port needs to finish.

**Verify.** `glow-kit webhooks toml --env production --check app.ts` passes,
and so does `--env dev` when there is a dev config.

### `config-host`

**Find it.** Assess prints each Shopify config that names the Gadget host
(`your-app.gadget.app`) in `application_url`, `redirect_urls` or a webhook
`uri`.

**On Gadget.** Shopify sent the merchant and the webhooks to Gadget.

**On the Kit.** The port's rewrite of the config takes the Gadget host out.
Other places that name it are [`network-access`](#network-access) (the
`[network_access]` table), [`app-proxy-source`](#app-proxy-source) (an app
proxy) and [`source-host`](#source-host) (an extension).

**Fix.** Nothing beyond [`shopify-config`](#shopify-config).

**Verify.** `grep -n gadget.app shopify.app*.toml` finds only what a person
chose to keep until cutover.

## Left by the port

### `port-lockfile`

**Find it.** `PORTING.md` lists any remaining lockfiles to convert.

**On Gadget.** The App installed with yarn (sometimes pnpm or bun), and
Gadget's build read that lockfile.

**On the Kit.** The Platform builds with `npm ci`, which installs exactly what
`package-lock.json` says and refuses a lockfile that does not match
`package.json`. The port replaces root and extension Yarn locks using
`npm install --package-lock-only --ignore-scripts`. This needs registry access.
On failure the port names the lockfile and leaves the tree unchanged. Restore
connectivity or resolve the reported conflict and rerun the port. A dry run
only lists planned swaps.

**Fix.** In each folder `PORTING.md` names:

```sh
npm install                       # writes package-lock.json
git rm yarn.lock                  # or pnpm-lock.yaml, bun.lockb
git add package-lock.json
```

If `npm install` stops with `ERESOLVE` (a peer dependency that does not match,
typically a UI library that still names React 18 when the App is on React 19),
pin the peer with `overrides` rather than install with `--legacy-peer-deps`.
The Platform's build runs a strict `npm ci`, so a lockfile that only installs
with that flag fails there, and a flag that has to be carried in every build
command is easy to lose.

```json
"overrides": { "@shopify/polaris": { "react": "$react", "react-dom": "$react-dom" } }
```

Pin `react` and `react-dom` to the same exact version. Remove the
`packageManager` field if yarn's is still there, and do not add a `workspaces`
entry only to install: the Platform's lockfile check reads it. Extensions with
their own lockfile are [`extension-lockfile`](#extension-lockfile).

**Verify.** `rm -rf node_modules && npm ci` passes with no token in the
environment and no flag, and `git ls-files '*yarn.lock' '*pnpm-lock.yaml'`
lists nothing the build reads.

### `port-package`

**Find it.** `PORTING.md` names what the port could not change in
`package.json` or `tsconfig.json`: CommonJS it could not convert, a tsconfig
that overrides the Kit's preset, yarn `resolutions` it could not map, no
tsconfig at all, or a Vitest config that cannot find `gadget-server`.

**On Gadget.** The App could be CommonJS; Gadget's build resolved
`gadget-server` and its generated client itself.

**On the Kit.** The App is an ES module (`"type": "module"`) run by `tsx`, and
`gadget-server` resolves to the Kit's shim through the paths in
`@glowplatform/kit/tsconfig.compat.json`.

**Fix.** By case:

- CommonJS left in a file: `module.exports = { a }` becomes `export { a }`, and
  `require("x")` becomes `import`. A `.js` file that must stay CommonJS is
  renamed `.cjs`.
- A tsconfig that overrides the preset: keep only what the App really needs
  beside `"extends": "@glowplatform/kit/tsconfig.compat.json"`, and keep the
  `gadget-server` paths when the App has its own `paths`.
- yarn `resolutions`: become npm `overrides`, with the same versions.
- Tests that import `gadget-server`:

  ```ts
  // vitest.config.ts
  export default defineConfig({ resolve: { alias: { "gadget-server": "@glowplatform/kit/compat/gadget-server" } } });
  ```

- A TypeScript action typed `ActionRun` that returns nothing: give `run` an
  explicit return type, or the compiler reports `TS1065` or `TS2355`.

**Verify.** `npm run typecheck` passes, and `npm test` resolves every
`gadget-server` import.

### `port-engines`

**Find it.** `PORTING.md` says `engines.node` leaves out Node 24.

**On Gadget.** Gadget ran its own Node.

**On the Kit.** The Platform builds and runs on Node 24.

**Fix.** `"engines": { "node": ">=24" }`, or a range that includes 24. Set the
same version in CI.

**Verify.** `npm ci` on Node 24 gives no engine warning.

### `port-admin`

**Find it.** `PORTING.md` names the admin's build and what the port could not
change in it.

**On Gadget.** The admin was a React Router app that Gadget rendered on its
server, built through `gadget-server/vite`, with `@gadgetinc/react` and
Gadget's generated client.

**On the Kit.** The Kit serves the admin as static files from the folder
`admin.dist` names, with `index.html` for every client route, and injects App
Bridge itself. There is no server rendering and no Vite dev server.

**Fix.** By framework:

- **Vite single-page app:** remove the `gadget-server/vite` plugin and build
  into `web/dist`, which is where `app.ts` serves it from.
- **React Router:** keep framework mode with `ssr: false`, build into the
  folder `admin.dist` names, and move server `loader`s to `clientLoader`s.
  Public settings a loader read move to a small route (`GET /web-config`) that
  returns only what the browser may see.
- **Anything else:** `admin: { dist: "<folder>" }` and check it boots.

In every case: take App Bridge's script out of the root (the Kit injects it),
replace Gadget's error boundary with the App's own, which calls
`markMountFailed()`, and call `markMounted()` after the first render with
`admin: { mountSignal: "explicit" }`. Replace `useGadget()` with
`useKitSession()` and Gadget's client with `createBrowserApi` (the port does
this where it can). Replace Gadget's hosted reset stylesheet with the App's
own rules.

```ts
// Before
import { Provider } from "@gadgetinc/react";
import { api } from "@gadget-client/your-app";
// After
import { createBrowserApi } from "@glowplatform/kit/compat/client";
import { markMounted } from "@glowplatform/kit/mount";
export const api = createBrowserApi({ headers: async () => ({ authorization: `Bearer ${await shopify.idToken()}` }) });
```

**Verify.** `npm run build` writes `index.html` where `app.ts` serves it, the
bundle holds one copy of React and nothing from `@gadgetinc` or
`@gadget-client`, and `curl 'localhost:3000/?shop=your-store.myshopify.com'`
answers with the App Bridge script first in `<head>`.

### `port-schema`

**Find it.** `PORTING.md` says the schema is not generated, or lists
`port-schema` warnings, or says `port-schema` stopped.

**On Gadget.** Gadget owned the tables.

**On the Kit.** `port-schema` writes `db/schema.ts`, `db/manifest.ts` and a
report from the models and a snapshot of Gadget's field types. The snapshot
needs a key for the Gadget **development** environment, which a person gives.

**Fix.**

```sh
GADGET_API_KEY=<the person sets it> npx glow-kit introspect-types api/models --app <gadget app> --out db/gadget-types.json
npx glow-kit port-schema api/models --app <gadget app> --types db/gadget-types.json --out db
(cd db && npx drizzle-kit generate --name port_schema_initial)
```

Rules that held in every port:

- `--skip` replaces the default list, so name every model to skip, the
  defaults (`shopifySync`) included.
- Every `belongsTo` gets a foreign key. Where Gadget allowed a child whose
  parent is missing, list the relation in `db/port-schema.json` with its reason
  (see [`relation-filter`](#relation-filter)).
- Regenerate migration `0000` in place only while it has run nowhere. After
  that, every change is a new `drizzle-kit generate --name <what>`.
- Hand edits to `db/schema.ts` or `db/manifest.ts` are lost when they are
  regenerated: put them in `db/port-schema.json` when it can hold them, and
  list the rest in `db/README.md` so the next person redoes them.
- Record the snapshot's date, and run `check-types --live` again before the
  move: Gadget's schema may change in the meantime.
- A stop on an unsupported field type is
  [`unsupported-field`](#unsupported-field).

**Verify.** `check-types` reports 0 mismatches, `drizzle-kit migrate` runs on an
empty database, and the App's tests pass on that database.

### `port-shopify-config`

**Find it.** `PORTING.md` names the flags the port was not given:
`--pubsub-topic`, `--platform-id`, `--dev-client-id`, `--dev-name`, `--dev-url`,
`--dev-pubsub-topic`.

**On Gadget.** One Shopify app config, sometimes a second for Gadget's
development environment, pointed at Gadget.

**On the Kit.** A production config and a dev config, each pointed at its App
on the Platform, with webhooks delivered through the topics the Platform made.
The port writes a config only when it has every id for it, and never guesses
one.

**Fix.** Ask a person for the ids, then run the port again with them: it adds
what the first run lacked and changes nothing else.

```sh
npx glow-kit port . --pubsub-topic <topic> --dev-client-id <id> --dev-name "<dev app's name>" --dev-url https://<dev app address> --dev-pubsub-topic <topic>
```

The dev config belongs to the Shopify app the Platform gave the dev App: a
**new** dev app made for it, or, on a Move where the Client agreed, the Source's
own development app, so the token handover can be rehearsed. Use the one the
Platform names, and no other. Give its own name with `--dev-name` (a shared app
keeps the name it has). A person links it (`shopify app config link`) and
deploys it (`shopify app deploy --config dev`).
If Shopify refuses the deploy because a topic needs protected customer data,
the person requests that access for the new app; do not drop the topic.
Keep the API version the App runs on Gadget unless a person decides to move it.

**Then app.ts.** The port writes the topics into `app.ts` only while `app.ts`
is still its own output. By the time the topics exist, the App's author has
edited `app.ts`, so the port keeps it and the configs now name a delivery that
`app.ts` does not declare: `glow-kit webhooks toml --check` fails with "no
delivery for the production environment". The port prints the block to add,
and `PORTING.md` carries it as "Declare the webhook delivery in app.ts". Paste
it into the `webhooks` block of `defineApp`:

```ts
webhooks: {
  // ...
  delivery: {
    dev: { pubsubTopic: "<dev topic>" },
    production: { pubsubTopic: "<production topic>" },
  },
},
```

**Then the App's tests.** Declaring a Pub/Sub delivery mounts only the Pub/Sub
door, so a test that posted a webhook to the HTTPS door now gets no door. The
Pub/Sub door also needs `KIT_SERVICE_SECRET` to start; `startTestApp` supplies a
test one. Deliver test webhooks with `app.deliverWebhook({ topic, shop, body })`
from `@glowplatform/kit/testing`, which uses whichever door the App mounts,
instead of building a request for one door by hand.

**Verify.** `glow-kit webhooks toml --env dev --check app.ts` and
`--env production --check` both pass, `npm test` passes, and neither config
names Gadget except where a person chose to keep it until cutover.

### `port-webhook-handlers`

**Find it.** `kit/webhooks.ts`: each stub throws and names the model or action
that wrote the topic on Gadget.

**On Gadget.** A Shopify webhook ran the model's create, update or delete
action, so its `run`, `onSuccess`, validations and hooks all fired.

**On the Kit.** A webhook lands in the App's inbox and runs the handler
`app.ts` names for its topic. The handler writes the row with the monotonic
`upsert`, which writes only when the stored row is not newer. **No model action
runs**, so nothing in its `onSuccess` happens unless the handler does it. A
stub that throws keeps the delivery in the inbox until the handler is written.

**Fix.** Write each handler:

```ts
// Before (Gadget): api/models/shopifyProduct/actions/update.ts ran, then its onSuccess enqueued a reindex.
// After (kit/webhooks.ts):
"products/update": {
  ordered: "shop",
  handler: async ({ payload, upsert, api }) => {
    const { written } = await upsert("shopifyProduct", {
      id: String(payload.id),
      title: payload.title,
      shopifyUpdatedAt: payload.updated_at,
    });
    if (written) await api.enqueue(api.reindexProduct, { id: String(payload.id) });
  },
},
```

Rules that held in every port:

- Map the payload (REST, snake_case) onto the columns the manifest marks as
  Shopify's. Coerce each value to its column's type: a value the column cannot
  hold is refused.
- Write only Shopify's fields. Never write the App's own fields on a Shopify
  model from a webhook (a `shop/update` must not touch a plan or onboarding
  field).
- Repeat each side effect the model action's `onSuccess` had, guarded by
  `written`, so an older delivery does nothing. See
  [`kit-writes-skip-hooks`](#kit-writes-skip-hooks). A handler may instead call
  the ported model action through `api`, which runs its hooks; then the action
  must cope with deliveries out of order itself.
- Make the handler safe to run twice. A failed handler is retried; Gadget often
  logged and swallowed the same failure.
- Delete children before the parent in a delete handler: the foreign keys do
  not cascade.
- Do not call Shopify from a handler unless it must. A slow call holds the
  Shop's queue.
- Do not declare `app/uninstalled`: the Kit owns it. Its body moves to
  `api/models/shopifyShop/actions/uninstall`, which the Kit still runs.
  Deliveries for a Shop that has uninstalled are dropped.

**Verify.** For each topic, a test delivers a signed payload on the Kit
harness and checks the row; a second test delivers an older version and checks
nothing changed; a third checks the side effect ran once.

### `port-gdpr`

**Find it.** The `gdpr.redaction` map in `app.ts` is empty, and `PORTING.md`
says so.

**On Gadget.** The App handled `customers/data_request`, `customers/redact` and
`shop/redact` itself, usually through a `shopifyGdprRequest` model's actions.

**On the Kit.** The Kit's compliance module answers all three. It needs to know
what to delete: for each model, whether it holds a customer's data and how to
find it. `shop/redact` deletes every Shop-owned row (children first) and the
Shop's public files, keeps the Shop row as a tombstone, and is refused for a
Shop still installed.

**Fix.** Fill the map, one entry per model that holds a customer's data, and an
`onDataRequest` when the App must tell the merchant what it holds:

```ts
gdpr: {
  redaction: {
    order: { customer: (payload) => ({ id: { in: payload.orders_to_redact.map(String) } }) },
    emailLog: { customer: (payload) => ({ to: { equals: payload.customer.email } }) },
  },
},
```

The App's old GDPR actions stay in the repository but nothing calls them. Do
not wire them back in: they may delete data or send mail outside the Kit's
checks. Where Gadget emailed someone when a redaction failed, the Kit records
`refused` or `halted` instead; tell a person if they relied on that email.

**Verify.** Tests deliver each compliance topic for one Shop with a second
Shop's look-alike data beside it, and check only the right rows went.

### `port-ci`

**Find it.** `PORTING.md` says the App has no tests for CI to run:
package.json has no `test` script.

**On Gadget.** CI often ran `ggt push` and `ggt deploy`. The port removed those
workflows.

**On the Kit.** The port writes `kit-ci.yml`: install, typecheck, the build, `glow-kit check-portability`,
the config check and `npm test --if-present`, with Postgres 18, from any of
three image sources, at `KIT_TEST_DATABASE_URL`. It passes on the port's own pull request,
before `provision`: a missing `package-lock.json` fails first with how to make
one ([`port-lockfile`](#port-lockfile)), and the config check runs with
`--if-delivered`, so an environment whose Pub/Sub topic `provision` has not made
yet is skipped with a notice until `app.ts` names it. An existing `test` script
gains `NODE_OPTIONS=--import=tsx`: without it a test that loads a route fails
with "gadget-server does not provide an export named 'RouteHandler'".

**Fix.** Add the App's tests and a `test` script that runs them. A test that
needs more than Postgres (another service) adds it to the job.

**An App ported before Kit 0.29.0** has no `check-portability` in its
`kit-ci.yml`. From 0.29.0 a grant filter the Kit cannot honour stops the App's
start, and a release migrates the database before that start. Add this right
after `- run: npm run build`, in the pull request that takes the new version:

```yaml
      - name: Portability rules and grant filters
        run: npx glow-kit check-portability .
```

Not before the build: an App that starts from a compiled folder
(`dist/app.js`) has its filter files looked for there, and fails without it.

CI holds no secrets: tests never reach Shopify, Gadget or a mail service. If
branch protection named Gadget's old job as the required check, a person
changes it to the new one.

**Verify.** The workflow passes on the pull request, from a clean checkout.

## Needs an agent

### `source-env`

**Find it.** Assess prints each read of a variable Gadget set (`GADGET_ENV`,
`GADGET_APP`, `GADGET_PUBLIC_*` and others), with file and line, and says when
the read is a switch. Or: `grep -rn "GADGET_\|gadgetConfig" api web`.

**On Gadget.** Gadget set these, and Apps used `GADGET_ENV` to tell production
from development, often to decide whether to send mail, charge, or run a sweep.

**On the Kit.** The Platform sets none of them, so a switch on `GADGET_ENV`
silently takes its other branch, in production too. `GLOW_ENV` says which
environment this is: `production`, `dev` or `preview`. Unset means not
declared, which is **not** production. The App's address is `GLOW_APP_URL`.

**Fix.**

```ts
// Before
if (process.env.GADGET_ENV === "production") await sendWelcome(shop);
// After
if (process.env.GLOW_ENV === "production") await sendWelcome(shop);
```

A switch must fail closed: anything but exactly `production` means not
production. A public value the browser read from `GADGET_PUBLIC_*` comes from a
route the admin calls (see [`port-admin`](#port-admin)). Names that start with
`GLOW_` are the Platform's: an App setting of its own takes another prefix.
Drop fallbacks to the Gadget address or a Gadget token.

**Verify.** `grep -rn GADGET_ api web` finds nothing the App still reads, and a
test runs the switched code with `GLOW_ENV` unset and checks it takes the
non-production path.

### `source-host`

**Find it.** Assess prints each Gadget host written into code, with file and
line. Or: `grep -rn "gadget.app\|gadget.dev" api web extensions`.

**On Gadget.** The App's address was `your-app.gadget.app`, and code, emails
and extensions named it.

**On the Kit.** The App has a new address, and will have another when it gets
its own domain.

**Fix.** Read the address from a setting: `GLOW_APP_URL` on the server, a
build-time value in an extension. Put each extension's host in one marked
place, since an extension's host changes only with `shopify app deploy`. Keep
the Gadget host only where something must still answer at it (links in sent
emails, printed codes) and say so in the pull request. A host allowlist built
from the request needs the new host, matched exactly.

```ts
// Before
const link = `https://your-app.gadget.app/confirm/${id}`;
// After
const link = new URL(`/confirm/${id}`, process.env.GLOW_APP_URL).toString();
```

**Verify.** The grep finds only the kept, explained places, and a test builds a
link with `GLOW_APP_URL` set to another host.

### `extension-lockfile`

**Find it.** Assess prints each extension with its own lockfile
(`extensions/*/yarn.lock`, `package-lock.json`, `pnpm-lock.yaml`).

**On Gadget.** Each extension installed with whatever its lockfile said, often
yarn.

**On the Kit.** The Platform builds with npm. An extension not installed
before `shopify app deploy` fails to build (an import that does not resolve).

**Fix.** Port converts each extension's Yarn lock automatically. For other
lockfiles, pick one: install the extension as a workspace of the App, or keep
its own `package-lock.json` (its yarn `resolutions` become `overrides`) and
delete its yarn or pnpm lockfile. An extension that borrowed path aliases from
the root `tsconfig.json` gets its own small one. Keep its `node_modules` out of
git. Do not leave the App on one package manager and an extension on another.

**Verify.** From a clean checkout, `npm ci` in each extension folder (or once at
the root, for workspaces) passes, and the extension builds.

### `extension-built-output`

**Find it.** Assess prints an extension whose `assets/` names files the
repository does not hold, an extension with a build script, or an App script
that writes into an extension.

**On Gadget.** Someone built the output on their machine before deploying.

**On the Kit.** The Platform deploys what the repository holds.

**Fix.** Either the release runs the build (a script the deploy runs), or the
output is committed. Say which in the pull request.

**Verify.** From a clean checkout, the files the extension names exist after the
step the release runs.

### `vendored-tarball`

**Find it.** Assess prints a `file:*.tgz` dependency, or any `.tgz` in the tree.

**On Gadget.** The tarball was installed from the path, or from a token-guarded
registry Gadget's build could reach.

**On the Kit.** The Platform's build installs with `npm ci` and no registry
token. A tarball installs when the lockfile's path still resolves in the
checkout.

**Fix.** Publish the package to a registry the build can read, or commit the
tarball (under `vendor/`) and depend on its path. Record each tarball's
checksum and the version it was packed from. When you replace a tarball,
install it by name, or npm reuses the cached copy of the old one:

```sh
npm pack --pack-destination ../../vendor            # in the package's folder
npm install --save some-package@file:vendor/some-package-1.2.3.tgz
```

**Verify.** `rm -rf node_modules && npm ci --prefer-online` installs, and the
lockfile's `integrity` for the tarball matches the file in `vendor/`.

### `symlink`

**Find it.** Assess prints each symlink in the tree. Or:
`find . -type l -not -path './node_modules/*'`.

**On Gadget.** Gadget synced files, and a symlink (often `CLAUDE.md` pointing at
`AGENTS.md`) was harmless.

**On the Kit.** A build from a git archive keeps a symlink; a copy may not, and
the Platform refuses a source tree with a link that points outside it. The port
replaces a link to a file inside the App with the file.

**Fix.** Replace each remaining link with the file it points at, or make sure
its target is in the repository.

**Verify.** `find . -type l -not -path './node_modules/*'` lists nothing, or
only links whose target is in the repository.

### `app-proxy-source`

**Find it.** Assess prints an `[app_proxy] url` that points at Gadget.

**On Gadget.** Gadget answered the storefront's proxied calls.

**On the Kit.** The Kit answers at `/_kit/app-proxy`, checks Shopify's
signature, and calls global actions as the storefront.

**Fix.**

```toml
# Before
[app_proxy]
url = "https://your-app.gadget.app"
# After
[app_proxy]
url = "https://<the App's address>/_kit/app-proxy"
```

Turn on `compat: { appProxy: true }`, and check that every action the theme
calls is a global action granted to `unauthenticated` or
`shopify-storefront-customers`. Keep `write_app_proxy` in the scopes.

**Verify.** A test calls the proxy door with a signed query and checks the
answer, and one with a bad signature gets 401.

### `network-access`

**Find it.** Assess prints each `shopify.app*.toml` with no `[network_access]
allowed_sources` when the App has a theme app extension, an app proxy, or the
`write_themes`, `write_script_tags` or `write_open_pixels` scope. It also prints
a `[network_access]` table that names the Gadget host.

**On Gadget.** The App may have been released before Shopify asked for this. Since
December 8, 2026 Shopify refuses the config deploy of such an app without the
list ([Shopify's rules](https://shopify.dev/docs/apps/build/security/storefront/declare-network-access)).
Shopify exempts a custom app installed only on stores in its own organization;
assess cannot see where an App is installed, so it reports those too.

**On the Kit.** The cutover changes the App's address with a config deploy, so a
missing list would stop it part way. `glow migrate cutover --plan-only` says
`NOT` until the list is there. The port never writes it: an empty list
states that the storefront code uses nothing external, and only
someone who has read that code can say so.

**Fix.** Read the theme app extension's Liquid and its `assets`, the pages the app
proxy returns, any script tag and any web pixel. List every external server they
load from or call, with the Platform's address where the Gadget host was:

```toml
[network_access]
allowed_sources = [
  "https://<the App's address>",
  "https://cdn.example.com",
]
```

A WebSocket needs its own `wss://` entry. Leave out what Shopify serves (the
extension's `assets`), the app proxy's own URL, and servers only the admin calls.
Pages that customers are sent to go in `allowed_navigation_hosts`, which is
optional. A dev config lists the dev App's address.

**Verify.** Run `glow-kit port` again: the box is ticked, unless `PORTING.md` was
edited by hand. Then use each storefront feature on a dev store that has Shopify's
"Network access testing" preview, and check that the browser console shows no
Content Security Policy warning for one of the App's servers.

### `source-dependency`

**Find it.** Assess prints each Gadget package in `package.json`
(`gadget-server`, `@gadgetinc/*`, `@gadget-client/*`, Gadget's fork of a tool).

**On Gadget.** The packages were Gadget's runtime and generated client.

**On the Kit.** `gadget-server` resolves to the Kit's shim; the browser client
is `@glowplatform/kit/compat/client`; the hooks are `@glowplatform/kit/react`.
The port removes the packages it can.

**Fix.** Remove what is left. A forked tool (Gadget's Vite) goes back to its
upstream at the same major version. `@gadget-client/<app>` goes, and every
import of it becomes `createBrowserApi` (see [`port-admin`](#port-admin)). A
package the App used only through Gadget's client (a form library the hooks
re-export) becomes a direct dependency.

**Verify.** `npm ls --all | grep -i gadget` lists nothing but the shim, and
`npm run typecheck` passes.

### `source-import`

**Find it.** Assess prints each import from `gadget-server` the shim does not
export, with file and line.

**On Gadget.** `gadget-server` exported generated per-model context types
(`UpdateWidgetActionContext`), `connections`, and plugins for Vite and React
Router.

**On the Kit.** The shim exports `ActionContext`, `GlobalActionContext`,
`ActionRun`, `ActionOnSuccess` and the helpers. `connections` comes in the
action's context. The plugins do not exist.

**Fix.**

```ts
// Before
import type { UpdateWidgetActionContext } from "gadget-server";
import { connections } from "gadget-server";
// After
import type { ActionContext } from "gadget-server";
export async function run({ connections, record }: ActionContext) { … }
```

A `gadget-server/vite` or `gadget-server/react-router` import goes with
[`port-admin`](#port-admin).

**Verify.** `npm run typecheck` passes with no `gadget-server` error.

### `sentry-connection`

**Find it.** Assess prints Gadget's Sentry connection.

**On Gadget.** Gadget reported the App's errors to Sentry.

**On the Kit.** The Kit reports server faults (never a 4xx) to Sentry when
`@sentry/node` is installed and `SENTRY_DSN` is set, with request data
scrubbed. Without them it reports nothing and imports nothing.

**Fix.** `npm install @sentry/node`, and ask a person to set `SENTRY_DSN`. The
admin's own reporting, if it has any, takes its DSN from the route the admin
reads its settings from, not from a build-time Gadget value.

**Verify.** With a DSN set, `/health` shows `checks.sentry`; without one, it
does not.

### `options-unread`

**Find it.** Assess prints an action whose `options` is not a plain object
literal.

**On Gadget.** Gadget evaluated the options.

**On the Kit.** Assess and the port read them as text, so the timeout,
transaction flag and triggers they reported for this action are a guess.

**Fix.** Read the options by hand. Write a schedule into `app.ts` (see
[`schedules`](#schedules)), and check the timeout against
[`long-transaction`](#long-transaction) and [`long-request`](#long-request).
Making the options a plain literal lets the next run read them.

**Verify.** Run assess again: the finding is gone, or the values it reports
match what you read.

### `schema-unread`

**Find it.** Assess prints a model whose schema is not a plain object literal.

**On Gadget.** Gadget evaluated the schema file.

**On the Kit.** `port-schema` reads a plain literal only.

**Fix.** Inline what the schema imports, so the file is one literal.

**Verify.** `port-schema` writes the model with no warning, and `check-types`
agrees with Gadget's snapshot for it.

### `schedule-unread`

**Find it.** Assess prints a scheduler trigger in a form the Kit's reader does
not know.

**On Gadget.** Gadget's scheduler accepted it.

**On the Kit.** `fromGadgetScheduler` reads the `{ every, at }` and `{ cron }`
forms; the port left this one out of `app.ts`.

**Fix.** Write the cron by hand, in UTC:

```ts
jobs: { schedules: [...SCHEDULES, { action: "weeklyDigest", cron: "0 9 * * 1", timezone: "UTC" }] },
```

**Verify.** The test that compares `app.ts` with the action files (see
[`schedules`](#schedules)) passes.

### `route-unread`

**Find it.** Assess prints a file in `api/routes` the Kit's loader does not
accept.

**On Gadget.** Gadget loaded it.

**On the Kit.** The loader takes `<METHOD>-<path>.ts` (and `+scope.ts`) only.

**Fix.** Rename it to `<METHOD>-<path>.ts`, or move a helper out of
`api/routes`.

**Verify.** The local boot logs the route, and a call to it answers.

### `reserved-route`

**Find it.** Assess prints a route on a path the Kit answers itself (`/health`,
`/livez`, `/_kit/*` and the others).

**On Gadget.** The App's route answered.

**On the Kit.** The Kit's answers first.

**Fix.** A health route goes: move what it checked into
`defineApp({ requiredEnv, healthChecks })` (see [`kit-wiring`](#kit-wiring)).
Anything else moves to another path, and its callers change with it.

**Verify.** The local boot starts with no route conflict, and the Kit's
`/health` reports what the old route checked.

### `second-shopify-app`

**Find it.** Assess prints a second Shopify app (another `shopify.app.toml` in a
folder of its own).

**On Gadget.** It may have been deployed separately, or not at all.

**On the Kit.** Only the root Shopify app moves with the App.

**Fix.** Ask a person where the other one is hosted, and leave it alone until
they say.

**Verify.** The pull request says what happens to it.

### `other-deployable`

**Find it.** Assess prints something else in the repository that is deployed
on its own (a worker, a function, a site).

**On Gadget.** Someone deployed it outside Gadget, and it may call Gadget.

**On the Kit.** It does not move with the App.

**Fix.** Ask a person who deploys it, and repoint whatever it calls on Gadget
to the App's new address, from a setting.

**Verify.** `grep -rn "gadget.app" <its folder>` finds nothing it still calls.

### `shopify-sync`

**Find it.** Assess prints each call to Gadget's sync (`api.shopifySync.*`,
`globalShopifySync`, `abortSync`).

**On Gadget.** Gadget's sync copied Shopify's records into the synced models,
and ran their model actions for each. A scheduled sync often ran every day.

**On the Kit.** The Kit's sync (`defineApp({ sync: { models } })`) copies the models it
names, writes them like a webhook does (no model action runs), keeps its state
in its own tables, and runs its own nightly reconcile and weekly sweep. Until
`sync` is declared, the shim answers 501.

**Fix.** Declare `sync` with only the models the App reads, once their webhook
handlers exist. A sync call in `install` or `reinstall` becomes the Kit's own;
wrap anything that must not fail the install (see
[`on-success-errors`](#on-success-errors)). A scheduled sync action goes: the
Kit's reconcile replaces it. Do not port the `shopifySync` model: skip it in
`port-schema`.

```ts
// Before (install.ts onSuccess)
await api.shopifySync.run({ shop: { _link: record.id }, models: ["shopifyProduct"] });
// After (app.ts): only the models and fields the App reads
sync: { models: { shopifyProduct: { fields: "title handle status vendor" } } },
```

**Verify.** On the harness, a sync of a fake Shop writes the rows; and the
side effects the model actions had on sync are repeated where they must be
(see [`kit-writes-skip-hooks`](#kit-writes-skip-hooks)).

### `current-shop`

**Find it.** Assess prints each read of `connections.shopify.currentShop`. Or:
`grep -rn "currentShop\b" api`.

**On Gadget.** It was the Shop record of the session that made the call.

**On the Kit.** There is no `currentShop`. In an action called from the admin,
`connections.shopify.currentShopId` is the session's Shop, and `current`,
`forShopId` and `forShopDomain` work as on Gadget. A route has no session
unless it asks for one, so a route that read `currentShop` answers 401 or
nothing to every request.

**Fix.** In an action, read the record by id:

```ts
// Before
const shop = connections.shopify.currentShop;
// After
const shop = await api.shopifyShop.findOne(connections.shopify.currentShopId);
```

In a route, verify the session token and find the Shop by its domain:

```ts
handler.options = { preHandler: auth.requireSessionToken };
// in the handler
const shop = await api.shopifyShop.findFirst({ filter: { myshopifyDomain: { equals: request.shopifySession.shop } } });
```

Keep one `shopifyAuth` instance for the App, made once in `kit/auth.ts`; a
second instance in tests makes the preHandler answer 500. A scheduled action
has no session either: it uses `forShopId`.

**Verify.** A test calls the route without a token (401), as Shop A (A's data),
and as Shop B with look-alike data (only B's).

### `customer-authentication`

**Find it.** Assess prints customer sign-in (a customer session, a storefront
login the App handles).

**On Gadget.** Gadget signed customers in.

**On the Kit.** The Kit accepts storefront customers through the app proxy
only.

**Fix.** Ask a person for a plan before the move. If everything customers use
goes through the app proxy, move it there (see
[`app-proxy-source`](#app-proxy-source)).

**Verify.** The pull request names each customer path and how it is reached on
the Kit.

### `unknown-config`

**Find it.** Assess prints a Gadget config file it could not read as a literal.

**On Gadget.** Gadget evaluated it.

**On the Kit.** The port could not move what it says.

**Fix.** Read it by hand and move each setting to where the Kit reads it
(`app.ts`, a setting, the Shopify config).

**Verify.** The pull request lists each setting and where it went.

### `raw-graphql`

**Find it.** Assess prints each raw GraphQL call from the browser (`useQuery`,
`api.connection.currentClient.query` and the like).

**On Gadget.** The browser could send any GraphQL query to Gadget's API.

**On the Kit.** There is no GraphQL endpoint for the browser. Its reads go
through `/_kit/rpc` as model reads and action calls.

**Fix.** Rewrite each query as the `useFindMany` or `api` read it stands for,
with the same filter, sort and selection. A query no model read can express (an
aggregate, a field the models do not hold) becomes a global action.

```ts
// Before
const [{ data }] = useQuery({ query: `{ widgets(first: 50, filter: { active: { equals: true } }) { edges { node { id name } } } }` });
// After
const [{ data }] = useFindMany(api.widget, { first: 50, filter: { active: { equals: true } }, select: { id: true, name: true } });
```

**Verify.** A test of the screen's data, or the admin on a dev App, shows the
same rows.

### `unsized-read`

**Find it.** Assess prints each `findMany`, `useFindMany` and nested list that
does not say how many rows it wants. `glow-kit check-reads` prints the same ones,
and the reads it could not follow.

**On Gadget.** The read returned 50 rows at most, and said nothing about the
rest.

**On the Kit.** The same, with one warning in the App's log for each model when
rows were left out. The move does not cause this mistake, and does not repair it.

**Fix.** Ask what the code does with the rows. When it needs all of them, read
every page. When a stated number is enough, state it. When 50 is always enough,
mark the line with the reason. Do not add `first: 250` only to quiet the check:
that moves the mistake to row 251.

```ts
// Before
const sent = await api.emailLog.findMany({ filter: { shopId: { equals: shopId } } });
// After
let page = await api.emailLog.findMany({ first: 250, filter: { shopId: { equals: shopId } } });
const sent = [...page];
while (page.hasNextPage) sent.push(...(page = await page.nextPage()));
```

**Verify.** `glow-kit check-reads` exits 0, and a test with 51 rows or more
reaches the last one.

### `connection`

**Find it.** Assess prints a Gadget connection other than Shopify (OpenAI,
Sentry, a mail service).

**On Gadget.** Gadget held the credentials and gave the App a client.

**On the Kit.** The Kit connects to Shopify only.

**Fix.** Use the service's own SDK with a key from a setting. A person stores
the key on the Platform; the agent never sees it.

```ts
// Before
const reply = await connections.openai.chat.completions.create({ … });
// After
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
```

Add the setting to `requiredEnv` when the App cannot work without it.

**Verify.** With the setting unset, `/health` names it; a test with the SDK
faked checks the call.

## Works differently

### `live-query`

**Find it.** Assess prints each `live: true`.

**On Gadget.** The query updated over a websocket as rows changed.

**On the Kit.** It polls every 2 s (`liveIntervalMs`) and updates when the
result changes.

**Fix.** Check the screen still works at that rate. Drop `live` where nobody
watches the screen change; raise `liveIntervalMs` for a screen that can wait.

**Verify.** On a dev App, the screen shows a change within a few seconds.

### `long-request`

**Find it.** Assess prints an action the admin awaits whose `timeoutMS` is
longer than the front door allows.

**On Gadget.** The admin could wait minutes for one request.

**On the Kit.** The front door ends a request at about 100 s. The Kit runs a
long action as a job the admin waits on instead.

**Fix.** Call it as a job and wait for its result. Give an action the admin
awaits directly a `timeoutMS` of 60 s or less.

```ts
// Before
const result = await api.rebuildCatalog({ full: true });
// After
const handle = await api.enqueue(api.rebuildCatalog, { full: true }, { retries: 0 });
const result = await handle.result();
```

`retries: 0` matters when the action has side effects: a retry would repeat
them. A job that outlives its caller's wait keeps running, so an action that
charges or writes to Shopify checks first whether it already did. A Shop has a
limit on how many of its browser jobs can wait at once.

**Verify.** A test fails when an action the admin calls directly allows more
than 90 s, and the screen shows progress while the job runs.

### `long-transaction`

**Find it.** Assess prints a model action, or a global action marked
transactional, whose `timeoutMS` is over 8 s. Or: `grep -rn timeoutMS api`, and
model actions whose `run` calls Shopify or another service.

**On Gadget.** The action ran in one transaction as long as `timeoutMS` allowed.

**On the Kit.** The transaction must commit within 8 s, whatever `timeoutMS`
says, or the action fails with `GGT_TRANSACTION_TIMEOUT`. A global action is
not transactional unless it says so, so a global action run as a job may still
use a long `timeoutMS`.

**Fix.** Measure how long it really takes. Move the slow part out of the
transaction: a call to another service, a loop over many rows, a Shopify call.
Put a time limit on each outside call, and let the action save without the
result when the call is slow, then fill it in later from a job:

```ts
// Before (model action)
record.coordinates = await geocode(record.address);
// After
record.coordinates = await withTimeout(geocode(record.address), 4000).catch(() => null);
// onSuccess: if (!record.coordinates) await api.enqueue(api.fillCoordinates, { id: record.id });
```

A long loop becomes a job that does a bounded share each run and carries on
the next, oldest first.

**Verify.** A test with the outside service faked never to answer still saves
in under 8 s.

### `encrypted-string`

**Find it.** Assess prints each `encryptedString` field.

**On Gadget.** Gadget encrypted the value at rest and decrypted it on read.

**On the Kit.** It is stored as plain `text`. The export reads it decrypted.

**Fix.** Ask a person: either the App encrypts the value itself before the
move, or the Client is told it is stored as plain text. Do not decide this
alone.

**Verify.** The pull request records the decision.

## Not supported

### `unsupported-field`

**Find it.** Assess prints the field; `port-schema` stops on it.

**On Gadget.** `computed`, `password` and `vector` fields worked.

**On the Kit.** None of them is stored.

**Fix.** A person decides before the move:

- `computed`: reimplement as code that runs on read or on save.
- `password`: needs Gadget's hashes and a sign-in the Kit does not have.
- `vector`: needs pgvector, which the App's database role cannot create.

**Verify.** `port-schema` runs to the end with the model changed.

### `unknown-field-type`

**Find it.** Assess prints a field type the Kit does not know.

**On Gadget.** It was a Gadget field type.

**On the Kit.** `port-schema` cannot map it.

**Fix.** Tell a person: the Kit needs the field type, or the model changes
before the move.

**Verify.** `port-schema` maps every field.

### `non-shopify-auth`

**Find it.** Assess prints a user model or a sign-in that is not Shopify's.

**On Gadget.** Gadget signed the App's own users in.

**On the Kit.** The Kit signs in Shops and storefront customers only.

**Fix.** Stop and tell a person: the App's own users need an auth module before
the move.

**Verify.** The pull request says the move waits on it.

### `filtered-grant`

**Find it.** Assess prints a grant with a filter the Kit cannot apply.

**On Gadget.** The filter limited which rows the role reached (for example,
only the caller's own rows within the Shop).

**On the Kit.** The Kit does not evaluate Gelly. With a filter it cannot
honour the App does not start, and `glow-kit check-portability` names the role,
the model, the action and the file. That goes for the grants the Kit serves: the
merchant's role (`shopify-app-users`) on models, and every role on global actions.
A storefront role's grant on a model is no finding and gives nobody any access: the
Kit serves the storefront global actions only, so serve what it needs from one
(see [`app-proxy-source`](#app-proxy-source)).

**Fix.** The one filter the Kit knows is the model's Shop and nothing else, with
the Shop column that `db/manifest.ts` gives the model:

```
filter ($session: Session) on Widget [where shopId == $session.shopId]
```

For any other, look at what it was meant to allow:

| The filter means | Do this |
|---|---|
| "This Shop's rows", written another way | Write it in that form. On a model whose scope is `via` there is no such column: grant `true`, and the Kit still keeps every call to the caller's Shop. |
| Fewer rows than the Shop's (one customer's, only active ones) | Remove the grant. Serve those rows from your own route or global action, and check there who may have them. Never answer this with `true`. |
| The file is missing or misnamed | Restore it, or correct the path. Paths start at the App's folder: `root` in `defineApp`, or without it the folder the App is started from. A compiled App whose `root` is its output folder needs its `.gelly` files copied there; `check-portability`, run after the build, looks there too. |
| Anything, on a global action | Check it inside the action first, then grant `true`. |
| Anything, on a model whose scope is `global` | Give the model a Shop scope in the port, or remove the grant. |

A check in your own route or global action:

```ts
// in the route or the global action
if (record.ownerId !== session.userId) throw new Error("not found"); // say nothing about rows the caller may not see
```

**Verify.** A test calls the action as another caller in the same Shop and
expects a refusal.

### `namespaced-action`

**Find it.** Assess prints a global action under a folder
(`api/actions/<ns>/<action>`).

**On Gadget.** It was called as `api.ns.action`.

**On the Kit.** The compat loader takes `api/actions/<action>` only.

**Fix.** Flatten it and rename its callers:

```ts
// Before: api/actions/billing/sync.ts, called as api.billing.sync()
// After:  api/actions/billingSync.ts, called as api.billingSync()
```

Find the callers with the compiler, not grep: a call through a re-export does
not match.

**Verify.** `npm run typecheck` passes, and the local boot loads the action.

### `namespaced-model`

**Find it.** Assess prints a model under a folder (`api/models/<ns>/<model>`).

**On Gadget.** It was `api.ns.model`.

**On the Kit.** `port-schema` reads `api/models/<model>` only.

**Fix.** Flatten it, rename its callers, and run `port-schema` again.

**Verify.** `check-types` reports 0 mismatches, and the type check passes.

### `upsert`

**Find it.** Assess prints each `.upsert(`.

**On Gadget.** `api.model.upsert({ on: [...], ... })` created or updated by a
unique field.

**On the Kit.** The compat api has no `upsert`. (A webhook handler's `upsert`
is a different function: see
[`port-webhook-handlers`](#port-webhook-handlers).)

**Fix.** Find by the unique field, then create or update. Keep it in one
helper:

```ts
// Before
await api.setting.upsert({ on: ["shop", "key"], shop: { _link: shopId }, key, value });
// After
export async function upsertOn(api, model, filter, data) {
  const found = await api[model].maybeFindFirst({ filter, select: { id: true } });
  return found ? api[model].update(found.id, data) : api[model].create(data);
}
await upsertOn(api, "setting", { shopId: { equals: shopId }, key: { equals: key } }, { shop: { _link: shopId }, key, value });
```

Two callers racing can both find nothing: a unique index makes the second
create fail, and the caller retries or reads again. The Kit's message for that
failure is worded differently from Gadget's (`must be unique`): code that
matched Gadget's text must match the Kit's too.

**Verify.** A test calls it twice with the same key and finds one row.

### `atomics`

**Find it.** Assess prints each `_atomics`.

**On Gadget.** `_atomics: { count: { increment: 1 } }` changed a number in the
database without a read.

**On the Kit.** The compat api does not apply it. Treat every `_atomics` as a
count that will stay where it was.

**Fix.** Do the increment in SQL inside the action's transaction:

```ts
// Before
await api.counter.update(id, { _atomics: { hits: { increment: 1 } } });
// After
await db().execute(sql`update counter set hits = hits + 1 where id = ${id}`);
```

Or read and write under a lock. A read, add and write without one loses counts
under load.

**Verify.** A test runs ten increments at once and gets ten.

### `timeout-over-max`

**Find it.** Assess prints a `timeoutMS` over 24 hours less a minute.

**On Gadget.** It was accepted.

**On the Kit.** The Kit refuses it when the App loads.

**Fix.** Split the work into jobs that each finish well within the limit, and
let each run carry on from where the last stopped.

**Verify.** The local boot loads the action, and a test runs one share of the
work.

### `customer-account-extension`

**Find it.** Assess prints a customer-account extension.

**On Gadget.** Its calls to the App were accepted with a customer-account
session token.

**On the Kit.** The Kit does not accept that token yet.

**Fix.** Tell a person: the extension's calls to the App need it first.

**Verify.** The pull request says the extension's calls wait on it.

## No finding catches these

### `kit-writes-skip-hooks`

**Find it.** Every `onSuccess` (and every side effect in a model action's
`run`) on a model that a webhook, the Kit's sync, or `api.internal` writes:
`grep -rln "onSuccess" api/models`.

**On Gadget.** Every write ran the model's action, so its `onSuccess` fired
whoever wrote: a webhook, the sync, or the App.

**On the Kit.** A webhook handler's `upsert`, the Kit's sync and the internal
api write the row directly. **No model action runs**, so its `onSuccess` does
not happen.

**Fix.** For each hook, list who writes the model on the Kit, and repeat the
side effect at each place that must trigger it, guarded so an older delivery
does nothing:

```ts
// Before (api/models/subscription/actions/update.ts)
export const onSuccess = async ({ record, api }) => { if (record.status === "ACTIVE") await api.internal.shop.update(record.shopId, { pendingChargeId: null }); };
// After (kit/webhooks.ts and the sync's handler alike)
const { written } = await upsert("subscription", row);
if (written && row.status === "ACTIVE") await api.internal.shop.update(row.shopId, { pendingChargeId: null });
```

**Verify.** A test writes through each path (webhook, replayed webhook, sync)
and checks the side effect, and that an older version does not trigger it.

### `on-success-errors`

**Find it.** Every `onSuccess` that calls another service or can throw:
`grep -rn "onSuccess" api`, most of all in `shopifyShop/actions/install` and
`reinstall`.

**On Gadget.** An error in `onSuccess` was reported to the caller, and Apps
often treated the whole action as failed.

**On the Kit.** `onSuccess` runs after the transaction commits. An error it
throws is still returned to the caller, but the writes stay saved. In
`install`, a throw fails the install request itself (503 `install_failed`), and
the next request installs again.

**Fix.** Do not throw from `onSuccess` for work that is not essential. Log it,
or enqueue it as a job that retries:

```ts
// Before
export const onSuccess = async ({ api, record }) => { await sendWelcome(record); };
// After
export const onSuccess = async ({ api, record, logger }) => {
  try { await sendWelcome(record); } catch (error) { logger.warn({ error }, "welcome email not sent"); }
};
```

Callers must not retry an action whose `onSuccess` failed as if nothing was
written. An install that reads a record the Kit does not fill on a fresh
database (an App-level `shopifyApp` row, for example) must cope with finding
none: use `maybeFindFirst`, and fill it first.

**Verify.** A test makes the `onSuccess` dependency fail and checks the row is
saved and, for `install`, that the Shop is installed.

### `not-filter`

**Find it.** `grep -rn "NOT:" api web`.

**On Gadget.** Apps wrote `NOT: [a, b]` meaning "neither a nor b".

**On the Kit.** `NOT: [a, b]` means "not (a and b)": it excludes only rows
matching both at once, so with exclusive values it excludes nothing.

**Fix.** To exclude several values of one field, use `notIn`; to exclude rows
matching any of several conditions, write one `NOT` per condition under `AND`:

```ts
// Before
filter: { NOT: [{ status: { equals: "archived" } }, { status: { equals: "deleted" } }] }
// After
filter: { status: { notIn: ["archived", "deleted"] } }
```

**Verify.** A test with rows in each excluded state finds none of them.

### `relation-filter`

**Find it.** Filters through a relationship:
`grep -rnE "[a-z]+: \{ id: \{ equals" api web`. And every `belongsTo` whose
parent is written by a webhook or may be deleted while children remain.

**On Gadget.** A filter through a relationship and a filter on the stored id
found the same rows; there were no foreign keys, so a child could name a parent
that did not exist yet (Shopify's records arrive in any order) or no longer
existed.

**On the Kit.** A filter through the relationship joins the parent, so it finds
nothing while the parent row is missing. `port-schema` gives every `belongsTo`
a foreign key, so a child whose parent is missing cannot be written, and a
parent with children cannot be deleted. Some relation filters Gadget accepted
(a product filtered by its variants) are not defined at all.

**Fix.** Filter by the stored id:

```ts
// Before
filter: { customer: { id: { equals: customerId } } }
// After
filter: { customerId: { equals: customerId } }
```

Where children may outlive or precede their parent, list the relation in
`db/port-schema.json` with the reason, and run `port-schema` again; it omits
the key and keeps the index. Keep the keys to the Shop. A delete that left
children behind on Gadget either deletes them first or keeps them because the
relation has no key; ask a person which. Remember that the export carries the
orphans Gadget left: a key on such a relation refuses them at import.

**Verify.** Tests write a child before its parent, delete a parent with
children, and read through a relation whose parent is gone (it reads null).

### `action-api-scope`

**Find it.** Every action an admin page calls with a record id it was given:
`grep -rn "findOne(params\|update(params\|delete(params" api`.

**On Gadget.** Apps often relied on Gadget to keep an action's `api` within the
caller's Shop.

**On the Kit.** A model read or write the merchant makes through `/_kit/rpc` is
limited to their Shop. Inside an action, `api` is not: it reaches every Shop's
rows.

**Fix.** Check that each id from the browser belongs to the caller's Shop
before any write, mail or outside call, and answer another Shop's id as not
found:

```ts
const shopId = connections.shopify.currentShopId;
const item = await api.item.maybeFindFirst({ filter: { id: { equals: params.id }, shopId: { equals: shopId } } });
if (!item) throw new Error("not found");
```

The same applies to a callback that trusts a query parameter (a billing
callback's charge id): confirm it with Shopify before writing it.

**Verify.** A test lists every action the merchant's role may call that takes
an id, calls each as Shop B with Shop A's record id, and gets a refusal, with
A's row unchanged.

### `mail-install-state`

**Find it.** Every place that sends mail, and every check of whether a Shop is
installed: `grep -rn "sendMail\|sendEmail\|accessToken\|uninstalledAt" api`.

**On Gadget.** Apps checked `shopifyShop.accessToken` or `state` to decide
whether to mail a merchant, and the only thing stopping a copy of the App
mailing real people was an empty mail key.

**On the Kit.** The Shop row has no access token: the Kit keeps tokens in its
own table, so a check of `accessToken` reads nothing and, if it fails closed,
stops all mail. The install state is the row's `state`, and a token's health is
`connections.shopify.tokenStatus(shopId)`: `active`, `reauth_required`,
`shop_unavailable` or `no_token`.

**Fix.** Send all mail through one function that sends only when `GLOW_ENV` is
exactly `production`, and asks the Kit whether the Shop can be mailed:

```ts
// Before
if (shop.accessToken) await send(message);
// After
export async function sendMail(connections, shopId, message) {
  if (process.env.GLOW_ENV !== "production") return { skipped: true };
  if ((await connections.shopify.tokenStatus(shopId)) !== "active") return { skipped: true };
  return transport.send(message);
}
```

Log a skip without the recipient's address. Production must set
`GLOW_ENV=production`, or it sends no mail at all: say so in the pull request.
Mail settings that lived only in Gadget's production environment (sender,
recipient, subject prefix) are a person's to move.

**Verify.** Tests check each path: production and installed sends; not
production skips; uninstalled skips; a Shop needing reauth skips.

### `drop-synced-models-and-scopes`

**Find it.** The Shopify models the App synced, and the scopes it asks for.
For each model: `grep -rln "\b<model>\b" api web extensions accessControl`
outside its own folder, then a second grep for selects that reach it through a
kept model (`variants: {`, `lineItems: {`).

**On Gadget.** Apps often synced more Shopify models than they read, and asked
for scopes to feed them.

**On the Kit.** Every synced model is a table the webhooks and sync must keep
current, and every scope is data the App holds.

**Fix.** List what each synced model and scope feeds, and **ask a person** which
to drop. Do not drop either on your own. For each model they drop: add it to
`port-schema --skip`, remove its grants and webhook subscriptions, and write no
handler. For each scope they drop: remove it from `shopifyAuth` and the
Shopify config. A Shopify app asking for fewer scopes than merchants granted
does not prompt them again; asking for more does. Replacing a synced model with
a direct Shopify read can change what the App sees (an order count without
`read_all_orders` covers only recent orders): say so.

**Verify.** A test asserts the scopes `app.ts` asks for, and the type check
passes with the dropped models gone.

### `shop-role-grants`

**Find it.** `accessControl/permissions.gadget.ts`, the merchant's role
(`shopify-app-users`): every write and action grant it holds.

**On Gadget.** Install, reinstall, uninstall and sync often ran as the
merchant's role, so the role held their grants, and a broad `update` grant on
the Shop model let the admin save its settings.

**On the Kit.** Install, uninstall and sync run as the Kit itself, never as the
role. A grant the role holds is a door any merchant's session can open from the
browser.

**Fix.** List each write the admin makes (find them with the compiler, not
grep), and **propose to a person** taking away every grant nothing calls:
writes to Shopify-synced models, the GDPR model, install, reinstall,
uninstall, sync, and any log a forged row could fool. Where the admin needs to
change two fields of the Shop, replace the whole-model `update` grant with a
global action that accepts only those fields and takes the Shop from the
session:

```ts
// Before: role grant shopifyShop.update (every field, a plan or charge field included)
// After:  api/actions/saveShopPreferences.ts
export const params = { emailEnabled: { type: "boolean" }, locale: { type: "string" } };
export async function run({ params, api, connections }) {
  const extra = Object.keys(params).filter((k) => !["emailEnabled", "locale"].includes(k));
  if (extra.length) throw new Error(`unknown fields: ${extra.join(", ")}`);
  await api.internal.shopifyShop.update(connections.shopify.currentShopId, params);
}
```

The Kit does not strip parameters a global action does not declare, so refuse
them explicitly. Read grants stay, limited to the Shop.

**Verify.** Signed `/_kit/rpc` tests as a merchant expect
`GGT_PERMISSION_DENIED` for each grant taken away, with the row unchanged, and
fail when the old grants are put back.

### `compat-gaps`

**Find it.** `grep -rnE "findById|maybeFindById|shop: true|trigger\.type" api web`,
and nested selects with no `first`.

**On Gadget.** These reads worked, and an action could tell what started it
from `trigger.type`.

**On the Kit.** The compat api has no `findById` or `maybeFindById`, refuses a
select of a whole related Shop (`shop: true`), and refuses a read that could
return more than 25,000 rows counting nested pages (each nested select
defaults to 50). Every run it starts carries the trigger `api`, so an action
that branched on its trigger takes the same branch every time.

**Fix.**

```ts
// Before
const order = await api.order.findById(id, { select: { id: true, shop: true } });
// After
const order = await api.order.findOne(id, { select: { id: true, shopId: true } });
```

Give nested selects an explicit `first`. An action that must know whether a
job or a schedule started it takes a parameter that says so.

**Verify.** The type check passes, and a test reads the largest Shop shape the
App supports without a refusal.

### `ported-tests`

**Find it.** The App's tests: `ls test api/**/*.test.*`.

**On Gadget.** Tests ran with Gadget's test client or mocks of it.

**On the Kit.** Tests run on the Kit's harness (`@glowplatform/kit/testing`),
which boots the real App on a scratch Postgres database named by
`KIT_TEST_DATABASE_URL`.

**Fix.** Most tests run unchanged. Change only what moved:

- a `vi.mock` path that followed a moved import;
- a test of an option the port changed on purpose (a timeout);
- remove Gadget's test client file.

Split `vitest.config.ts` from the build config, with the `gadget-server` alias
(see [`port-package`](#port-package)), no `.env` loaded, and every mail,
Gadget and outside-service key blank. Then add the tests a port needs and
Gadget never had: two Shops with look-alike data for every read and write the
admin makes, each webhook topic, each compliance topic, the mail gate, and the
scopes. A test that lists every admin call site by file and line (from the
compiler) catches a new caller nobody checked. Code that reads `process.env`
directly sees the test process's environment, not the settings given to the
harness's App.

**Verify.** `npm test` passes in CI with no secrets, and the pull request lists
what the tests cannot prove (a real install, a real webhook, the admin inside
Shopify).

### `kit-wiring`

**Find it.** `app.ts`, after the port.

**On Gadget.** Gadget wired auth, health, sessions and the admin itself.

**On the Kit.** `app.ts` declares them, and the port writes only what it can
read from the App.

**Fix.** Check each and write what is missing by hand:

- `shopifyAuth`, made once in `kit/auth.ts` and passed in `modules` and
  `compat.shopifyAuth`;
- `requiredEnv` (the settings the App cannot run without) and
  `healthChecks`; delete the App's own health route;
- `billing`, or `billing: {}` when the App never charges;
- `admin: { dist, appBridge, mountSignal }`;
- `sync.models`, once the webhook handlers exist;
- `webhooks.delivery` for each environment, with its topic;
- `GLOW_ENV`, and nothing that reads `GADGET_*`.

```ts
export default defineApp({
  id: "your-app",
  modules: [auth],
  compat: { manifest, permissions, shopifyAuth: auth },
  requiredEnv: ["SHOPIFY_API_SECRET", "MAIL_API_KEY"],
  admin: { dist: "web/dist", appBridge: true, mountSignal: "explicit" },
  webhooks: { apiVersion: "2026-10", handlers, delivery: { production: { pubsubTopic: "…" }, dev: { pubsubTopic: "…" } } },
  sync: { models: { shopifyProduct: { fields: "title handle status" } } },
  jobs: { schedules: SCHEDULES },
  gdpr,
});
```

**Verify.** The local boot starts, `/health` lists nothing missing that you set,
and `webhooks toml --check` passes for each environment.

### `react-email`

**Find it.** `grep -rn "@react-email/components" api`, and imports from the
root of a shared package that also holds admin components.

**On Gadget.** Server start time was Gadget's concern.

**On the Kit.** The App's server starts cold on the Platform. A barrel import
(`@react-email/components`, or a shared package's root that pulls in React DOM
and a UI kit) loads the whole library at start.

**Fix.** Import each email component from its own package, pinned to the
version the barrel had, and import a shared package from its server entry:

```ts
// Before
import { Html, Button, Text } from "@react-email/components";
// After
import { Html } from "@react-email/html";
import { Button } from "@react-email/button";
import { Text } from "@react-email/text";
```

**Verify.** The App starts in about the time it did before the emails were
added (`glow-kit start` to `/livez`), and the email tests render the same HTML.

### `private-registry`

**Find it.** Dependencies from a private scope in `package.json`, a
`.npmrc` in the repository (`git ls-files .npmrc`: check it is there, do not
open it), and CI steps that set a registry token.

**On Gadget.** Gadget's build read a registry token the App stored with it.

**On the Kit.** The Platform's build runs `npm ci` with no registry token.

**Fix.** Ask a person how each private package reaches the build: published to
a registry the build can read, or vendored as a tarball in the repository (see
[`vendored-tarball`](#vendored-tarball)). Then remove the private registry from
the App's `.npmrc` and from CI. Never print `.npmrc`, and never commit a token.

**Verify.** With no token in the environment, `npm ci` installs from a clean
checkout.

# Changelog

**One package name.** 0.29.0 is the last version published to the private registry under the Kit's old name. Later
versions are published as `@glowplatform/kit` only. Versions already in the private registry stay there, so an old
lockfile still installs.

Versions before 0.8.3 are described in their commit messages; this file starts at 0.8.3.

## 0.29.4 (2026-12-30)

This patch changes migration reports and the porting checklist. It leaves App reads, writes and command exit codes unchanged.
No schema change.

### Added

- **The export report shows how many rows Gadget deleted between exports**. Each finished model splits
  `notSeen` into `gadget_deleted`, `kit_created` and `orphaned` counts in `notSeenByReason`. Until the model finishes, the field
  is `null`. The export keeps the rows and continues. The ids stay in the private file when requested.

- **`glow-kit assess` and `glow-kit port` name a storefront App that has not declared its network access**. Since
  December 8, 2026 Shopify refuses the config deploy of an App with a theme app extension, an app proxy, or the `write_themes`,
  `write_script_tags` or `write_open_pixels` scope and no `[network_access] allowed_sources`, and a cutover is such a deploy. The new finding
  `network-access` names each config that lacks the list, or whose table still names the Gadget host. The port leaves it as a box in
  `PORTING.md` and never writes the list, because an empty one states that nothing external is used. No schema change.

## 0.29.3 (2026-12-30)

A patch release: only `glow-kit compare` changes, and nothing an App reads or writes. No schema change.

### Fixed

- **A leftover of a record deleted in Gadget no longer fails the compare**. The export leaves out a row whose `belongsTo` parent is missing
  and records it in `kit.export_orphan`; the compare did not read that table, so each one was an unexplained difference (exit 4). It is
  now `orphaned`, an explained bucket, when the export's last pass recorded the missing parent, Gadget's row still names it, and
  Gadget's own list of the parent's model does not hold it. A parent Gadget still has, or whose list was not read, leaves the row
  `different`. The report's `buckets` gain an `orphaned` count.

## 0.29.2 (2026-12-30)

A patch release: only `glow-kit export` changes, and nothing an App reads or writes. The one schema change is a column on
the export's own ledger, `kit.export_progress.first_started_at`, which the next export adds by itself.

### Fixed

- **A Shop that reinstalled no longer holds the export at exit 6 for good**. Gadget may have handled a `shop/redact` for a
  Shop that has since installed the App again. The Kit refuses to purge an installed Shop, so that request could never be applied, and the
  export listed it on every run. It is now settled when the Kit never held what it deleted: the Shop reads installed, Gadget
  received the request more than an hour before the App's first export pass began, and the Kit has recorded no uninstall of the Shop.
  Anything not known stays listed. A ledger already past its first pass has no recorded start, so it lists what it did before.

## 0.29.1 (2026-12-28)

A patch release: one fix, no schema change, and nothing for an App to change besides the version.

**This version is published as `@glowplatform/kit` only.** 0.29.0 was the last under the old private name. An App
that still installs the Kit by the old name gets no 0.29.1 there: change the name first.

### Fixed

- **A webhook saved just as an App stops is counted**. When the database connection dropped during a COMMIT and the App
  closed while Postgres was still at it, close asked twice within a millisecond and gave up: the count was logged as missing and had to be
  added by hand. Close now asks again until Postgres knows, within the two seconds it already had. No schema change.

## 0.29.0 (2026-12-28)

A minor release, because a start can now be refused. No schema change.

**This version can stop an App from starting:** one with a grant filter the Kit cannot honour. To know beforehand, take
the new version on a branch, build it, and run `npx glow-kit check-portability .`. One case it cannot see, and one it
sees only after the build; both are about where the filter files are, and are described below.

### Breaking: a grant filter the Kit cannot honour stops the App's start

Until now the Kit only warned about such a filter, and 0.19.0 announced this change. **Know this before your App takes it.**

| Where | What happens now | When |
|---|---|---|
| The App's start | refused before it listens, with every such grant named | a grant the Kit serves has a Gelly filter that is not exactly the model's Shop, or whose file is missing |
| `glow-kit check-portability` | exits 1 with the same names, where it printed a `WARNING` and exited 0 | the same filters |
| `glow-kit assess` | names the same filters as `filtered-grant`, read by the same code | before the port, on the Gadget App |

**Which grants count.** The model grants of the merchant's role, `shopify-app-users`, and the global actions of every role.
The Kit serves a storefront caller global actions only, so a filter on a model grant of `shopify-storefront-customers` or
`unauthenticated` (a customer's own orders, say) gives nobody any access: such an App starts as before.

`shopifySync.run` and `.abort` count although that model is not ported, because the Kit serves them: Gadget's usual
filter there, `on ShopifySync [where shopId == $session.shopId]`, is fine.

**Check first.** Take the new version on a branch, build it, and run `npx glow-kit check-portability .`. An App with no filters, or only
`filter ($session: Session) on <Model> [where <its Shop column> == $session.shopId]`, has nothing to do. If the command prints a
`WARNING` that grant filters are not checked (it found no permissions file, or could not read it or the manifest), start the
App once instead.

**Repair an App.** Each line names the role, the model and action, the filter file and the reason.

- It only means "this Shop's rows": write it in the exact form above. On a model with no Shop column of its own (its
  scope is `via`), grant `true` instead: the Kit still keeps every call to the caller's Shop.
- It allows fewer rows than the Shop's: remove the grant, serve those rows from your own route or global action, and check there
  who may have them. Do not replace it with `true`.
- It is on a global action: check who may run it inside the action, then grant `true`.
- It is on a model every Shop shares (its scope is `global`): give the model a Shop scope, or remove the grant.
- The file cannot be read: restore it or correct its path, which starts at the App's folder.

`filtered-grant` in the package's `docs/porting-playbook.md` has a table of these.

**Where the filter files are looked for.** In `root`, as you give it to `defineApp`; without it, in the folder the App is
started from. Two Apps with correct filters are therefore refused until they are changed: one without `root` that is
started from another folder, and a compiled one (`dist/app.js` with `root: import.meta.dirname`), because `tsc` does not
copy `.gelly` files. Set `root` to the App's folder, or copy the files. `check-portability` finds the second case when it
runs after the build, and exits 1 when it could not look. It cannot see the first.

**An App that is already live keeps running.** Only its next release, the one that brings this version, is refused. On the
Platform its new revision never becomes ready and gets no traffic. That release's database migration has run by then, so
keep `check-portability` in the App's CI, which stops it before anything is migrated. An App that `glow-kit port` made
before 0.29.0 does not have it there: add this to `.github/workflows/kit-ci.yml`, right after `- run: npm run build`
(before the build, a compiled App has no output folder to look in, and always fails):

```yaml
      - name: Portability rules and grant filters
        run: npx glow-kit check-portability .
```

**Also check these.** `glow-kit compare --permissions` stops with exit 2 on the same filters. It looks for them in the
folder of the App that the permissions file belongs to, and when none is there, in the current folder, and says so. A test that starts your App from
another folder than its own no longer finds the filter files, and is refused: give it the App's folder as `root`.

### Other changes

- **The CI file that `glow-kit port` writes runs `check-portability`**, right after the build. Before, such an
  App's tests were green, its release migrated the database, and only then did the start refuse the grant filter.
- **The CI file that `glow-kit port` writes can get its test database from any of three sources**. It had one
  address for Postgres, so the tests could not run when that site refused the download. An App ported before keeps its
  file: copy the "Start Postgres 18" step over its `services:` block if you want the same.

## 0.28.0 (2026-12-27)

A minor release, because a deletion request can now end `halted` where it read as `done`, and a start can be refused.
No schema change in the Kit's own tables.

**Know this before your App takes it.** The entries below explain each line.

| Where | What happens now | When |
|---|---|---|
| `shop/redact` | leaves the row, and what it points at, deletes the rest, and ends `halted` with the counts, not `done` | a cascade child of the Shop's rows names another Shop |
| `customers/redact` | leaves the row and ends `halted` with the counts, not `done` | a row the request names by customer or order id has no Shop |
| The App's start | refused, with both models named | `gdpr.redaction` has a cascade child whose Shop the Kit cannot resolve |

A `halted` request waits for a person, and logs an error. Settle the rows, then replay the delivery, which the inbox
keeps for 7 days. If you watch only `done` and `refused`, watch `halted` too.

**Also check these: they can fail, or do something else, where they used to pass.**

| Where | What happens now | When |
|---|---|---|
| `shop/redact` | ends `halted`, naming the grant | the App's role lacks the two rights on the migration tables: the Platform grants them first |
| `submit` of a `useActionForm` with `findBy` and `pause: true` from the start | sends only changed fields; with none, resolves with an error and saves nothing | always |
| `useActionForm`, `useAction`, `useGlobalAction` | start empty: typed values and the last result are gone | the page passes another api object. Make it once per Shop, not in a render |
| `request.ip` | is the address our own side saw, not the one the sender wrote | always: check a limit or a log that uses it |
| The log lines of one-off commands | go to stderr, not stdout | always |

- **`glow-kit handover-tokens` no longer brings back an erased Shop's old Gadget token**. A `shop/redact`
  deletes the row that made the command skip the Shop, so a run by hand could import the token again. A Shop with a
  `shop/redact` that finished, still runs or halted is now skipped as `redacted`, a new value of `skipped` in the report,
  unless the Kit holds a token for it. Nothing to change in an App.

- **A merchant who reinstalls while their files are being deleted waits a shorter time**. `shop/redact`
  deleted up to 1,000 files a page and held the Shop meanwhile. On a real bucket that took 8.5 seconds, longer than the
  reinstall's 8-second limit, so the reinstall could fail. A page is now at most 250 files, which took 1.9 seconds. Nothing to change in an App.

- **Startup checks the Shop of each cascade child**. If a child belongs to a Shop through another model
  and the Kit cannot resolve that path, a supplied Shop field or a required Shop domain, startup names both models and refuses the map.

- **A Shop's deletion no longer takes a row that names another Shop**. `shop/redact` deleted every cascade child
  of the Shop's rows without reading the child's own Shop. Such a child now stays, and so does what it points at. The
  rest goes, and the request ends `halted` with the counts, not `done`. A child that names no Shop still goes, also when
  it points at a product: that made the purge fail on its foreign key, again and again.
- **`customers/redact` says so when a row it names has no Shop**. It found nothing and read as `done`. The row is
  still kept, but the request now ends `halted` with the counts. Correct the row's Shop and replay the delivery.
  If you watch only `done` and `refused` for this topic, watch `halted` too.
- **A paused form no longer overwrites unread fields with starting values**.
  With `findBy` and `pause: true` from the start, `useActionForm` sends only changed or dirty
  fields allowed by `send`. With no such fields it returns an error and writes nothing.

- **Forms keep a second edit through a failed refresh**. The Kit retries the read before allowing a save.
  A submit kept from New cannot copy an opened record. Switching Shops respects the new form values, and mounted
  controls recover their HTML defaults when switching Shops or records.

- **A database restart as a connection opens no longer takes down the App**.
  The operation using that connection still fails. Other requests can finish.
- **`request.ip` is now the sender's address as our own side saw it, not the one the sender wrote.** It was the leftmost
  entry of `X-Forwarded-For`, which anybody can make up, so a limit per address could be passed. In production it is
  now the entry the Platform's balancer added; behind Cloudflare, on the App's own `glowplatform.app` host, the one
  Cloudflare added; elsewhere the last entry. The request log's `remoteAddress` is the same address. `request.ips`
  still starts with what the sender wrote: don't use it for a limit. A handler must be given the real request, because a
  copy made with `{ ...request }` loses the headers. In dev, a service logs once how many entries a request had.
  Behind Shopify's app proxy all of a store's visitors share Shopify's addresses, so a limit per address does not fit
  there.
- **An App whose CPU is taken away mid-check no longer drops good database connections**. The check of an idle
  connection counted time in which the App was not running, so it could give up with the answer waiting unread, and close
  every idle connection. A connection that really is dead is still found after one second.
- **The same for opening a connection**. Its 5 s limit counted time in which the App was not running, so work
  could fail with `Connection terminated due to connection timeout` while the database was healthy. A server that never
  answers is still given up on after 5 s, and soon after 15 s by the clock however often the App is paused. An adapter's own `connectionTimeoutMillis` keeps working.

- **`check-portability` no longer fails on an App that has been built**. It read the bundle `glow-kit build`
  leaves in `.glow-kit/`, which holds the Kit itself, and reported faults that are not in the App's code.
- **A new App's admin script is minified and compressed**. The template's `scripts/build-web.mjs` did neither, so
  an App that added React sent 964 KB where 186 KB would do (about 50 KB with Brotli). Only an App created from now on
  gets it. If yours still has the template's script, add `minify: true` to its `build` call, and
  `await compressDir("web/dist")` from the Kit's `/compress` as its last line.
- **A one-off command's log lines now go to stderr**: `gdpr stray-files`, `files sweep`, `webhooks replay`,
  `jobs`, `migrate-jobs` and `export`. Their stdout is the command's output alone, so a saved table starts with its
  header. `start` and `worker` still log to stdout. If you read a command's log lines from stdout, read stderr.
- **A database connection lost while webhook counts are written no longer loses them**. The write could not be
  repeated safely, so the counts were dropped, also when the connection had never opened. Each write is now one
  transaction whose outcome is asked of Postgres by its id: written again only if it was rolled back, so nothing is
  counted twice. No schema change and no new database right.
- **A webhook saved while its connection drops is counted**. When the answer to its own COMMIT was lost, the
  webhook was saved but never counted, with nothing in the log. The App now asks Postgres, and counts it once if it
  was saved. An App that stops while the database does not answer now logs, within 2 seconds, each count it could not
  write, by day and Shop. Before, the process ended first and logged nothing.
- **A search costs less on a large table**. The Kit split every searchable text of every row into words, once per
  word searched. It now splits a text only if it holds the word at all. The rows found and their order are the same.
- **The request log no longer shows the value of `token` in an address.** A link in an email often carries its key there.
  An encoded spelling of a hidden key (`%74oken`) is hidden in messages and errors too, and so is the value of a key that
  can't be decoded.
  It showed the first 64 characters, from which an address inside the key could be read. Messages that quote an address
  hide it too.
- **The export no longer lists an erased customer's row as skipped**. `kit.export_orphan` kept its note about a row
  that an earlier pass skipped for a missing parent, after a later pass kept the same row out as a redacted
  customer's. The next pass now clears it. The row stays out, as before.
- **`shop/redact` now purges the two tables a move off Gadget leaves behind**. `kit.file_migration` (file names
  and source paths) and `kit.token_handover` (the Shop's domain) kept the Shop's rows while the request reported done.
  **Platform action:** `KIT_GRANTS` needs `select, delete` on `kit.file_migration` and `delete` on
  `kit.token_handover`. Without `delete`, a `shop/redact` of a Shop with rows there ends `halted`, naming the grant,
  with everything else purged. Without `select` on `kit.file_migration`, every `shop/redact` of an App
  that moved files off Gadget does; an App that never did is not affected. The Platform must grant
  both, at an App's next release, before the App takes this version.
- **`useFindMany` can keep its rows on screen while new arguments load**: `keepPreviousData: true`. The old rows
  come back with `stale` and `fetching` true until the new answer. Off by default, so nothing changes unless you set it.
- **Read hooks that ask for the same thing at the same moment send one request**. Two components with the same
  read, mounted or refetched together, used to send two. Each still gets its own copy of the rows.
- **A read hook never shows one Shop's rows under another Shop's api object**. When a page swapped the api object
  and kept the same arguments, the hooks went on showing the first Shop's rows until the new answer, or for as long as
  `pause` was true. They now start empty. An embedded App reloads when the Shop changes, so it never met this.
- **A form or an action hook never carries one Shop's values over to another Shop's api object**. When a page
  swapped the api object and kept `findBy`, `useActionForm` went on showing the first Shop's values as ready, and
  `submit` would send them to the second, also when `findBy` went empty in the same render. A swap now empties every
  form, typed values too, also one that never had a `findBy`: a draft typed in one Shop is lost, never saved in the
  other. With a `findBy` it is not ready until the second Shop's record is loaded, and a `submit` kept from
  before the swap saves nothing. `useAction` and `useGlobalAction` start empty for another api object. Make the api
  object once for each Shop, not in a render: a new one each time now shows no result at all.
- **A form that leaves a record and comes back reads it again**. After a save, going to another record and back
  before that one answered made the form ready with the value from before the save, and saving again undid it. What
  was typed since the return is kept.
- **A form that moves to another record or Shop also empties the inputs on the page**. Text typed in a registered
  input that the new record or the defaults give no value for stayed in the input, and the next `submit` sent it.

## 0.27.0 (2026-12-25)

A minor release, because calls that used to answer can now be refused. No schema change. One option is removed, from a
type only: `enforceOnGlobalActions`, which was never read.

**0.26.0 was never published.** This version holds everything in it. If you come from 0.25.0, read the 0.26.0 section
below too, first of all its table of commands that can now fail.

**Check your App first: these can now fail, or do something else, where they used to pass.** The entries below explain
them.

| Where | What happens now | When |
|---|---|---|
| A global action that calls `preventCrossShopDataAccess` | 403 `GGT_PERMISSION_DENIED` | the record is another Shop's, is `null`, or was read without its Shop |
| Code that passes `enforceOnGlobalActions` | the typecheck fails | always: remove the option |
| A read with `after`, `before` or `last` on a nested list | 400 | always |
| `submit` of a `useActionForm` with `findBy` | resolves with an error and saves nothing | the record is still loading, or failed to load |
| `submit` of a `useActionForm` that stays paused while `findBy` changes | resolves with an error and saves nothing | always, after the change: load the record, or give the form a React `key` per record |
| A request with a body | 503 with `Retry-After`, part-way through the body | the body budget fills while it arrives |
| `glow-kit export --take-source-row` | exit 1 | Gadget's file for that row could not be copied |
| `gdpr.onCustomerRedact` | is called again | an operator replays a `customers/redact` that was done: the hook must bear a second run |
| A job that needs 5 to 8 s after SIGTERM | is left claimed, and runs again | always; it used to finish |

- **`preventCrossShopDataAccess` now checks the record in a global action**. It returned without checking
  anything there, so an action that read a record by the caller's id went on with another Shop's. For a Shop caller it
  now refuses, with `GGT_PERMISSION_DENIED`, a record of another Shop and a record that carries no Shop. **Check your
  global actions that call it:** the record needs `shopId` (or `shop`, or your `shopBelongsToField`) in its `select`,
  a missing record (`null`) is refused too, and a `shopifyShop` record needs `{ shopBelongsToField: "id" }`. The option
  `enforceOnGlobalActions`, which was never read, is gone from the type. Model actions and the backend caller are
  unchanged.
- **A nested list now refuses `after`, `before` and `last`**. They were dropped without an error: a loop over
  `after` read the same first page for ever, and `last` answered the first rows. Such a read is now a 400 that names the
  list. `first` works as before. To page further, read the child model with `findMany`, filtered by the parent.
- **Requests that send headers and no body no longer make other requests answer 503**. The body budget reserved
  each declared `Content-Length` before any byte arrived, so a few idle connections filled it. Bytes are now counted as
  they arrive.
- **A read signs private file URLs after its transaction has committed**. `findMany`, `findOne` and `findFirst`
  held a pooled connection idle in transaction while IAM signed, and slow signing could fail the whole read at the 8 s
  bound instead of answering `url: null`. A custom `compat.fileUrl` is now called after the commit too, so that bound
  no longer covers it. Concurrent reads of one file now make one `signBlob` call. A read inside an action's transaction
  is unchanged.
- **`previousPage()` and `nextPage()` on a record list now return the neighbouring page**. With no `first` or
  `last`, `previousPage()` returned the first rows instead of the page before. After `previousPage()`, `nextPage()`
  returned the last rows instead of the next page.
- **A `shop/redact` purge that keeps failing now raises its error within a day**. The retry delay had no cap, so
  the 25th retry, the one that logs `job failed for good` and reports the error, came about 6 days later. Delays are now
  at most an hour. A purge job already queued keeps its old delays.
- **A job still running at SIGTERM no longer makes the process exit 1**. `jobs.stop()` waited 8 s, as long as
  the shutdown deadline that is armed before it, so the deadline fired first: the closers after it, the last Sentry
  flush and the pool's end were skipped. It now waits 5 s, logs the actions it leaves running, and the process closes
  the rest and exits 0. A job needing 5 to 8 s of a shutdown used to finish; it is now left claimed and runs again.
- **A narrow `syncSince` reconcile no longer hides older misses**. It marked each model as fetched up to now,
  so later reconciles never looked at the time it had skipped. The mark now moves only when `since` reaches back to the
  last full fetch less an hour. A queued run with a narrow `since` also no longer counts as covering a wider request:
  a wider `since` widens it, and a request with none (the nightly pass, a resume) is followed by a reconciliation.
- **Replaying a redaction runs it again**. A `refused` or `halted` request stayed that way after its delivery was
  replayed, and so did a `done` `customers/redact`: the replay answered ok and nothing was deleted. A replay now runs a
  `refused` request once the reason is gone, a `halted` `shop/redact` from its first step, and a `done`
  `customers/redact` (its `gdpr.onCustomerRedact` hook included). A `done` `shop/redact` is still left alone.
- **`customers/redact` no longer reads every Shop's child rows**. Cascade rows were matched by casting the foreign
  key to text, so Postgres could not use its index and the cost grew with the App's total rows. The column is now
  compared as its own type. The same cast is gone from the check `shop/redact` makes on each page of files.
- **A file removed in Gadget is now removed by the export too**. An empty file field was skipped, which had two
  effects. A file that had failed to copy and was then removed kept every later export incomplete. A file already
  copied stayed on the App's row, and nothing said so. The first now leaves `kit.file_migration`; the second has its
  pointer set to null, counted in the new `files.cleared`, unless the App has replaced the file, which is a
  `kit_changed` conflict. Stored bytes are not deleted.
- **Taking Gadget's row now takes its files too**. `--take-source-row` wrote the columns, reported no conflict and
  left the App's own file on the row for good. The file is now copied, or set to null where Gadget has none, also when
  the file is all that differs. The App's own file stays in storage, unreferenced.
- **The export warns when a Shop installed in Gadget had its data purged here**. Its rows were, and are, kept out;
  now the operator is told. The report has a count, `redactedInstalledShops`; the Shops are named only on a terminal.
  The exit code does not change. It costs one Gadget request per 250 Shops, only when there is a finished shop/redact.
- **`useActionForm` no longer saves one record's values onto another**. When `findBy` changed on a mounted form,
  the form kept the old record's values until the new one loaded, or for good if that load failed, and `submit` sent
  them under the new id. The form now goes back to `defaultValues` on the change, and `submit` with a `findBy` record
  that is not loaded yet runs nothing: it resolves with an error, also on `errors.root`. After a change of `findBy` that
  holds with `pause: true` too.
- **A live read updates when only its page info changes**. With `live: true`, a row added past the page changes
  `hasNextPage` and no record, so the read never told the App. It now does, so a component can render once more.
- **A new App's README names the installed package for `generateKeyEntry`**. It named a package that does not
  exist. The README now has a command that sets a local key without printing it.

## 0.26.0 (2026-12-23)

**Never published:** Apps get these changes in 0.27.0.

A minor release, because commands that used to exit 0 can now fail. No schema change, no option is removed, and an App
gets the same rows from every read.

**Check your scripts first: these commands can now fail where they used to exit 0.** Each did less than it was asked,
or missed something, and said nothing. The entries below explain them.

| Command | Exits | When |
|---|---|---|
| `glow-kit export`, run again after it stopped | 4 | a row it refused before the stop is still open |
| `glow-kit export` | 6 | a customer's redaction request came after the Shop's old `shop/redact` finished |
| `glow-kit export --models <names>` | 2 | a name is not in the manifest, or the list is empty |
| `glow-kit compare` | 4 | a row is missing on the Platform, or a wrong value is read through a relation, and a later change no longer excuses it |
| `glow-kit compare --cases <file>` | 1 | an admin case names a model the manifest does not have |
| `glow-kit compare --models <names>` | 2 | the list is empty, or names only `session` |
| `glow-kit handover-tokens --shop <domain>` | 1 | neither Gadget nor the Kit knows the Shop |

- **`glow-kit check-reads` finds reads that state no size**. A `findMany` or `useFindMany` with no `first`, and a
  nested list with no size, return 50 rows and say nothing about the rest, on Gadget and on the Kit. The new command
  fails on each one with its file and line, lists what it could not follow as not checked, and accepts a line marked
  `check-reads-ok: <reason>`. `glow-kit assess` reports the same reads as `unsized-read`, so an App whose report had
  nothing for an agent can now have some. No read behaves differently.
- **A running App warns when a read with no size leaves rows out**. One log line for each model and process, with
  the model and, for a nested list, its parent and field; never the filter or a row. It adds no query. Rows returned
  do not change.
- **A new App's Node range is the Kit's own**. The new-App template wrote `>=24 <27` while the Kit it installs
  supports `>=24 <25`, so a developer on Node 25 or 26 was told both. The template now reads the range from the Kit's
  `package.json`. An App created before this keeps its range: set `engines.node` to `>=24 <25` there by hand.
- **An export that stopped and was run again reports every row it refused**. The second run counted only the
  pages it read itself, so it could say 0 conflicts and exit 0 while a row refused before the stop was still open in
  `kit.export_conflict`. `conflicts`, `kitDeleted`, `kitChanged` and `filesUnscoped` now come from the ledger, for the
  whole pass, and the exit code follows them, also when an older Kit started the pass. No table changes. A
  file with no Shop that Gadget has since cleared is dropped from `kit.file_migration`, so it is not counted for ever.
- **`glow-kit export --pass-since <time>`** (`passSince` from code) resumes an unfinished export only when it began at
  or after that time; an older one is given up and every model is read again. Without it nothing changes. It is
  for a cutover's final export, made once Gadget is quiet: resuming an export from before then left rows that had
  changed since with their old value, and called the run complete.
- **`glow-kit compare` no longer passes on three kinds of missing data**. A run that exited 0 can
  now exit 4 or 1; each one is a difference to look at, not a new fault in the data.
  - A row missing on the Platform is `gadget_changed` only when Gadget made it after the import. Until now a later
    update in Gadget was enough, so a row the export left out passed as soon as somebody edited it.
  - A row missing on the Platform is `redacted` only when Gadget made it before the Shop's shop/redact. The rows of a
    Shop that came back after it are now `different`.
  - An admin case whose model the manifest does not have now fails (`NO_SUCH_MODEL`, exit 1). It was skipped.
  - A wrong value read through a belongsTo or a hasOne is no longer explained by a later change to the row that reads
    it, only by the related record's own row.
- **`glow-kit compare --models ""` stops with exit 2**. An empty value, as from an unset shell variable, compared
  no model and exited 0, which reads as a pass. So did `--models session`, since sessions are never compared. A value
  that leaves no model to compare is now refused before anything is read from Gadget.
- **A bulk webhook replay works on the Platform**. `glow-kit webhooks replay --app ...` stopped with `wrong app`
  for every App whose `defineApp` id differs from its Platform id, because it wanted the database named for the first.
  It now checks the database against the Platform id the command runs as. `--app` is still the `defineApp` id. In code,
  `replayWebhooks` takes an optional `platformId`; without it nothing changes.
- **`glow-kit export --models` refuses a model name the manifest does not have**, and an empty list. It dropped
  the name in silence, so that model's rows were not copied and the run could still end complete with exit 0. It now
  exits 2, names every unknown model and asks Gadget nothing. **If a script of yours passes a name that is not a
  model, it stops working:** correct the name.
- **`drizzle-kit migrate` runs with the config `port-schema` writes**. The config named no database, so the
  porting playbook's local migration step failed. It now reads `DATABASE_URL`. An App already ported keeps its own
  `drizzle.config.ts` until `port-schema` runs again.
- **`port-schema` warns when it drops a `unique`**. Only text, number and belongsTo fields get the unique
  index; on any other type the rule was lost in silence. `report.json` now has a `unique-not-ported` warning for each.
- **`handover-tokens` no longer succeeds for a Shop it could not find**. A `--shop` that neither Gadget nor the
  Kit knows is reported `not_found`, and the run exits 1. A Shop that installed on the Kit after the move is reported
  `not_on_source` and still exits 0. Both replace the report's `not_requested`.
- **A customer's redaction request from after a Shop reinstalled is no longer hidden by the Shop's old shop/redact**. The export treated any finished `shop/redact` as covering every request Gadget handled for that Shop, whatever
  the dates, so a later one was not listed and the run did not exit 6. It now covers what Gadget received before it
  finished. A later `customers/redact` stays covered for a Shop the Kit has not seen back since. An export that
  used to end clean can now list a request and exit 6: apply it as the README's cutover runbook says.

## 0.25.0 (2026-12-22)

A minor release, because it changes what an App reads: an `Ascending` sort on a field that can be null now puts the
rows with no value last, as Gadget does, so a first page or a `findFirst` can return different rows. It also adds
options to `intelExport` and to the export. The only schema change is one column on the export's own ledger, which the
next export adds by itself.

- **A webhook for a Shop that has never opened the App no longer ends as a dead letter when the first sync will read
  the record**. Creating one product alerted three times for a Shop with no `shopifyShop` row. After the same
  15-minute hold, such a delivery now ends `ignored`, with one `info` line and no alert. It covers the update and
  delete topics of every model in `sync.models`, and the create topic of the resources the Kit knows, such as
  `products/create` and `inventory_items/create`. Deliveries still end `dead` for a filtered listing (`query`), for an
  App with both `reconcileCron` and `sweepCron` off, for a topic outside sync and for the compliance topics. Existing
  dead letters are not touched.
- **The OAuth fallback's `@shopify/shopify-api` is 15.1.5** (was 15.1.1), the patch release for Shopify's security
  advisories of 2026-12-17. The pin stays exact. Two 15.1.5 changes can reach an App on the OAuth fallback: its
  `auth.callback` now throws `InvalidOAuthError` when the callback URL repeats a query parameter, and it validates the
  HMAC against the same query values it reads `shop` and `code` from. The Kit uses nothing else from the library
  (no webhook, app proxy or REST helper), so the rest of the 15.1.5 hardening does not apply to it. The App template's
  lock base is regenerated.
- **An export after a migration no longer refuses rows the App never changed**. The ledger
  digest covered every column the model imported, so once a migration added a column every row exported before it
  read as changed in the Kit, and where Gadget held a value in the new column it was refused as `kit_changed`. The
  ledger now records the columns each digest covered (`kit.export_row.digest_columns`, added on the next export) and
  compares over them, where the added columns are still empty on both sides (a migration that fills one, by default
  or backfill, leaves those rows `kit_changed`, to be decided). A `kit_changed` row can now be decided for the Source: `--take-source-row <model>:<record id>`
  (`takeSourceRows` in code) writes Gadget's row on that pass, and the report counts `kitChanged` and lists
  `takenFromSource`. **Rows exported by Kit 0.24 or earlier carry no column list**: after a migration they still read
  as `kit_changed` and are decided that way.
- **`intelExport` can send `feedback` and `analytics`**. glow-shared's hand-written `/intel-export` sent both,
  and Glow Intel reads them, but the Kit's built-in route sent neither, so an App that moved to it would have stopped.
  The new `feedback` and `analytics` options take glow-shared's `collectStandardFeedback` and
  `collectStandardAnalytics` as they are. `feedback` is bounded as glow-shared bounded it (50 messages, 30 days, 500
  characters each), and a callback that fails leaves only its key out. An App that declares neither is unchanged.
- **The admin page and large `/_kit/rpc` answers are sent compressed**. Only the admin's built assets were
  compressed (at build time). Now the page's two bodies, with App Bridge and without, are compressed once at
  start, so serving them costs no CPU per request. An `/_kit/rpc` answer of at least 1 KiB is compressed per request
  (brotli at quality 4, or gzip) for a client that accepts it. Browsers and Node's `fetch` decode both on their own,
  so no App or caller changes. Smaller answers, and clients that accept no encoding, get the bytes as before.
- **An `Ascending` sort puts nulls last, as Gadget does**. The compat reads ordered `asc nulls first`; a read
  against a Gadget development environment (stockglow, `contactMessage.topic`, three rows of four with no value)
  answered them last. With 0.23.0's `Descending` (nulls first) the Kit now orders as Postgres does by default, in
  lists and relationship pages alike. **Every App's sort can change when it picks up this release**: an `Ascending`
  read on a field that can be null, whose nulls are not filtered out, now answers the rows with a value first, so its
  first page and `findFirst` can return different rows than before (the same rows Gadget returns).
- **`glow-kit assess` names fields declared unique across Shops**. A table-wide unique rule on a model that
  belongs to a Shop stops a second Shop from storing the same value. The assessment lists each one with its place in
  the schema and asks whether it is meant. It is advice: the verdict and the exit code do not change. The porting
  playbook has an entry for it.
- **`glow-kit introspect-types --include-inputs` accepts a session model that can be filtered but not sorted**.
  Gadget gives some Apps a `SessionFilter` and no `SessionSort`, and the command stopped on the missing one. Any other
  missing input still fails.
- **Tests only:** the compare's tests cover a record that goes missing from one Shop's session, and the mount
  marker's tests no longer depend on a fixed wait, which failed on a busy machine.

## 0.24.0 (2026-12-20)

A minor release: `glow-kit export` changes what it does with no limit flag. An App that passes `--max-rows` and
`--max-requests` sees no change.

- **`glow-kit export` has no fixed size limit.** Without `--max-rows` or `--max-requests` it refused a Source above
  150,000 rows or 1,000 requests. It now sizes to the Source: each ceiling is the count's own figure plus a tenth, so a
  run still stops when it reads far more than was counted. A flag is still a limit: the export refuses to start when
  the estimate is above it. `--count-only` without a flag never refuses.

## 0.23.1 (2026-12-20)

A patch: only `glow-kit compare` changes, and nothing an App reads or writes. There is no schema change.

- **`glow-kit compare` explains a row that differs only in a related record's drift.** A read that selects a related
  record's fields (a roaster with its store connection's last health check) showed that record's drift again on the
  row that reads it, as `different`, though the record's own row was already explained. Such a row now takes the
  related record's reason (`gadget_changed`, `kit_changed`…) when every field that differs belongs to a record
  reached through a `belongsTo` or a `hasOne`, and that record's own row shows the same difference, with the same
  values on both sides, and was explained. A path through a list (`hasMany`), a parent with several children through
  the `hasOne`, or a related model the compare did not read stays `different`.

## 0.23.0 (2026-12-20)

A minor version, because it changes what an App reads: a `Descending` sort on a field that can be null now puts the
rows with no value first, as Gadget does. `glow-kit compare` also explains a one-row model's drift, which a one-Shop
App needs to pass a Move's rehearsal. There is no schema change.

- **`glow-kit compare` explains a one-row model's drift**. A model's differences are explained only once a
  sample of its rows that compared the same carries the export's digests. A model with no such row had no sample, so
  every difference stayed `different`: a one-Shop App's `shopifyShop`, whose row Gadget keeps updating, failed every
  rehearsal. For such a model the digests stay untrusted, but a row the export wrote for the App that Gadget updated
  after the model's import finished is `gadget_changed`, and one the Platform updated after it is `kit_changed`.
  Digests that were checked and did not match still explain nothing.

- **A `Descending` sort puts nulls first, as Gadget does**. The compat reads ordered `desc nulls last`; on
  swam, Gadget answered the row with no value first for the same sorted read. Lists and relationship pages change
  where the sorted field can be null and the nulls are not filtered out. `Ascending` still puts nulls first: it is
  not measured against Gadget.

## 0.22.0 (2026-12-20)

A minor version, because it adds `GadgetInternalSource.listFields()` and `CompareOptions.listFields`, and because the
Kit now needs Node 24 (`engines.node` is `>=24 <25`): an App on another major gets npm's `EBADENGINE` warning. The
compare fix is what a Move with a model such as `appSettings` needs to pass its rehearsal. There is no schema change.

- **`glow-kit compare` asks Gadget for a model's list by Gadget's own name**. Compare built each list query
  with the Kit's plural rule, so `appSettings` was asked for as `appSettingses`. Gadget gives a name that is already
  plural one more `s` (`appSettingss`), answered `Cannot query field`, and the model's list and every case that
  needed it failed (10 cases on swam, exit 1). Compare now reads the list fields from Gadget's schema, one request
  before the first list (`GadgetInternalSource.listFields()`, the lookup the export's file reads already used), and
  the estimate counts it (`1 schema`). When the schema cannot be read it says so and uses the Kit's own plurals, as
  before. `--timing` still uses the Kit's plurals.

- **The nightly subscriptions pass says why it did not finish**. When the Shop's subscription list
  failed, `ensureShopSubscriptions` returned the reason in `error` and planned nothing, but the warning
  `sync: ensureShopSubscriptions did not finish` logged only the unfinished actions, so it read `results: []` with
  no cause. It now carries `error`, `listed` and `calls` too (`unfinishedSubscriptionsLog`).

- **`glow-kit port` replaces Yarn locks at the root and in extensions**.
  This needs npm and registry access. The port reports each swap and applies no edits
  if generation fails. Dry runs stay offline.

- **`glow-kit port` adds its playbook section to an `agents.md` in any case**. JourneyGlow's agent notes are
  `agents.md`. Port looked only for `AGENTS.md`, so on a case-insensitive disk (macOS) it planned a new file, found
  one there it never wrote, and printed `kept AGENTS.md` without the section; on a case-sensitive disk it would have
  written a second file differing only in case. Port now finds the root file named AGENTS.md in any case (AGENTS.md
  first when there is more than one), adds the section to it under its own name, and a re-run adds none.
- **Node 24 only: `engines.node` is `>=24 <25`**. Every App that consumes the Kit now runs
  Node 24, so the range that admitted Node 22 to 26 tightens to the one supported major, and CI drops its Node 22
  compatibility row. The example App (`examples/shared-ports`) and the template's lock base follow.
  An App on Node 22 or 26 now gets npm's `EBADENGINE` warning on install (an error under `engine-strict`).

## 0.21.0 (2026-12-19)

A minor version, because it adds options (`glow-kit port --dev-name`, `introspect-types --models`) and testing
helpers (`app.deliverWebhook`). The mount marker's script moves to the end of `<head>`, which a whole-document admin
needs to hydrate. There is no schema change.

- **The mount marker's script goes last in `<head>`, so a whole-document admin hydrates**.
  An admin that hydrates the whole document (React Router 7 framework mode) and renders a synchronous
  `<script src>` in its root's `<head>`, such as polaris.js, failed to hydrate with React error 418: React 19 took the
  Kit's inline marker script, injected first in `<head>`, for the App's script. That page error failed the
  release's mount check, and React's client re-render cleared the Kit's meta tags. The meta tags stay first in
  `<head>`; the script now goes just before `</head>`, after the App's own scripts. It still runs before the body
  is parsed. An App that worked around the missing tag by reading it itself (migration-test) can drop that.

- **`glow-kit port --dev-name <name>`**. Sets `name` in `shopify.app.dev.toml` and leaves no
  "Name the dev Shopify app" checkbox. Without it the name is still copied from production and the box stays.
  A Move's Dev App often shares the Source's development Shopify app, whose name the Platform knows, so the
  Platform can now pass it. The flag needs `--dev-client-id`, takes one line of 1 to 100 characters (no control
  character or U+2028/U+2029 separator) with no space at either end, and is kept in the port's record like the other ids.

- **The port says what app.ts needs once the topics are given, and the testing kit delivers webhooks**. A `glow-kit port` run with `--pubsub-topic`/`--dev-pubsub-topic` that keeps an
  edited `app.ts` now prints the exact `delivery` block to add, and lists it in `PORTING.md`, so the App's
  `webhooks toml --check` no longer fails on the port's own output with nothing saying why.
  `@glowplatform/kit/testing`: `startTestApp` supplies a random `KIT_SERVICE_SECRET` unless one is passed
  (`app.serviceSecret`), so an App that declares a Pub/Sub delivery starts under test, and the new
  `app.deliverWebhook({ topic, shop, body })` delivers a signed webhook through the door the App mounts.
  The playbook's `port-shopify-config` covers both.

- **`introspect-types --models <a,b,...>`**. The type snapshot can name its
  models instead of reading a models directory, since it needs only their names. The Platform
  uses it to take a Move's snapshot before the port with none of the App's code. A name that is
  not a model API identifier is refused before anything is asked; `--models` with a directory or
  `--fill-from` is refused.

- **The CI `glow-kit port` writes passes on the port's own pull request**.
  `kit-ci.yml` checks each Shopify config with the new `webhooks toml --check --if-delivered`, which passes
  with a notice while `app.ts` gives that environment no delivery (its Pub/Sub topic comes with `provision`,
  after the merge) and fails on drift once it does. A first push with no `package-lock.json` fails before
  `npm ci` with how to make one. The workflow now runs `npm test --if-present` with Postgres at
  `KIT_TEST_DATABASE_URL`, and the port prefixes an App's `test` script with `NODE_OPTIONS=--import=tsx`.
  Already-ported Apps keep the CI they have.

- **`markMounted()` marks the served release after a whole-document hydration**. React Router 7 framework mode hydrates `document`, and React 19 then
  removes the Kit's `glow-release` and `glow-mount-signal` meta tags from `<head>`, so
  `markMounted()` with no argument marked `"unknown"` and the release's mount check would fail.
  The injected watcher now records both on `window.__glowMount` at parse time and
  `markMounted()` falls back to it. An App that reads the meta tag itself to pass
  `markMounted(release)` can drop that workaround.

## 0.20.0 (2026-12-18)

A minor version, because public `/health` returns less to an unauthenticated caller: `env` is `{ ok }` only. There is
no schema change.

- **The public `/health` no longer names missing env**. Its `env` is `{ ok }` only;
  `env.missingRequired` stays in the full body that authenticated service credentials get, and the App now logs the
  names once at start (`warn`: `/health: required env is missing`, with `missingRequired`). The Platform's readers
  (the release gate, the release watch, the webhooks example's deploy) read `env.ok` first, so this comes out only in
  a minor version, after they have landed. A probe of your own that read the names from the public body must read
  `env.ok`, or the App's logs, instead.

## 0.19.1 (2026-12-18)

A patch version: one additive field, nothing removed or changed, and no schema change.

- **`/health` `env.ok`**: `true` when no required env is missing, `false` otherwise, in the
  public and the full body. It says what `env.missingRequired` says without naming anything, so the Platform's
  release watch can keep its "required env missing" verdict once the names leave the public body. Additive: no
  field is removed or changed.

## 0.19.0 (2026-12-18)

A minor version, because public `/health` now returns less to an unauthenticated caller. There is no schema change.
**If anything reads Shopify auth counts, the key id, the Kit version, the adapter, database diagnostics or the
timestamp from an unauthenticated `/health`, read the first entry below before you upgrade:** those callers must now
send the internal tick bearer to get the full body. New in this release: `glow-kit assess`, `glow-kit port`, the
Source readers, the porting playbook, and `glow-kit compare cases`.

- **Public `/health` omits Shopify auth counts and key id, Kit version, adapter,
  database diagnostics and timestamp**. Existing public Platform fields
  (`app`, `release`, `db.ok`, checks, and temporarily missing env names) remain compatible;
  Authenticating their consumers before removing more detail is tracked separately.
  A bearer verified by the existing internal tick authentication returns the full body
  (local `KIT_SERVICE_SECRET`, or GCP's configured tick signer and audience).

- **Unsupported grant filters are named at startup and by `check-portability`**.
  Exact Shop predicates are recognized against each model's actual manifest scope column;
  other predicates, extra conditions, missing/unreadable files and filtered global actions warn
  with their role, model/action, file and remedy. This compatibility release keeps existing grants;
  it does not evaluate Gelly. **The next breaking release will refuse unsupported grant filters.**
  The existing refusal for filtered reads on global models remains. No schema change.

- **A signed webhook whose body names another Shop's id is refused**. Shopify signs only the body, so a captured
  delivery can be re-sent with another Shop's domain in the header. The doors already compared the domain in five topics.
  Now a Shop id in the body must also match the `shopifyShop` row for the header's domain. This covers
  `app_subscriptions/update`, `app_subscriptions/approaching_capped_amount`, `app_purchases_one_time/update`,
  `app/scopes_update`, `delivery_promise_settings/update`, `fulfillment_events/*`, `metafield_definitions/create` and
  `update`, and `product_feeds/*`. A mismatch is answered `200 dropped` and counted as `shop mismatch`.
  **Still not checkable: every other topic**, products, orders, customers, inventory and refunds included, because their
  bodies have no field for the Shop. No schema change.

- **New: `glow-kit assess <path>` says how a Gadget App will move, before anyone starts**. It reads
  the repository with no network, no Gadget account and none of its code run (schemas, action options, permissions and
  settings are read as plain literals, as `port-schema` reads them), never opens an env file, and writes two files:
  `inventory.json`, the App in a Source-neutral shape (`glow-kit.inventory/v1`: models and fields, relations, actions,
  schedules, routes, roles and grants, scopes, API version, webhook topics, the app proxy, extensions and their kinds,
  the admin's framework, and every environment variable the code reads), which a later `glow-kit port` reads; and
  `report.md`, which sorts what it found into moved by script, needs an agent (with file and line), works differently
  on the Kit (a live query polls, a long admin request becomes a job, a transaction commits within 8 s) and not
  supported by the Kit, lists the traps and the steps a person will be asked for, and ends with a verdict and a size.
  Only a finding the Kit has no answer for makes the verdict `unsupported` and the exit 4; an App whose findings only
  work differently exits 0, as the three Glow Apps that moved do. New subpath `…/assess` (`assessRepository`). See the README, "Assess an
  App before a move". No schema change.
- **New: `glow-kit port <path>` makes the mechanical half of a move from Gadget, and lists the rest**.
  It writes `app.ts` (the App id, Shopify auth with the scopes, the compat block, every schedule through
  `fromGadgetScheduler`, the webhook handlers as stubs naming what Gadget wrote, and the GDPR map), runs `port-schema`
  when given the types snapshot, rewrites `@gadgetinc/react` to the Kit's hooks, `useGadget()` to a session module,
  `module.exports.<name>` to ESM and Gadget's per-model context types to `ActionContext`, rewrites `package.json` and
  `tsconfig.json`, points both Shopify configs at the Platform with the subscriptions `webhooks toml` writes, removes
  Gadget's workflows and agent notes, writes the App's CI, and puts every finding that needs an agent, and every edit it
  did not make, in `PORTING.md` with file and line. No network, none of the App's code run, nothing written outside the
  App; client ids, topics and the App id come from flags or the inventory. A second run changes nothing; `--dry-run`
  writes nothing. See the README, "Port an App". No schema change.
- **New: a Source is four readers, and Gadget is one**. The Kit's moving commands now reach the
  App's old home through four interfaces, exported from the new subpath `…/source`: an inventory reader (the repository
  into `glow-kit.inventory/v1`), the export's `ExportSource` (rows and files), a `TokenReader` (each installed Shop's
  Shopify token set) and `QuietAndForward` (a plan for stopping the old schedules and sending the old address on: for
  Gadget, the scheduler triggers to remove and a generated `api/routes/GET-[...].js` that answers 302, never a call to
  Gadget; nothing reads it yet). Gadget implements all four and is the only Source registered; `--source gadget` names
  it on `assess`, `port`, `port-schema`, `export`, `handover-tokens` and `compare`, and is the default, so every existing
  command line behaves, prints and exits as before. The export, handover and compare engines no longer import Gadget's
  code, and `test/unit/source-boundary.test.ts` fails the build if one does. `port-schema` takes the inventory as its
  input: `--inventory <inventory.json>` in place of `<models-dir>` writes the same files byte for byte, `port` reads its
  models from the inventory, and the inventory's `models[]` gains an optional `definition` (the whole model, as
  `port-schema` reads it; still `v1`). For library callers: `runHandover` takes `tokens` (a `TokenReader`) or, as
  before, `source`; `runTokenHandover` is the engine. An `ExportSource` of your own now says through `servesUrl` which
  download URLs count as requests to it, and through `estimateCost` what a run costs; without them no download counts
  and the report's estimate is 0. See the README, "Sources: the four readers", with a worked reading of the Shopify app
  template on Postgres and Prisma (nothing built for it). No schema change.
- **New: the porting playbook, `docs/porting-playbook.md`, shipped in the package**. One
  section per finding code `assess` raises and per checkbox kind `port` writes (the anchor is the code), each saying
  how to find the case, what Gadget did, what the Kit does, the fix with a before and after, and how to verify it;
  plus the order of work, when a port is done, what an agent must not do in a port, and the differences no finding
  catches. `PORTING.md` links to it on the public mirror, where a Client can open it. `glow-kit port` now adds a
  section to the App's `AGENTS.md` (creating the file when there is none, once only) that points an agent at
  `PORTING.md` and the playbook and names what it must not do. The public export ships this one document and holds it
  to the shipped-code leak rules; any other doc is still internal. `assess`'s `source-env` fix now names `GLOW_ENV`,
  the variable the Kit reads (it said `GLOW_ENVIRONMENT`). No schema change.
- **A ported App needs no `gadget-server` shim package and no `NODE_OPTIONS`**. The Kit now answers
  `import … from "gadget-server"` and `"gadget-server/shopify"` itself: at run time (a resolve hook it registers before it
  loads App source), in `glow-kit build`'s bundle (the same rule in esbuild) and under `tsc` (the `paths` that
  `tsconfig.compat.json` already had). An App that still installs its own `gadget-server` package keeps getting it, so a
  shim can be removed in a commit of its own. The CLI now loads the App's own `tsx` before any command that runs App
  source when nothing loaded it already, so `glow-kit migrate-jobs app.ts` in a release job, `build`, `webhooks toml` and
  a start from source no longer need `NODE_OPTIONS=--import=tsx`; a bundle start is unchanged and still never runs under
  tsx. New `gadgetServerAlias()` from `@glowplatform/kit/compat/gadget-server/vite`, one line in an App's Vitest config,
  for tests that import an action file directly. `ActionOptions` is also exported as an `undefined` value, for
  JavaScript action files that import it as one (Gadget's JavaScript template does), and `AmbientContext` and
  `AppConnections` are new loose types. Nothing to change to upgrade. No schema change. See the README, "Ported App
  source setup", for removing a shim.
- **`glow-kit compare cases <admin dir>` writes compare's cases file from the admin's source**. A
  static scan with `@babel/parser` (a new runtime dependency: the Kit had no parser that reads TSX) of every read hook
  and `api.<model>.find*` call, written as cases with their literal options; actions, Shopify calls and hand-offs of
  `api` as `skipped`; and every call it could not read, with file, line and reason, as `couldNotRead`. Running it again
  keeps the file's hand-written block as it is. Nothing of the App is run. See the README, "Generate the cases file".
  No schema change, and an App needs no change to upgrade.

## 0.18.0 (2026-12-16)

A minor version, because an action's `onSuccess` may now do work it skipped before. There is no schema change. **If an
`onSuccess` in your App calls `record.changed()` or `record.changes()`, read the entry below before you upgrade.**

- **Behaviour change: an action's `onSuccess` can read what `run()` changed.** `record.changed()` and `record.changes()`
  answered "nothing" after `save(record)`, because saving reset what they compare with. On Gadget they compare with the
  record as it was loaded, before and after a save, and now they do here too. An `onSuccess` that asks, such as
  `if (!record.changed("tags")) return`, starts doing its work: check that yours is ready to. After a save they also list
  `updatedAt` (and `id` and `createdAt` after a create), as on Gadget. Code that used `changed()` to ask whether anything
  is still unsaved passes the new `ChangeTracking.SinceLastPersisted` (from `@glowplatform/kit/compat/client`), which
  `changed`, `changes`, `flushChanges` and `revertChanges` all take. A second `save` still writes only what changed since
  the first. No schema change.

## 0.17.0 (2026-12-16)

A minor version, because `KIT_TICK_SERVICE_ACCOUNT_NEXT` is new and optional. Nothing is breaking, there is no schema
change, and an App needs no change to upgrade. The last two entries fix an uninstall that could stall when the App's
database connections were all in use.

- **The app proxy answers Shopify's forwarded address.** Shopify adds a slash to the configured URL, so in 0.16.0 a theme's
  call to `/apps/<subpath>` arrived at `/_kit/app-proxy/` and got a 404. `compat: { appProxy: true }` now serves both.
  Nothing to change in `shopify.app.toml`. No schema change.
- **A tick job can move to another service account with no refused tick**. New optional
  `KIT_TICK_SERVICE_ACCOUNT_NEXT` on `gcp`: a second account that `POST /_kit/jobs/tick` accepts beside
  `KIT_TICK_SERVICE_ACCOUNT`. The Pub/Sub webhook door never reads it. Unset, nothing changes. See the README, "The tick",
  for the order to do it in. No schema change.
- **Concurrent Shop lifecycle reads keep their transaction connection**. Locked token metadata reads use the existing transaction, so uninstall and related lifecycle work do not wait for another pooled connection while holding the Shop lock.
- **An uninstall no longer needs a second database connection to delete the Shop's token**. It asked for one while
  it already held a connection and the Shop's lock. With the pool full, or a pool of one, it could not get it: the
  uninstall failed and its webhook was retried, so the Shop could stay installed with its token still stored. The token is
  now deleted in the uninstall's own transaction, so the Shop's state, its cancelled jobs and the token change together or
  not at all. A token from a newer install is still kept. `auth.deleteShop` called on its own is unchanged.

## 0.16.0 (2026-12-16)

A minor version, because the app proxy is new: nothing is breaking and there is no schema change. **Read the last entry
before you upgrade: the first upkeep run deletes dead webhooks older than 30 days.**

- `port-schema` accepts `unique: { caseSensitive: true }` (no `scopeByField`) and writes a plain unique index. It used to
  stop with "unique.scopeByField is empty".
- **Storefront pages can run an App's global actions through its Shopify app proxy: `compat: { appProxy: true }`.** New
  `POST /_kit/app-proxy`, where `[app_proxy] url` in `shopify.app.toml` points. It checks Shopify's signature before it
  reads the body, takes the same request theme code posts to Gadget's `/api/graphql`, and runs one global action that
  `permissions` grants the `unauthenticated` or `shopify-storefront-customers` role. The action reads the signed-in
  customer from `connections.shopify.currentAppProxy`. Off by default. No schema change. See the README, "Storefront
  calls through the app proxy". Request logs now redact `logged_in_customer_id`.
- **A 404, and the 400 for a URL that cannot be read, no longer quote the query string back to the caller.** An App with no
  admin answered Fastify's default 404, which holds the whole URL; every App did for a path like `/%ZZ`. That URL can carry
  a signature or a token. The status, `error` and `code` are the same; the 404's `message` keeps the method and path.
- **Dead webhooks are deleted after 30 days instead of 90** (`RETAIN_DEAD_MS`). A dead delivery keeps its whole payload,
  which can hold customer data, and 30 days is still time to find a cause and replay it. **The first upkeep run after an
  App moves to this version deletes its dead webhooks older than 30 days: replay any you still need before you upgrade.**
  Dead compliance webhooks are still kept until someone replays them. No table changes; only the inbox's comment does.

## 0.15.0 (2026-12-15)

A minor version, because one change is breaking: an action that has timed out gets an error from calls that used to go
through. There is no schema change. Read the first entry before you move an App to it.

- **Behaviour change: an action that has timed out can no longer change the store**. At `timeoutMS` the Kit tells the
  caller the action failed, but the action's code ran on and could still write prices. These calls now throw an error
  with `code: "GGT_ACTION_TIMEOUT"` when made after the timeout: `graphql()` on any `connections.shopify` client (reads
  too, and clients taken earlier), `connections.shopify.accessToken()`, `api.enqueue()`, a global action, and starting a
  Shopify sync. Actions it called through `api` follow it. The App's own records can still be read and written. A request
  already sent is left to finish, but the Kit no longer retries it. **An email, or any `fetch` outside the Kit, is not
  stopped: pass it `context.signal`.** An App needs a change only if it counted on such work after a timeout. See the
  README, "After a timeout". New optional `beforeSend` on `auth.service.graphql()`. No schema change.
- **A closed store is recorded, and comes back by itself**. A frozen or closed store answers the Admin API with
  `402`, which the Kit did not store, so the nightly sync, the App's jobs and its mail check went on treating the Shop as
  reachable every day. The second `402` or `423`, at least an hour after the first with no answer in between, now stores
  the Shop as `shop_unavailable`. The nightly sync asks such a Shop once a day and puts it back as soon as it answers.
  The Shop's token is kept, and a late `app/uninstalled` still asks Shopify before it uninstalls. Only in an App with the
  nightly sync. No schema change. New `auth.service.retryClosedShop(shop)`, and `reopened` in the nightly pass's result.
- **An App can run its own erasure on `customers/redact`: `gdpr.onCustomerRedact`.** The Kit answers that topic itself
  and deletes or anonymises the rows in `gdpr.redaction`, so an App had no place to erase anything else: a metafield, a
  customer id inside a list, totals built from the customer's orders, a copy in another service. The hook runs before the
  Kit's deletes, so it can still read those rows. If it throws, or outlives the delivery's time limit, the Kit deletes
  nothing on that attempt and the inbox retries, so it must be safe to repeat. An App without the hook behaves as before.
  No schema change. See the README, "Compliance webhooks".
- **`port-schema` reads a model with a `hasOne` field**. Gadget names that field's target `child`, and `children`
  only on a `hasMany`. The command looked for `children` on both, so it stopped on every model with a `hasOne`.


## 0.14.6 (2026-12-13)

A patch version: nothing is breaking and there is no schema change. Both changes are about webhooks that wait.

- **A jobs tick no longer ends while one Shop's webhooks still wait**. When the jobs of one Shop finished while the
  tick was asking for more, the tick could read that as "nothing left" and stop, and the rest waited for the next
  minute's tick. It now stops only when nothing was running before it asked.
- **`/health` no longer counts a webhook held for an unopened store as delay**. A store that installed the App and never
  opened it has no `shopifyShop` row, so its webhooks are held for a while and then dropped on purpose. They are now
  left out of the inbox's `lagSeconds` and reported as `held`, for at most 30 minutes each; `received` still counts them all.
  A held webhook logs one `info` line on its first attempt, in place of two warnings on every attempt.

## 0.14.5 (2026-12-13)

A patch version: nothing in the package's code changes from 0.14.4.

- **The public package's repository link names its new home**, `glow-platform/glowplatform-kit`.

## 0.14.4 (2026-12-12)

A patch version: nothing is breaking and there is no schema change. A database connection that the network dropped
while it was unused, for a second or more, no longer fails the next request, tick or job.

- **A pooled connection that died while idle no longer fails a request, a tick or a job**. The
  network resets idle connections now and then, and the next caller got the dead one: `read ECONNRESET`. A connection
  unused for a second or more now answers `select 1` before it is handed out; one that does not is destroyed and the next
  is tried, up to a new one. The caller's statement has not been sent yet, so nothing runs twice, writes and transactions
  included, and no statement is ever retried. It costs one round trip, only after that second. A connection lost while a
  statement or an open transaction is using it still fails as before. Each dead connection is logged at `warn`, with the
  existing line `idle database connection lost`.
- **`glow-kit seed` writes its log lines to stderr**. Stdout now holds only the result, one line of JSON. Before, a
  log line still buffered at exit could follow the result, and whoever read the last line got the wrong one. A script
  that looks for the seed's log lines must read stderr.

## 0.14.3 (2026-12-12)

A patch version: nothing is breaking and there is no schema change. One pooled Postgres connection that the network
reset no longer turns `/health` into a 503 and an error alert. The Kit's own tests and tools now run on Node 24.23.0;
the Node versions an App may use are unchanged.

- **`/health` retries once on a reset connection**. When the network resets a pooled
  Postgres connection (`ECONNRESET`, as through the VPC connector `glow-conn`), opening `/health`'s session fails on
  its first query, and every check failed with it: several ERROR lines, a 503 and the App's error alert, for one
  connection the pool replaces. That failed open destroys the client, and `/health` now opens a new one once, logging
  the retry at `warn`. A check whose own query is reset after the session opened gets the same: one new connection
  per run, the check runs once more on it, and the checks after it use it too. A reset on a retry too is ERROR and 503
  as before; any other failure is not retried.

## 0.14.2 (2026-12-11)

A patch version: nothing is breaking and there is no schema change. An App that runs under tsx can start from its
bundle again on a 512 Mi service.

- **A bundle starts without tsx**. An App that runs from source with
  `NODE_OPTIONS=--import=tsx` kept tsx's loader when `glow-kit start` or `worker` picked its bundle, and the loader
  transformed the whole bundle on import: StockGlow's 9.9 MB `server.mjs` needed about 720 MB of heap and its
  release candidate ran out of memory on a 512 Mi service. When tsx is loaded, the bundle now runs in a fresh Node
  without it, every other option (the heap size above all) kept, in place of the process where Node has
  `process.execve` and as a child otherwise. Measured on StockGlow `f4cef9b` at `--max-old-space-size=256`: out of
  memory before, listening at 146 MB RSS after. Starts without tsx, and starts from source, are unchanged.

## 0.14.1 (2026-12-11)

A patch version: nothing is breaking and there is no schema change. A `shop/update` for a Shop that never opened the
App stops raising the dead-letter alert.

- **`shop/update` for a Shop with no row ends `ignored`, not `dead`**. A Shop that has the App
  installed in Shopify but never opened it has no `shopifyShop` row, and Shopify sends it `shop/update` about every
  15 minutes. Each one was held for `NO_SHOP_HOLD_MS` and then dead-lettered, which raised the "webhook dead
  letters" alert every time. After the hold it now ends `ignored` with one `info` line and no alert; the install
  reads the same shop fields when it creates the row. Every other topic, every other error, and uninstalled Shops
  behave as before. No schema change.
- **`check-portability` knows the Kit's public name**. The `kit-testing-import` and
  `kit-adapter-import` rules matched only `glow-kit/` paths, so an App that imports the Kit as `@glowplatform/kit`
  could import `@glowplatform/kit/testing` outside its tests, or a Host adapter, without a violation. Both names are
  checked now. An App on the public package that did either gets a new violation.

## 0.14.0 (2026-12-08)

A minor version: `connections.shopify.tokenStatus` is new API. Nothing is breaking. The nightly sync stops queuing
Shops it cannot call, and one Shop's browser jobs no longer hold up another's.

- **The nightly sync skips Shops it cannot call**. An installed Shop with no stored
  token set, or with a terminal one (`reauth_required`, `shop_unavailable`), is no longer queued for the nightly
  pass or a backfill, where every run failed. The pass counts them on its one summary line by reason
  (`unreachable`, `unreachableBy`), naming no Shop. `shops` in the result is still every installed Shop. An App that
  does not use the Kit's auth module has no token table, and nothing is skipped.
- **`connections.shopify.tokenStatus(shopId)`**: a Shop's stored token status, read only. It answers
  `"active"`, a terminal status (`"reauth_required"`, `"shop_unavailable"`), or `"no_token"` when nothing is stored.
  It never decrypts, refreshes or calls Shopify, so an App's mail guard can ask it for every Shop it fans out to,
  and not mail a Shop the App cannot reach. It throws for an id with no `shopifyShop`, and a Shop's own call reaches
  only its own Shop, as `forShopId` does. `ShopTokenStatus` is exported with it.
- **One Shop's background actions no longer delay every Shop's**. The browser's `enqueue` and
  `jobResult` now take the Shop's own share of the database pool, as every other `/_kit/rpc` op does, so a Shop
  whose share is in use waits (or gets the usual 429) without holding up another Shop. A waiting `jobResult` takes a
  connection only while it reads the job, not between reads. A Shop may have at most `SHOP_QUEUED_JOBS_MAX` (20)
  browser jobs waiting to run; one more `enqueue` is a 429 `GGT_TOO_MANY_REQUESTS` with `retry-after`, and nothing is
  written. Jobs the App enqueues from its own code are not counted.

## 0.13.0 (2026-12-07)

A minor version: `createAppTemplate`'s `kitPackage` option is new API. Nothing is breaking. Two hardening fixes
change what a browser sees on a bad cursor and on an unmapped database error, and the release workflow gains a
scan for the public mirror.

- **The App template can name the public package**. `createAppTemplate({ kitPackage })` takes
  this package's own name (the default, unchanged) or `@glowplatform/kit`. With the public name, the App depends on
  and imports `@glowplatform/kit`, its CI installs from npmjs with no registry sign-in, and a `kitTarball` must be
  npmjs's own tarball of this version. Any other name is refused.
- **Each release is scanned for the public mirror**. The publish workflow's new `mirror-scan`
  job exports and scans every version it publishes and gives the owner the push command in the run's summary. It
  pushes nothing: publishing each version publicly stays the owner's yes (`scripts/public-export/README.md`, "Each
  release").
- **An offset cursor must be a safe integer**. A `findMany` page cursor of the
  `arrayconnection:<n>` kind (a sort or a search) whose number is past `Number.MAX_SAFE_INTEGER` is now the same
  400 "Invalid cursor" as any other bad cursor, instead of a 500. A page's offset and limit are sent to Postgres as
  bound parameters. Cursors the Kit hands out are unchanged.
- **The browser no longer sees Postgres's own error text**. A database error the Kit does not map
  (it maps unique, foreign-key and not-null violations, and a lost connection) now reaches the browser as
  `GGT_UNKNOWN: The database could not complete this request.` with status 500: from a read or action on
  `/_kit/rpc`, from an action that lets its `api` call's database error escape, and from a background job the
  browser enqueued (`jobResult`). The full error is still logged and reported as before. The App's own server code
  (`api` in an action) still sees the full text.
- **minimatch 11.0.10**, in the lockfile and the App template's pin. The Kit was not affected by
  GHSA-3924-r96c-gp9w: it reaches minimatch only through `@fastify/static` and `glob`, once at start, with options
  it sets itself.

## 0.12.0 (2026-12-05)

A minor version: `INTEL_API_KEY`, `intelKey(env)` and `INTEL_KEY_ENV_OLD` are new API. Nothing is breaking:
an App with only `GLOW_INTEL_API_KEY` set behaves as on 0.11.0, apart from one deprecation warning at start.

- **intel-export reads `INTEL_API_KEY`**. `GLOW_` is the Platform's prefix,
  and an App's own secret may not use it, so the key moves to `INTEL_API_KEY`. When that is unset or blank the
  Kit still reads `GLOW_INTEL_API_KEY`, as before, and logs a deprecation warning at start. A set
  `INTEL_API_KEY` wins, and the 32-character minimum applies to whichever name is used. `intelKey(env)` and
  `INTEL_KEY_ENV_OLD` are new exports, and `INTEL_KEY_ENV` now names `INTEL_API_KEY`. Nothing changes for an
  App with only the old name set. A later minor removes the fallback.
- **shop/redact logs one line per file page**: `gdpr: shop/redact file page`, with `filePage`
  holding the page number, the files listed, kept and deleted, and whole milliseconds for each stage (`connectMs`,
  `lockWaitMs`, `listMs`, `checkMs`, `deleteMs`, `saveMs`, `commitMs`) and the two hold times: `lockHeldMs` (the
  Shop row's `for share`, granted to commit, which is the longest a reinstall waits behind the page) and
  `connectionHeldMs` (BEGIN to commit, one of the pool's connections). Counts and durations only: no key, no prefix.
  It is how a real bucket's page is measured. Nothing else changes.
- **The App template ships its own CI**. `createAppTemplate` now emits
  `.github/workflows/ci.yml` for both kinds: it runs on push to `main` and `dev` and on pull requests, then
  `npm install`, `npm run typecheck` and `npm run build`. Without it the release driver fails an App's first
  release as "No CI". In the private build the workflow signs in to Google with Workload Identity Federation
  (repository variables `GLOW_WIF_PROVIDER` and `GLOW_KIT_READER_SA`, no stored token) to install the Kit
  from `npm-all`, the virtual repository beside the one the Kit is published to: the
  Platform's release build allows the Kit only from there, and the App's reader account reads only there.
- **The App template can ship its `package-lock.json`**. `createAppTemplate` takes an
  optional `kitTarball: { resolved, integrity }`, this Kit version's tarball as the caller's own lockfile pins
  it. Given it, the template emits `package-lock.json` with the Kit there and every other package from the
  Kit's own lockfile (its runtime dependencies plus the template's `typescript`, `@types/node` and `esbuild`,
  all from registry.npmjs.org), and its CI installs with `npm ci`. A created App's first release then passes
  the release's source check without a hand-committed lockfile. The Kit can't pin its own tarball, since the
  template ships inside it, so the caller supplies that one entry. Without `kitTarball` the template is as
  before: no lockfile, and CI runs `npm install`. `npm run template-lock` regenerates the lock base
  (`src/template/lock-base.ts`) after a dependency change, and a test fails until it does.

## 0.11.0 (2026-12-04)

A minor version: `defineApp({ seed })`, `glow-kit seed` and `createAppTemplate({ kind: "plain" })` are
new API. Nothing is breaking: an App that sets none of them, and runs without `GLOW_DEV_ENVIRONMENT`,
behaves as on 0.10.0.

- **`createAppTemplate({ kind: "plain" })`**: the template for an App without Shopify.
  A bare `defineApp` with no Shopify modules, webhooks, toml, env or App Bridge, an example route, and a README
  on what the Kit does and does not give such an App. Without `kind` the output is the Shopify template's, byte for byte. A
  bare `defineApp` was confirmed to boot on the `gcp` adapter with only the Platform's env and
  `DATABASE_URL`: it needed no Kit change.
- **`defineApp({ seed })` and `glow-kit seed`**: a Dev Environment's sample data.
  The Platform runs the hook after migrations on create and on `glow env reset`, in one transaction, only
  where `GLOW_DEV_ENVIRONMENT` is set. See the README, "Seeding a Dev Environment".
- **A Dev Environment takes webhooks over HTTPS**. With `GLOW_DEV_ENVIRONMENT` set, only
  the HTTPS door is mounted (verified with the environment's own secret, as before), the Pub/Sub topic check
  is skipped, and shop-level subscriptions go to `SHOPIFY_APP_URL`. Nothing changes where it is unset.
- The public export's README is rewritten for developers, and its LICENSE names Victoria Garland Creative
  Inc. as the holder.
- Release tooling only: a pushed `v*.*.*` tag publishes the Kit to Artifact Registry, with the owner's tag
  ruleset as the approval. This version is the first one that route can publish.

## 0.10.0 (2026-12-02)

A minor version, not a patch: it has a breaking change (below), and before 1.0 a breaking change
takes a minor bump, as 0.9.0 did. No export or option changes shape.

- **A bundled App passes the Platform's mount check**. `glow-kit build` bundles with
  esbuild `keepNames`, which made the inline mount watcher call `__name`, a helper the page does not
  have. The watcher threw, and the Platform's mount check failed with `page errors: __name is not
  defined`, so a release started from the bundle (Kit ≥ 0.8.4) never got traffic. The serialised
  watcher now carries its own no-op `__name`. An App started from source is unchanged.
- **`/health` `failedJobs` no longer makes the database log an error** for an App with no jobs schema. It counted failed jobs first and learnt the table was missing from the
  refusal, so every uncached `/health` logged `relation "pgboss.job" does not exist` on the server and
  an error line in the App: about 2,000 a day from platform-api. It now asks `to_regclass` first and
  returns the same `ok: null`, `jobs schema not migrated`, with no failing query. A role without
  USAGE on the schema still gets `jobs schema not readable`.
- **`/health` reports `shopDomainIndex`** for an App with `compat` and a `shopifyShop` model that has
  `myshopifyDomain` (item 2). It is `ok` when the Shop table has a unique,
  non-partial index on `lower(<domain column>)`, and 503 `missing` when it does not.
- **compat, closer to Gadget**: a timed-out statement is cancelled with a
  protocol CancelRequest for its own backend, never by pid alone; `api.internal` writes
  and a bare `Runner.query` outside a transaction are bounded like a read; a bounded
  read sends its bounds with `BEGIN`, three round trips instead of four; only the Kit's own
  bound is reported as "too long"; and a lost database connection is
  `GGT_SERVICE_UNAVAILABLE` (503), not pg's raw message, for errors the database layer raised. Docs: bulk actions commit
  per input outside a transaction, and triggers are not enforced.
- **export** refuses before writing anything when two Shops share a domain once lower-cased, and
  that check runs under the source's request gate, retries included.
- **redaction**: an own `toString` key gets Gadget's error, and `quotedValuesOf` is memoised.
- Tests only: webhook and GDPR contention tests wait for what they assert, and each test process gets its own compat work folder, so seam files run in parallel.

**Breaking in 0.10.0 (compat Apps only):** `/health` can turn from 200 to 503. An App with `compat`
and a `shopifyShop` model whose Shop table has no unique, non-partial index on `lower(<domain
column>)` now fails `/health` with `shopDomainIndex: missing`, and with it a Platform
release's mount check, so the release gets no traffic. **Before upgrading**, check that no two rows
share a domain once lower-cased, then add the index; `port-schema` emits it as
`<table>_myshopify_domain_lower_key` (any name counts).

## 0.9.0 (2026-12-01)

A minor version, not a patch: it has a breaking change (below), and before 1.0 a breaking change
takes a minor bump, as 0.8.0 did for `GLOW_INTEL_API_KEY`.

- On the gcp adapter, `glow-kit start` and `worker` wait for outbound connectivity before the port
  opens. A new Cloud Run instance on Direct VPC egress drops its first outbound connections for
  seconds; the Kit now tries short TCP connects to `KIT_EGRESS_CHECK` (default `shopify.com:443`)
  until one answers, so Cloud Run's startup probe holds traffic and a merchant's first request is
  not the one that pays. Bounded by `KIT_EGRESS_WAIT_MS` (default 60 s, at most 90 s), after which
  the App starts anyway with a warning; the wait is logged either way. Other adapters and
  `glow run` are unchanged.
- `glow-kit webhooks toml --check --platform-id <id>` exits 1 when the committed
  `shopify.app.toml`'s `pubsub://` subscriptions, or the declared `delivery.<env>.pubsubTopic`,
  are not `<id>-shopify-<suffix>`, naming each topic: a file copied from another App now fails the
  drift check instead of the deploy. Without the flag `--check` is unchanged. Four new exports from
  `@glowplatform/kit/webhooks` do the same checks in code: `isPlatformAppId(id)`,
  `isPlatformAppTopic(topic, id)` (`<id>-shopify-<suffix>`, the whole name), `configPubsubTopics(source)`
  (the `pubsub://` topics a `shopify.app.toml` names) and `foreignConfigTopics(source, platformId)`
  (those that are not the App's own).
- The public export ships the owner's audited package (`@glowplatform/kit`, a short public
  README, the Platform's two project ids as `DEFAULT_PUBSUB_PROJECTS`), and a mirror command builds,
  scans (gitleaks required) and commits each version once to the public mirror, pushing main and
  its tag atomically only with `--push`. Nothing is published by this release itself.
- Pub/Sub door: a push whose message has no string `data`, or whose `attributes` is not a map, is
  acked and quarantined as `envelope bad` instead of a `400` that ran up to 100 redeliveries into
  the dead-letter topic. A push that is not an envelope at all is still a `400`. Tests cover the
  quarantine trim and a failed flush, `waitForNoLockWaiters` throws at its deadline, and a test
  pins the table privileges the Kit's SQL needs.

**Breaking in 0.9.0:**

- `QuarantineReason` has a sixth member, `"envelope bad"`. An exhaustive `switch` over it (a
  `never` default) stops compiling until it handles the new reason.
- `forgedToday` counts `envelope bad`, so it can rise on an App whose secret is right.

The README's Breaking notes now also state two requirements that this release did not add:
`webhooks.apiVersion` (a process that mounts a door without it refuses to start) and the Pub/Sub
door's `SHOPIFY_API_SECRET`. An App that upgrades should check both before it deploys.

## 0.8.4 (2026-11-30)

- A built bundle survives a container image. Image layers keep file mtimes to whole seconds, so
  `glow-kit start` refused every bundle in an image as stale (`package-lock.json changed since
  \`glow-kit build\``) and started from source. It now also accepts a current mtime equal to the
  recorded one cut to whole seconds; the size check is unchanged.
- Stored files that several rows name are reference-counted: a file another row still names is
  never deleted. A new table, `kit.file_refs`, is in `KIT_SCHEMAS`, so the Platform migrator
  creates it. A write that names a file which no longer exists is refused (`GGT_INVALID_RECORD`).
  `glow-kit files sweep [--apply] [--min-age-hours <n>]` finds orphaned files, and with
  `--apply` deletes them.
- The export instructions state that `DATABASE_URL` must use the App's `a_<id>_owner` role on a
  Platform App, since an export applies idempotent DDL.
- Tests keep nine reviewer regression probes for cross-Shop file claims, deleteMany rollback and
  relation key precedence.
- A new `./template` subpath exports `createAppTemplate`, which returns a deterministic file tree
  for a standalone Kit App (a minimal admin, build and start scripts, and local and Dev App
  instructions) with the App's name and its Platform-minted webhook topics filled in. It only
  returns files; it provisions nothing.

## 0.8.3 (2026-11-30)

- `@glowplatform/kit/mount` exports `markReactVersion(version)`. It sets
  `<html data-glow-react="<version>">`, so a release's mount check can confirm that the page
  loaded one React version. Call it once at startup with `React.version` from `react` itself.

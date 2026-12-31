import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { assessRepository, AssessError } from "../assess/index.js";
import { declaresNetworkAccess } from "../assess/gadget.js";
import { readTree, SOURCE_FILE } from "../assess/tree.js";
import { loadGadgetModels, portSchemaFromInventory, PortSchemaError, PORT_SCHEMA_CONFIG, readPortSchemaConfig } from "../codegen/index.js";
import { PUBLIC_KIT_PACKAGE } from "../kit-package.js";
import { platformTopicShape } from "../webhooks/declare.js";
import { agentsFile, withAgentsSection } from "./agents-md.js";
import { apiVersionOf, appModule, handlerTopics, webhooksModule } from "./app-module.js";
import { yarnSwaps } from "./lockfiles.js";
import { rewriteGitignore, rewritePackageJson, rewriteTsconfig } from "./package.js";
import { renderPorting } from "./porting-md.js";
import { filesUnder, gadgetNotesDirs, isGadgetWorkflow, kitCiWorkflow, listSymlinks, lockfileTodos, planSymlinks } from "./release.js";
import { dropTomlKey, platformUrl, pointAtPlatform, portSubscriptions, setTomlKey, withHeader, withoutHeader } from "./shopify.js";
import { isGadgetClientFile, kitClientFile, rewriteIndexHtml, rewriteSource, sessionFile } from "./source.js";
import { PortError } from "./types.js";
export { PORT_CODES } from "./types.js";
export { AGENTS_END, AGENTS_FILE, AGENTS_START, agentsFile, agentsSection, playbookPath, withAgentsSection } from "./agents-md.js";
export { PLAYBOOK } from "./porting-md.js";
export { KIT_REACT_EXPORTS, SHIM_TYPE_ONLY, rewriteSource, rewriteIndexHtml, isGadgetClientFile } from "./source.js";
export { rewritePackageJson, rewriteTsconfig } from "./package.js";
const pkg = createRequire(import.meta.url)("../../package.json");
export const RECORD_FORMAT = "glow-kit.port-record/v1";
export const RECORD_DIR = ".glow-kit/port";
export { PortError };
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
export function portRepository(root, options = {}, seam = {}) {
    const abs = path.resolve(root);
    const recordFile = path.join(abs, RECORD_DIR, "record.json");
    const record = fs.existsSync(recordFile) ? JSON.parse(fs.readFileSync(recordFile, "utf8")) : null;
    if (record && record.format !== RECORD_FORMAT)
        throw new PortError(`${recordFile}: not a port record this Kit reads (${String(record.format)})`);
    const read = record ?? (() => {
        const { inventory, report } = assessRepository(abs, seam.source ? { source: seam.source } : {});
        return { inventory, findings: report.findings };
    })();
    const inv = read.inventory;
    const findings = read.findings;
    const { dryRun = false, ...given } = options;
    const opts = { ...(record?.options ?? {}), ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined)) };
    const appId = opts.appId ?? inv.source.slug ?? null;
    if (!appId)
        throw new PortError("the inventory names no Source slug for the App: give its id with --app");
    if (!/^[a-z][a-z0-9-]{1,62}$/.test(appId))
        throw new PortError(`--app ${JSON.stringify(appId)}: an App id is lower-case letters, digits and dashes`);
    for (const [flag, topic] of [["--pubsub-topic", opts.pubsubTopic], ["--dev-pubsub-topic", opts.devPubsubTopic]]) {
        if (topic !== undefined && !/^[a-z][a-z0-9]{2,19}-shopify-[a-z0-9]{8,32}$/.test(topic))
            throw new PortError(`${flag} ${JSON.stringify(topic)}: the topic the Platform made is named ${platformTopicShape("<platform id>")}`);
    }
    if (opts.platformId !== undefined && !/^[a-z][a-z0-9]{2,19}$/.test(opts.platformId))
        throw new PortError(`--platform-id ${JSON.stringify(opts.platformId)}: a Platform id is 3 to 20 lower-case letters or digits`);
    if (opts.devUrl !== undefined && !/^https:\/\/[^/\s]+$/.test(opts.devUrl))
        throw new PortError(`--dev-url ${JSON.stringify(opts.devUrl)}: the dev App's address, https://<host> with no path`);
    if (opts.devName !== undefined && !/^[^\s\p{Cc}](?:[^\p{Cc}\p{Zl}\p{Zp}]{0,98}[^\s\p{Cc}])?$/u.test(opts.devName))
        throw new PortError(`--dev-name ${JSON.stringify(opts.devName)}: the dev Shopify app's name, one line of 1 to 100 characters, no line or paragraph separator, no space at either end`);
    if (opts.devName !== undefined && !opts.devClientId)
        throw new PortError("--dev-name names the dev Shopify app, whose config is written only with --dev-client-id");
    for (const [flag, id] of [["--client-id", opts.clientId], ["--dev-client-id", opts.devClientId]]) {
        if (id !== undefined && !/^[a-f0-9]{32}$/.test(id))
            throw new PortError(`${flag}: a Shopify client ID is 32 hexadecimal characters`);
    }
    const kit = PUBLIC_KIT_PACKAGE;
    const tree = readTree(abs);
    const todos = [];
    const plan = new Map();
    const current = (file) => {
        const p = plan.get(file);
        if (p)
            return p.kind === "remove" ? null : p.content;
        return tree.read(file);
    };
    const set = (file, kind, content, why) => {
        if (!why.length)
            return;
        const prev = plan.get(file);
        plan.set(file, { file, kind: prev?.kind === "create" ? "create" : kind, ...(content !== undefined ? { content } : {}), why: [...(prev?.why ?? []), ...why] });
    };
    const extensionDirs = inv.extensions.map((e) => e.dir);
    const inExtension = (f) => extensionDirs.some((d) => f === d || f.startsWith(`${d}/`));
    const adminDir = inv.admin.dir ?? "web";
    const apiFile = ["ts", "tsx", "js", "jsx"].map((e) => `${adminDir}/api.${e}`).find((f) => tree.has(f)) ?? null;
    const apiText = apiFile ? tree.read(apiFile) : null;
    const kitClient = apiText !== null && (isGadgetClientFile(apiText) || apiText === kitClientFile(kit, /\.jsx?$/.test(apiFile)));
    if (apiFile && apiText !== null && isGadgetClientFile(apiText))
        set(apiFile, "rewrite", kitClientFile(kit, /\.jsx?$/.test(apiFile)), ["the Kit's browser client (`createBrowserApi`), sending App Bridge's session token"]);
    else if (apiFile && !kitClient)
        todos.push({ file: apiFile, line: 1, code: "source-dependency", title: "The admin's API client is not Gadget's template", detail: `make it \`createBrowserApi({ headers })\` from \`${kit}/compat/client\`, sending App Bridge's token` });
    const sessionPath = `${adminDir}/session.ts`;
    const sessionWanted = kitClient && (record?.written[sessionPath] !== undefined || tree.files.some((f) => !inExtension(f) && /@gadgetinc\/react-shopify-app-bridge/.test(tree.read(f) ?? "") && /\buseGadget\b/.test(tree.read(f) ?? "")));
    const sessionModule = sessionWanted && (!tree.has(sessionPath) || record?.written[sessionPath] !== undefined) ? sessionPath : null;
    let usesKitReact = false;
    for (const file of tree.files) {
        if (!SOURCE_FILE.test(file) || inExtension(file) || file === apiFile || file.startsWith(`${RECORD_DIR}/`))
            continue;
        const text = current(file);
        if (text === null)
            continue;
        if (/["']@gadgetinc\/react["']|["'][^"']*\/kit\/react["']/.test(text))
            usesKitReact = true;
        const client = /^\s*import\b[^;]*?from\s*["']@gadget-client\/[^"']+["']/m.exec(text);
        if (client) {
            todos.push({ file, line: text.slice(0, client.index + client[0].length - client[0].trimStart().length).split("\n").length, code: "source-dependency", title: "Gadget's generated client is imported", detail: `\`@gadget-client/*\` is gone with Gadget: use the App's \`${apiFile ?? `${adminDir}/api`}\` in the browser, the action context's \`api\` on the server, and \`startTestApp\` from \`${kit}/testing\` in tests` });
        }
        const r = rewriteSource(file, text, { kit, sessionModule });
        todos.push(...r.todos);
        if (r.content !== text)
            set(file, "rewrite", r.content, r.changes);
    }
    if (sessionModule && [...plan.values()].some((c) => c.why.some((w) => w.includes("useKitSession"))) || (sessionModule && record?.written[sessionModule])) {
        set(sessionModule, "create", sessionFile(`./${path.posix.basename(apiFile).replace(/\.[jt]sx?$/, "")}`), ["`useKitSession`: what `useGadget()` told the admin, from App Bridge's token"]);
    }
    for (const html of ["index.html", `${adminDir}/index.html`]) {
        const text = current(html);
        if (text === null)
            continue;
        const r = rewriteIndexHtml(text);
        if (r.content !== text)
            set(html, "rewrite", r.content, r.changes);
    }
    const pkgText = current("package.json");
    if (pkgText !== null) {
        const r = rewritePackageJson(pkgText, kit, usesKitReact);
        todos.push(...r.todos);
        if (r.content !== pkgText)
            set("package.json", "rewrite", r.content, r.changes.length ? r.changes : ["formatted"]);
    }
    const tsText = current("tsconfig.json");
    if (tsText !== null) {
        try {
            const r = rewriteTsconfig(tsText, kit);
            todos.push(...r.todos);
            if (r.content !== tsText)
                set("tsconfig.json", "rewrite", r.content, r.changes);
        }
        catch (error) {
            todos.push({ file: "tsconfig.json", line: 0, code: "port-package", title: "tsconfig.json could not be read", detail: `${error.message}: extend \`${kit}/tsconfig.compat.json\` by hand` });
        }
    }
    else
        todos.push({ file: "tsconfig.json", line: 0, code: "port-package", title: "No tsconfig.json", detail: `write one that extends \`${kit}/tsconfig.compat.json\`` });
    const gi = rewriteGitignore(current(".gitignore"));
    if (gi.changes.length)
        set(".gitignore", current(".gitignore") === null ? "create" : "rewrite", gi.content, gi.changes);
    const agentsName = agentsFile(tree.files);
    const agents = current(agentsName);
    const agentsNext = withAgentsSection(agents, kit);
    if (agentsNext !== agents)
        set(agentsName, agents === null ? "create" : "rewrite", agentsNext, ["a section pointing agents at PORTING.md and the porting playbook, and what they must not do in a port"]);
    const delivery = { production: opts.pubsubTopic, dev: opts.devPubsubTopic };
    set("app.ts", "create", appModule({ inventory: inv, kit, appId, permissions: tree.has("accessControl/permissions.gadget.ts"), delivery, files: tree.files }, todos), [
        "`defineApp`: the App id, Shopify auth with its scopes, the compat block, every schedule, the webhook handlers and the GDPR map",
    ]);
    if (inv.shopify) {
        set("kit/webhooks.ts", "create", webhooksModule(inv, kit), [`a stub handler for each webhook topic the App receives (${handlerTopics(inv).join(", ") || "none"}), naming what wrote it on Gadget`]);
        if (handlerTopics(inv).length)
            todos.push({ file: "kit/webhooks.ts", line: 0, code: "port-webhook-handlers", title: "Write the webhook handlers", detail: `each of the ${handlerTopics(inv).length} stubs throws until it writes what Gadget's Shopify connection wrote: ${handlerTopics(inv).join(", ")}` });
        todos.push({ file: "app.ts", line: 0, code: "port-gdpr", title: "Map what customers/redact deletes", detail: `\`gdpr.redaction\` is empty: name each model holding a customer's data (an email, a customer id, an order id) and what it deletes${customerFields(inv)}` });
        if (inv.models.some((m) => m.kind === "shopify" && m.name !== "shopifyShop" && m.name !== "shopifyGdprRequest")) {
            todos.push({ file: "app.ts", line: 0, code: "shopify-sync", title: "Decide what the Kit's sync keeps", detail: `Gadget synced ${inv.models.filter((m) => m.kind === "shopify" && m.name !== "shopifyShop" && m.name !== "shopifyGdprRequest").map((m) => m.name).join(", ")}: declare \`sync: { models }\` in app.ts for the ones the App reads` });
        }
    }
    const typesFile = opts.types ?? (tree.has("db/gadget-types.json") ? path.join(abs, "db/gadget-types.json") : null);
    if (typesFile && fs.existsSync(path.join(abs, "api/models"))) {
        try {
            const typesText = fs.readFileSync(typesFile, "utf8");
            const configFile = path.join(abs, "db", PORT_SCHEMA_CONFIG);
            const config = fs.existsSync(configFile) ? readPortSchemaConfig(configFile) : {};
            if (inv.models.some((m) => m.namespace.length === 0 && !m.definition))
                loadGadgetModels(path.join(abs, "api/models"));
            const result = portSchemaFromInventory(inv.models, { app: appId, types: JSON.parse(typesText), ...config, requiredAsNotNull: true, foreignKeys: true, allowUnsupported: false });
            for (const [name, content] of Object.entries(result.files))
                set(`db/${name}`, "create", content, [`\`glow-kit port-schema\`: ${result.models.length} models`]);
            if (path.resolve(typesFile) !== path.join(abs, "db/gadget-types.json"))
                set("db/gadget-types.json", "create", typesText, ["the types snapshot port-schema read"]);
            for (const w of result.warnings)
                todos.push({ file: "db/report.json", line: 0, code: "port-schema", title: `port-schema warning (${w.code})`, detail: w.message });
            if (!tree.files.some((f) => f.startsWith("db/migrations/")))
                todos.push({ file: "db/", line: 0, code: "port-schema", title: "Generate the first migration", detail: "after `npm install`: `cd db && npx drizzle-kit generate --name port_schema_initial` (never `drizzle-kit push`)" });
        }
        catch (error) {
            if (!(error instanceof PortSchemaError) && !(error instanceof SyntaxError) && error.code !== "ENOENT")
                throw error;
            todos.push({ file: "api/models", line: 0, code: "port-schema", title: "port-schema stopped", detail: error.message });
        }
    }
    else if (!tree.has("db/manifest.ts")) {
        todos.push({
            file: "api/models", line: 0, code: "port-schema", title: "Run port-schema: no types snapshot was given",
            detail: `get one from the Gadget App's development environment (\`GADGET_API_KEY=<key> glow-kit introspect-types api/models --app ${inv.source.slug ?? "<gadget app>"} --out db/gadget-types.json\`), then run \`glow-kit port\` again, or \`glow-kit port-schema api/models --app ${appId} --types db/gadget-types.json --out db\`. app.ts imports db/manifest.ts, which it writes`,
        });
    }
    if (inv.shopify)
        planShopifyConfigs({ inv, opts, appId, current, set, todos, has: (f) => tree.has(f), written: record?.written ?? {} });
    const links = planSymlinks(abs, listSymlinks(abs));
    for (const r of links.remove)
        set(r.path, "remove", undefined, [r.why]);
    for (const c of links.copy)
        set(c.path, "create", c.content, [c.why]);
    const linkFindings = new Set(findings.filter((f) => f.code === "symlink").flatMap((f) => f.at.map((a) => a.file)));
    todos.push(...links.todos.filter((t) => !linkFindings.has(t.file)));
    for (const dir of gadgetNotesDirs(abs))
        for (const f of filesUnder(abs, dir))
            set(f, "remove", undefined, [`agent notes about Gadget (${dir})`]);
    const wfDir = path.join(abs, ".github/workflows");
    if (fs.existsSync(wfDir)) {
        for (const name of fs.readdirSync(wfDir).filter((n) => /\.ya?ml$/.test(n) && n !== "kit-ci.yml").sort()) {
            const rel = `.github/workflows/${name}`;
            const full = path.join(wfDir, name);
            if (!fs.lstatSync(full).isFile())
                continue;
            if (isGadgetWorkflow(fs.readFileSync(full, "utf8")))
                set(rel, "remove", undefined, ["a workflow that runs Gadget's CLI (`ggt`): it would push the Kit's code to Gadget"]);
        }
    }
    set(".github/workflows/kit-ci.yml", "create", kitCiWorkflow(plan.has("shopify.app.dev.toml") || tree.has("shopify.app.dev.toml")), ["the App's CI: install, typecheck, build, the Shopify configs checked against app.ts, and the App's tests with Postgres"]);
    const portedPkg = current("package.json");
    let hasTests = false;
    try {
        hasTests = typeof JSON.parse(portedPkg ?? "{}").scripts?.test === "string";
    }
    catch {
    }
    if (!hasTests)
        todos.push({ file: ".github/workflows/kit-ci.yml", line: 0, code: "port-ci", title: "The App has no tests for CI to run", detail: "package.json has no `test` script, so CI's `npm test --if-present` runs nothing. Add the App's tests; they get Postgres at `KIT_TEST_DATABASE_URL`" });
    for (const change of yarnSwaps(tree, current, dryRun))
        plan.set(change.file, change);
    const flaggedLockfiles = new Set(findings.filter((f) => f.code === "extension-lockfile").flatMap((f) => f.at.map((a) => a.file)));
    todos.push(...lockfileTodos(inv.app.lockfiles.filter((f) => current(f) !== null && !flaggedLockfiles.has(f))));
    const vitest = tree.files.find((f) => /^vitest\.config\.[cm]?[jt]s$/.test(f));
    if (vitest)
        todos.push({ file: vitest, line: 0, code: "port-package", title: "Resolve gadget-server in Vitest", detail: `add \`resolve: { alias: { "gadget-server": "${kit}/compat/gadget-server" } }\`, so a test that imports an action file gets the Kit's shim` });
    const resolved = new Set();
    const isLink = (file) => {
        try {
            return fs.lstatSync(path.join(abs, file)).isSymbolicLink();
        }
        catch {
            return false;
        }
    };
    findings.forEach((f, i) => {
        const at = f.at[0];
        if (!at)
            return;
        if (f.code === "extension-lockfile" && at.file.endsWith("/yarn.lock")) {
            const npm = at.file.replace(/yarn\.lock$/, "package-lock.json");
            if (plan.has(npm) || (!tree.has(at.file) && tree.has(npm)))
                resolved.add(i);
        }
        if (f.code === "network-access") {
            const text = current(at.file.endsWith("/shopify.extension.toml") ? "shopify.app.toml" : at.file);
            if (text !== null && declaresNetworkAccess(text))
                resolved.add(i);
        }
        if (f.code === "symlink" && ((plan.has(at.file) && plan.get(at.file).kind !== "rewrite") || !isLink(at.file)))
            resolved.add(i);
        if (f.code === "source-dependency" && /^`([^`]+)`/.test(f.detail) && /package\.json$/.test(at.file)) {
            const name = /^`([^`]+)`/.exec(f.detail)[1];
            const text = current(at.file);
            try {
                const json = text === null ? {} : JSON.parse(text);
                if (!["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].some((k) => json[k]?.[name] !== undefined))
                    resolved.add(i);
            }
            catch {
            }
        }
        if (f.code === "source-import") {
            const names = [...f.detail.matchAll(/`([A-Za-z_$][\w$]*)`/g)].map((m) => m[1]).filter((n) => n !== "gadget-server");
            const text = current(at.file);
            if (names.length && text !== null && names.every((n) => !new RegExp(`\\b${n}\\b`).test(text)))
                resolved.add(i);
        }
    });
    const doneNow = [...plan.values()].map((c) => ({ file: c.file, kind: c.kind, why: c.why }));
    const changes = applyable(abs, plan, record?.written ?? {});
    const deliveryBlock = changes.kept.includes("app.ts") ? missingDeliveryBlock(tree.read("app.ts") ?? "", delivery) : undefined;
    if (deliveryBlock) {
        todos.push({
            file: "app.ts", line: 0, code: "port-shopify-config", title: "Declare the webhook delivery in app.ts",
            detail: `the Shopify configs now deliver to the Platform's Pub/Sub topics, and app.ts (kept: edited since the port wrote it) does not name them, so \`glow-kit webhooks toml --check\` fails. Add this to the \`webhooks\` block of \`defineApp\`: \`${deliveryBlock.replace(/\s*\n\s*/g, " ")}\``,
        });
    }
    const done = mergeDone(record?.done ?? [], doneNow.filter((d) => changes.apply.some((c) => c.file === d.file)));
    const generatedBy = `glow-kit port (${pkg.name}@${pkg.version})`;
    const porting = renderPorting({ name: inv.app.name ?? appId, generatedBy, done, findings, resolved, todos: dedupe(todos) });
    const portingPlan = applyable(abs, new Map([["PORTING.md", { file: "PORTING.md", kind: "create", content: porting, why: ["the checklist of what is left"] }]]), record?.written ?? {});
    changes.apply.push(...portingPlan.apply);
    changes.kept.push(...portingPlan.kept);
    if (!dryRun) {
        for (const c of changes.apply)
            write(abs, c);
        const written = { ...(record?.written ?? {}) };
        for (const c of changes.apply) {
            if (c.kind === "create")
                written[c.file] = sha(c.content);
            if (c.kind === "remove")
                delete written[c.file];
        }
        const next = { format: RECORD_FORMAT, generatedBy, inventory: inv, findings, options: opts, written, done };
        fs.mkdirSync(path.dirname(recordFile), { recursive: true });
        const body = JSON.stringify(next, null, 2) + "\n";
        if (!fs.existsSync(recordFile) || fs.readFileSync(recordFile, "utf8") !== body)
            fs.writeFileSync(recordFile, body);
    }
    return { changes: changes.apply, kept: changes.kept, todos: dedupe(todos), first: record === null, dryRun, appId, ...(deliveryBlock ? { deliveryBlock } : {}) };
}
function customerFields(inv) {
    const hits = inv.models
        .filter((m) => m.kind === "app")
        .flatMap((m) => m.fields.filter((f) => /email|phone|customer/i.test(f.name) || f.relation?.target === "shopifyCustomer" || f.relation?.target === "shopifyOrder").map((f) => `${m.name}.${f.name}`));
    return hits.length ? `. Candidates by name: ${hits.slice(0, 12).join(", ")}${hits.length > 12 ? ", …" : ""}` : "";
}
function planShopifyConfigs({ inv, opts, appId, current, set, todos, has, written }) {
    const prod = current("shopify.app.toml");
    if (prod === null) {
        todos.push({ file: "shopify.app.toml", line: 0, code: "port-shopify-config", title: "No shopify.app.toml at the root", detail: "the Platform deploys the App's Shopify app from it: link the Shopify app (`shopify app config link`) and run `glow-kit port` again" });
        return;
    }
    const topics = handlerTopics(inv);
    const apiVersion = apiVersionOf(inv);
    const platformId = opts.platformId ?? opts.pubsubTopic?.split("-shopify-")[0];
    const prodUrl = platformId ? platformUrl(platformId) : null;
    const header = (env) => [
        `Its [webhooks] are generated from app.ts: \`npx glow-kit webhooks toml --env ${env} --write app.ts\` (CI runs --check).`,
        "The Platform's release deploys this file when it changes.",
    ];
    let next = pointAtPlatform(prod, { url: prodUrl, clientId: opts.clientId ?? null });
    const why = [];
    if (prodUrl)
        why.push(`application_url and the OAuth callback → ${prodUrl}`);
    else
        todos.push({ file: "shopify.app.toml", line: 0, code: "port-shopify-config", title: "Point the production Shopify app at the Platform", detail: "give the production Pub/Sub topic (`--pubsub-topic`, its prefix is the Platform id) or `--platform-id`, and run `glow-kit port` again: application_url and redirect_urls still name Gadget" });
    if (opts.clientId)
        why.push("client_id from --client-id");
    if (opts.pubsubTopic) {
        next = portSubscriptions(next, "production", { appId, topics, apiVersion, pubsubTopic: opts.pubsubTopic });
        why.push("the webhook subscriptions app.ts declares (as `glow-kit webhooks toml --env production --write`)");
    }
    else
        todos.push({ file: "shopify.app.toml", line: 0, code: "port-shopify-config", title: "Webhook subscriptions still deliver to Gadget", detail: "give `--pubsub-topic <platform id>-shopify-<suffix>` (the topic the Platform made for the App) and run `glow-kit port` again" });
    if (why.length) {
        next = withHeader(next, header("production"));
        if (!next.endsWith("\n"))
            next += "\n";
        if (next !== prod)
            set("shopify.app.toml", "rewrite", next, why);
    }
    const devFile = "shopify.app.dev.toml";
    if (!opts.devClientId) {
        if (!has(devFile))
            todos.push({ file: devFile, line: 0, code: "port-shopify-config", title: "No dev Shopify app config", detail: "create the dev Shopify app for the Platform's dev App, then run `glow-kit port` again with `--dev-client-id`, `--dev-url` and `--dev-pubsub-topic`" });
        return;
    }
    if (has(devFile) && written[devFile] === undefined) {
        todos.push({ file: devFile, line: 0, code: "port-shopify-config", title: "shopify.app.dev.toml was already there", detail: "the port did not overwrite it: check its client_id, application_url and subscriptions" });
        return;
    }
    let dev = dropTomlKey(withoutHeader(next), "handle");
    dev = pointAtPlatform(dev, { url: opts.devUrl ?? null, clientId: opts.devClientId });
    if (opts.devName)
        dev = setTomlKey(dev, null, "name", JSON.stringify(opts.devName));
    if (opts.devPubsubTopic)
        dev = portSubscriptions(dev, "dev", { appId, topics, apiVersion, pubsubTopic: opts.devPubsubTopic });
    dev = withHeader(dev, [`The dev Shopify app (client ${opts.devClientId}), for the Platform's dev App. Deploy it only with its own config: \`shopify app deploy --config dev\`.`, ...header("dev")]);
    if (!dev.endsWith("\n"))
        dev += "\n";
    set(devFile, "create", dev, [`the dev Shopify app's config, from shopify.app.toml with the dev client ID${opts.devName ? " and its name from --dev-name" : ""}`]);
    if (!opts.devName)
        todos.push({ file: devFile, line: 0, code: "port-shopify-config", title: "Name the dev Shopify app", detail: "`name` is copied from production: set it to the dev Shopify app's own, or give `--dev-name` and run `glow-kit port` again" });
    if (!opts.devUrl)
        todos.push({ file: devFile, line: 0, code: "port-shopify-config", title: "The dev app's address", detail: "application_url and redirect_urls are production's (or Gadget's): give `--dev-url https://<dev App host>` and run `glow-kit port` again" });
    if (!opts.devPubsubTopic)
        todos.push({ file: devFile, line: 0, code: "port-shopify-config", title: "Dev webhook subscriptions", detail: "give `--dev-pubsub-topic` and run `glow-kit port` again" });
}
export function missingDeliveryBlock(appTs, delivery) {
    const entries = ["dev", "production"].flatMap((env) => (delivery[env] ? [[env, delivery[env]]] : []));
    if (!entries.length)
        return undefined;
    const declared = declaredPubsubTopics(withoutComments(appTs));
    if (entries.every(([env, topic]) => declared.get(env) === topic))
        return undefined;
    return ["delivery: {", ...entries.map(([env, topic]) => `  ${env}: { pubsubTopic: ${JSON.stringify(topic)} },`), "},"].join("\n");
}
function declaredPubsubTopics(src) {
    const out = new Map();
    const call = /\bdefineApp\s*(?:<[^>]*>)?\s*\(\s*\{/.exec(src);
    if (!call)
        return out;
    const app = objectBody(src, call.index + call[0].length - 1);
    const webhooks = propertyObject(src, app, "webhooks");
    const deliveryObj = webhooks && propertyObject(src, webhooks, "delivery");
    if (!deliveryObj)
        return out;
    for (const env of ["dev", "production", "preview"]) {
        const entry = propertyObject(src, deliveryObj, env);
        if (!entry)
            continue;
        const topic = new RegExp(`(?:^|[\\s,{])["']?pubsubTopic["']?\\s*:\\s*(["'\`])([^"'\`]*)\\1`).exec(topLevel(entry.text));
        if (topic)
            out.set(env, topic[2]);
    }
    return out;
}
function objectBody(src, open) {
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        const c = src[i];
        if (c === '"' || c === "'" || c === "`")
            i = stringEnd(src, i);
        else if (c === "{" || c === "(" || c === "[")
            depth++;
        else if (c === "}" || c === ")" || c === "]") {
            depth--;
            if (depth === 0)
                return { text: src.slice(open + 1, i) };
        }
    }
    return { text: src.slice(open + 1) };
}
function propertyObject(src, body, name) {
    const top = topLevel(body.text);
    const key = `(?:^|[\\s,{])["']?${name}["']?`;
    const inline = new RegExp(`${key}\\s*:\\s*\\{`).exec(top);
    if (inline)
        return objectBody(body.text, inline.index + inline[0].length - 1);
    const ref = new RegExp(`${key}\\s*:\\s*([A-Za-z_$][\\w$]*)\\s*(?:,|$)`).exec(top) ?? new RegExp(`(?:^|[\\s,{])(${name})\\s*(?:,|$)`).exec(top);
    if (!ref)
        return undefined;
    const decl = new RegExp(`\\b(?:const|let|var)\\s+${ref[1].replace(/\$/g, "\\$")}\\b[^=;]*=\\s*\\{`).exec(topLevel(src));
    return decl ? objectBody(src, decl.index + decl[0].length - 1) : undefined;
}
function topLevel(text) {
    let out = "";
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '"' || c === "'" || c === "`") {
            const end = stringEnd(text, i);
            out += depth === 0 ? text.slice(i, end + 1) : " ".repeat(end + 1 - i);
            i = end;
            continue;
        }
        if (c === "}" || c === ")" || c === "]")
            depth--;
        out += depth === 0 || c === "\n" ? c : " ";
        if (c === "{" || c === "(" || c === "[")
            depth++;
    }
    return out;
}
function stringEnd(src, i) {
    const q = src[i];
    let j = i + 1;
    while (j < src.length && src[j] !== q)
        j += src[j] === "\\" ? 2 : 1;
    return j;
}
function withoutComments(src) {
    let out = "";
    for (let i = 0; i < src.length;) {
        const c = src[i];
        const n = src[i + 1];
        if (c === "/" && n === "/") {
            while (i < src.length && src[i] !== "\n")
                i++;
        }
        else if (c === "/" && n === "*") {
            const end = src.indexOf("*/", i + 2);
            i = end < 0 ? src.length : end + 2;
            out += " ";
        }
        else if (c === '"' || c === "'" || c === "`") {
            const end = stringEnd(src, i);
            out += src.slice(i, end + 1);
            i = end + 1;
        }
        else {
            out += c;
            i++;
        }
    }
    return out;
}
function applyable(root, plan, written) {
    const apply = [];
    const kept = [];
    for (const c of [...plan.values()].sort((a, b) => (a.file < b.file ? -1 : 1))) {
        const full = path.join(root, c.file);
        if (path.relative(root, full).startsWith(".."))
            throw new PortError(`${c.file}: outside the App`);
        let stat = null;
        try {
            stat = fs.lstatSync(full);
        }
        catch {
            stat = null;
        }
        if (c.kind === "remove") {
            if (stat)
                apply.push(c);
            continue;
        }
        if (stat?.isSymbolicLink()) {
            if (c.why.some((w) => w.includes("symlink")))
                apply.push(c);
            continue;
        }
        const now = stat?.isFile() ? fs.readFileSync(full, "utf8") : null;
        if (now === c.content)
            continue;
        if (c.kind === "create" && now !== null) {
            if (written[c.file] !== sha(now)) {
                kept.push(c.file);
                continue;
            }
        }
        apply.push(c);
    }
    return { apply, kept };
}
function write(root, c) {
    const full = path.join(root, c.file);
    if (c.kind === "remove") {
        fs.rmSync(full, { force: true });
        let dir = path.dirname(full);
        while (dir !== root && dir.startsWith(root) && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
            fs.rmdirSync(dir);
            dir = path.dirname(dir);
        }
        return;
    }
    const rel = path.relative(root, path.dirname(full));
    let at = root;
    for (const part of rel ? rel.split(path.sep) : []) {
        at = path.join(at, part);
        if (fs.existsSync(at) && fs.lstatSync(at).isSymbolicLink())
            throw new PortError(`${c.file}: ${path.relative(root, at)} is a symlink; the port does not write through one`);
    }
    fs.mkdirSync(path.dirname(full), { recursive: true });
    if (fs.existsSync(full) && fs.lstatSync(full).isSymbolicLink())
        fs.rmSync(full);
    fs.writeFileSync(full, c.content);
}
function mergeDone(a, b) {
    const out = a.map((d) => ({ ...d, why: [...d.why] }));
    for (const d of b) {
        const prev = out.find((o) => o.file === d.file);
        if (!prev)
            out.push({ ...d, why: [...d.why] });
        else
            for (const w of d.why)
                if (!prev.why.includes(w))
                    prev.why.push(w);
    }
    return out.sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : 0));
}
function dedupe(todos) {
    const seen = new Set();
    return todos
        .filter((t) => {
        const k = `${t.file}:${t.line}:${t.title}:${t.detail}`;
        if (seen.has(k))
            return false;
        seen.add(k);
        return true;
    })
        .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
}
export { AssessError };

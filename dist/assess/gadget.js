import { posix } from "node:path";
import { parse as parseToml } from "smol-toml";
import { definitionOf, evaluateLiteral, parseGadgetSchema } from "../codegen/gadget.js";
import { BUILTIN_FIELDS, DEFAULT_SKIP, scopeRules, SHOP_MODEL } from "../codegen/convert.js";
import { FIELD_TYPES, isKnownFieldType } from "../codegen/field-types.js";
import { filterRefusal, isUnportedSync, PERMISSIONS_FILES, shownFilter, shownName, UNPORTED_SYNC } from "../compat/grant-filters.js";
import { SHOP_SESSION_ROLE } from "../compat/permissions.js";
import { typenameOf } from "../compat/schema.js";
import { gadgetTriggerToCron } from "../jobs/gadget.js";
import { isReservedPath, parseRouteFile } from "../app/routes.js";
import { stripComments } from "../portability/index.js";
import { finding, FRONT_DOOR_MS } from "./findings.js";
import { checkReadsSource, isReadSource } from "../reads/index.js";
import { INVENTORY_FORMAT, } from "./inventory.js";
import { exportedLiteral, isDocPath, isSecretFile, isTestPath, lineAt, matchingBracket, SOURCE_FILE } from "./tree.js";
export const KIT_TRANSACTION_MS = 8_000;
export const KIT_MAX_TIMEOUT_MS = (24 * 60 * 60 - 60) * 1000;
export const SHIM_EXPORTS = new Set([
    "applyParams", "save", "readUploadedFile", "deleteRecord", "preventCrossShopDataAccess", "shopifySync", "abortSync", "globalShopifySync",
    "api", "logger", "ActionOptions", "ActionContext", "GlobalActionContext", "ActionRun", "ActionOnSuccess", "GlobalActionRun",
    "GlobalActionOnSuccess", "RouteHandler", "Logger", "GadgetModel", "GadgetPermissions", "GadgetSettings", "Server",
    "RunShopifySyncActionContext", "CompleteShopifySyncActionContext", "ErrorShopifySyncActionContext", "AbortShopifySyncActionContext",
    "AmbientContext", "AppConnections",
]);
const MODELS_DIR = "api/models/";
const ACTIONS_DIR = "api/actions/";
const ROUTES_DIR = "api/routes/";
const LOCKFILES = new Set(["yarn.lock", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "bun.lockb", "bun.lock"]);
const DEPLOYABLES = new Set(["wrangler.toml", "wrangler.json", "wrangler.jsonc", "fly.toml", "vercel.json", "netlify.toml", "Dockerfile", "Procfile", "app.yaml", "serverless.yml", "render.yaml"]);
const SOURCE_HOST = /(?:\$\{[^}\n]*\}|[a-z0-9][a-z0-9-]*)\.gadget\.(?:app|host)\b|\bwebhooks\.gadget-services\.net\b/gi;
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|liquid|html?|json|jsonc|toml|ya?ml|css|scss|graphql|gql|vue|svelte)$/i;
const PROTECTED_TOPIC = /^(orders|customers|customer_|draft_orders|fulfillments|fulfillment_orders|fulfillment_events|checkouts|carts|refunds|returns|order_transactions|disputes|subscription_contracts|customer_payment_methods|customer_account_settings|customer_groups|customer\.)/;
const PROTECTED_MODEL = /^shopify(Order|Customer|DraftOrder|Checkout|Fulfillment|FulfillmentOrder|Refund|Return|OrderTransaction|Dispute|Cart|SubscriptionContract|CustomerAddress)/;
const VITE_BUILTINS = new Set(["MODE", "DEV", "PROD", "SSR", "BASE_URL"]);
const PLATFORM_ENV = new Set(["NODE_ENV", "PORT", "HOST", "DATABASE_URL", "SHOPIFY_API_KEY", "SHOPIFY_API_SECRET", "SHOPIFY_API_SECRET_PREVIOUS", "SENTRY_DSN", "LOG_LEVEL", "TZ", "CI"]);
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|API_?KEY|(^|_)KEY($|_)|(^|_)DSN$|SIGNING|WEBHOOK_SECRET)/;
const SIGN_IN_TRIGGER = /sign[_-]?in|sign[_-]?up|password|verify|oauth|magic/i;
export function isGadgetApp(tree) {
    if (tree.has("settings.gadget.ts"))
        return true;
    if (tree.files.some((f) => f.startsWith(MODELS_DIR) || f.startsWith(ACTIONS_DIR)))
        return true;
    const pkg = readJson(tree, "package.json");
    return Boolean(pkg && typeof pkg === "object" && ["dependencies", "devDependencies"].some((k) => pkg[k]?.["gadget-server"]));
}
export function readGadgetApp(tree, generatedBy) {
    const out = [];
    const pkg = (readJson(tree, "package.json") ?? {});
    const settings = readSettings(tree, out);
    const models = readModels(tree, out);
    const { actions, schedules } = readActions(tree, models, out);
    const routes = readRoutes(tree, out);
    const roles = readPermissions(tree, models, out);
    const extensions = readExtensions(tree, out);
    const shopify = readShopify(tree, settings, actions, extensions, out);
    const admin = readAdmin(tree, pkg);
    const env = scanCode(tree, actions, out);
    checkPackages(tree, out);
    checkTree(tree, out);
    const connections = Object.keys(settings?.plugins?.connections ?? {}).filter((k) => settings.plugins.connections[k]).sort();
    for (const c of connections) {
        if (c === "shopify")
            continue;
        if (c === "sentry")
            out.push(finding("sentry-connection", "settings.gadget.ts connects Sentry", [{ file: "settings.gadget.ts", line: lineOfKey(tree.read("settings.gadget.ts") ?? "", c) }]));
        else
            out.push(finding("connection", `settings.gadget.ts connects \`${c}\``, [{ file: "settings.gadget.ts", line: lineOfKey(tree.read("settings.gadget.ts") ?? "", c) }]));
    }
    const auths = settings?.plugins?.authentications;
    if (auths && typeof auths === "object" && Object.keys(auths).length) {
        out.push(finding("non-shopify-auth", `settings.gadget.ts turns on Gadget's authentication (${Object.keys(auths.methods ?? auths).sort().join(", ")})`, [{ file: "settings.gadget.ts", line: lineOfKey(tree.read("settings.gadget.ts") ?? "", "authentications") }]));
    }
    const appModels = models.filter((m) => m.kind === "app").length;
    if (models.length)
        out.push(finding("models", `${models.length} models (${appModels} the App's own, ${models.length - appModels} copies of Shopify data)`, []));
    if (actions.length)
        out.push(finding("model-actions", `${actions.filter((a) => a.model).length} model actions and ${actions.filter((a) => !a.model).length} global actions`, []));
    if (schedules.length)
        out.push(finding("schedules", `${schedules.length} schedules: ${schedules.map((s) => `${s.action} (${s.cron})`).join(", ")}`, schedules.map((s) => s.at)));
    const realRoutes = routes.filter((r) => r.kind === "route");
    if (realRoutes.length)
        out.push(finding("routes", `${realRoutes.length} routes${routes.length > realRoutes.length ? ` and ${routes.length - realRoutes.length} route plugin${routes.length - realRoutes.length === 1 ? "" : "s"}` : ""}`, []));
    if (roles.length)
        out.push(finding("permissions", `${roles.length} roles: ${roles.map((r) => r.name).join(", ")}`, roles.slice(0, 1).map((r) => r.at)));
    const slug = sourceSlug(tree, pkg, shopify);
    const inventory = {
        format: INVENTORY_FORMAT,
        generatedBy,
        source: { kind: "gadget", slug, frameworkVersion: typeof settings?.frameworkVersion === "string" ? settings.frameworkVersion : null },
        app: {
            name: typeof pkg.name === "string" ? pkg.name : null,
            packageManager: packageManager(tree, pkg),
            lockfiles: tree.files.filter((f) => LOCKFILES.has(basename(f))),
            node: nodeVersion(tree, pkg),
        },
        models,
        relations: models.flatMap((m) => m.fields.filter((f) => f.relation).map((f) => ({ model: m.name, field: f.name, ...f.relation }))),
        actions,
        schedules,
        routes,
        roles,
        shopify,
        connections,
        extensions,
        admin,
        env,
    };
    return { inventory, findings: out };
}
function readSettings(tree, out) {
    const text = tree.read("settings.gadget.ts");
    if (!text)
        return null;
    return readLiteral(text, "settings", "settings.gadget.ts", out);
}
function readLiteral(text, name, file, out) {
    const lit = exportedLiteral(text, name);
    if (!lit)
        return null;
    try {
        return evaluateLiteral(lit.text, file);
    }
    catch (error) {
        out.push(finding("unknown-config", `${file}: \`${name}\` is not a plain literal (${error.message})`, [{ file, line: lit.line }]));
        return null;
    }
}
function readModels(tree, out) {
    const models = [];
    const unscoped = [];
    for (const file of tree.files) {
        if (!file.startsWith(MODELS_DIR) || !file.endsWith("/schema.gadget.ts"))
            continue;
        const parts = file.slice(MODELS_DIR.length).split("/").slice(0, -1);
        if (parts.includes("actions"))
            continue;
        const name = parts.at(-1);
        const namespace = parts.slice(0, -1);
        const dir = file.slice(0, -"/schema.gadget.ts".length);
        const text = tree.read(file) ?? "";
        const at = { file, line: 1 };
        const actions = tree.files
            .filter((f) => f.startsWith(`${dir}/actions/`) && f.split("/").length === dir.split("/").length + 2 && isActionSource(f))
            .map((f) => stem(f))
            .sort();
        if (namespace.length)
            out.push(finding("namespaced-model", `\`${[...namespace, name].join("/")}\``, [at]));
        let schema;
        try {
            schema = parseGadgetSchema(text, file);
        }
        catch (error) {
            out.push(finding("schema-unread", error.message, [at]));
            models.push({ name, kind: name.startsWith("shopify") ? "shopify" : "app", namespace, at, fields: [], actions });
            continue;
        }
        const shopifyModel = schema.storageKey.startsWith("DataModel-Shopify-") || (name.startsWith("shopify") && schema.shopify !== undefined);
        const fields = [];
        const fieldsAt = text.search(/\bfields\s*:/);
        for (const [fname, def] of Object.entries(schema.fields ?? {})) {
            const fat = { file, line: lineOfKey(text, fname, Math.max(0, fieldsAt)) };
            const type = typeof def?.type === "string" ? def.type : "other";
            const unique = def?.validations?.unique;
            if (!namespace.length && (unique === true || (unique && typeof unique === "object" && unique.scopeByField === undefined))) {
                unscoped.push({ model: name, field: fname, at: fat });
            }
            const entry = {
                name: fname,
                type: isKnownFieldType(type) ? type : "other",
                required: def?.validations?.required === true,
                unique: Boolean(unique),
            };
            if (!isKnownFieldType(type))
                entry.source = { type };
            if (Array.isArray(def?.options))
                entry.options = def.options.map(String);
            const rel = relationOf(def);
            if (rel)
                entry.relation = rel;
            fields.push(entry);
            if (!isKnownFieldType(type))
                out.push(finding("unknown-field-type", `\`${name}.${fname}\` is \`${type}\``, [fat]));
            else if (FIELD_TYPES[type].status === "unsupported")
                out.push(finding("unsupported-field", `\`${name}.${fname}\` is \`${type}\``, [fat]));
            else if (type === "encryptedString")
                out.push(finding("encrypted-string", `\`${name}.${fname}\``, [fat]));
        }
        for (const fname of Object.keys(schema.shopify?.fields ?? {})) {
            fields.push({ name: fname, type: "shopify", required: false, unique: false });
        }
        fields.sort((a, b) => cmp(a.name, b.name));
        if (name === "user")
            out.push(finding("non-shopify-auth", `a \`user\` model${fields.some((f) => f.type === "password") ? " with a password field" : ""}`, [at]));
        models.push({ name, kind: shopifyModel ? "shopify" : "app", namespace, at, fields, actions, definition: definitionOf(schema), source: { storageKey: schema.storageKey } });
    }
    const scoped = new Set(["shopifyShop"]);
    let size;
    do {
        size = scoped.size;
        for (const model of models) {
            if (model.namespace.length || scoped.has(model.name))
                continue;
            if (model.fields.some(({ relation }) => relation?.kind === "belongsTo" && scoped.has(relation.target)))
                scoped.add(model.name);
        }
    } while (scoped.size !== size);
    for (const { model, field, at } of unscoped) {
        if (model !== "shopifyShop" && scoped.has(model))
            out.push(finding("unscoped-unique", `\`${model}.${field}\``, [at]));
    }
    return models.sort((a, b) => cmp([...a.namespace, a.name].join("/"), [...b.namespace, b.name].join("/")));
}
function relationOf(def) {
    switch (def?.type) {
        case "belongsTo":
            return def.parent?.model ? { kind: "belongsTo", target: String(def.parent.model) } : undefined;
        case "hasMany":
            return def.children?.model ? { kind: "hasMany", target: String(def.children.model), inverseField: String(def.children.belongsToField) } : undefined;
        case "hasOne":
            return def.child?.model ? { kind: "hasOne", target: String(def.child.model), inverseField: String(def.child.belongsToField) } : undefined;
        case "hasManyThrough":
            return def.sibling?.model
                ? {
                    kind: "hasManyThrough",
                    target: String(def.sibling.model),
                    inverseField: String(def.join?.belongsToSelfField ?? ""),
                    through: { model: String(def.join?.model ?? ""), targetField: String(def.join?.belongsToSiblingField ?? "") },
                }
                : undefined;
        default:
            return undefined;
    }
}
function isActionSource(f) {
    return SOURCE_FILE.test(f) && !f.endsWith(".d.ts") && !isTestPath(f);
}
function readActions(tree, models, out) {
    const actions = [];
    const schedules = [];
    const modelDirs = new Map(models.map((m) => [[MODELS_DIR.slice(0, -1), ...m.namespace, m.name].join("/"), m.name]));
    for (const file of tree.files) {
        if (!isActionSource(file))
            continue;
        let model = null;
        let namespace = [];
        if (file.startsWith(MODELS_DIR)) {
            const i = file.lastIndexOf("/actions/");
            if (i === -1 || file.slice(i + "/actions/".length).includes("/"))
                continue;
            const m = modelDirs.get(file.slice(0, i));
            if (!m)
                continue;
            model = m;
        }
        else if (file.startsWith(ACTIONS_DIR)) {
            namespace = file.slice(ACTIONS_DIR.length).split("/").slice(0, -1);
        }
        else
            continue;
        const name = stem(file);
        const text = tree.read(file) ?? "";
        const opts = readOptions(text, file, out);
        const triggers = (opts.value?.triggers ?? {});
        const scheduler = Array.isArray(triggers.scheduler) ? triggers.scheduler : [];
        const webhooks = Array.isArray(triggers.shopify?.webhooks) ? triggers.shopify.webhooks.map(String) : [];
        const other = Object.keys(triggers).filter((k) => !["api", "scheduler", "shopify"].includes(k) && triggers[k]);
        const timeoutMs = typeof opts.value?.timeoutMS === "number" ? opts.value.timeoutMS : null;
        const transactional = typeof opts.value?.transactional === "boolean" ? opts.value.transactional : model !== null;
        const at = { file, line: 1 };
        const key = model ? `${model}.${name}` : [...namespace, name].join("/");
        const entry = {
            name,
            model,
            namespace,
            at,
            triggers: { api: triggers.api !== false, schedules: scheduler.length, webhooks: webhooks.sort(), other: other.sort() },
            timeoutMs,
            transactional,
            optionsRead: opts.read,
        };
        actions.push(entry);
        const optsAt = { file, line: opts.line ?? 1 };
        if (namespace.length)
            out.push(finding("namespaced-action", `\`${namespace.join(".")}.${name}\``, [at]));
        if (other.some((k) => SIGN_IN_TRIGGER.test(k)))
            out.push(finding("non-shopify-auth", `\`${key}\` has a sign-in trigger (${other.filter((k) => SIGN_IN_TRIGGER.test(k)).join(", ")})`, [optsAt]));
        if (timeoutMs !== null && timeoutMs > KIT_MAX_TIMEOUT_MS)
            out.push(finding("timeout-over-max", `\`${key}\` has timeoutMS ${timeoutMs}`, [optsAt]));
        if (transactional && timeoutMs !== null && timeoutMs > KIT_TRANSACTION_MS) {
            out.push(finding("long-transaction", `\`${key}\` runs in a transaction with timeoutMS ${timeoutMs} (${Math.round(timeoutMs / 1000)} s)`, [optsAt]));
        }
        const schedLine = opts.text ? lineAt(text, text.indexOf(opts.text) + Math.max(0, opts.text.search(/\bscheduler\b/))) : 1;
        scheduler.forEach((t, i) => {
            const sat = { file, line: schedLine };
            try {
                const cron = gadgetTriggerToCron(t);
                schedules.push({ action: key, cron, timezone: "UTC", at: sat, source: { trigger: t } });
            }
            catch (error) {
                out.push(finding("schedule-unread", `\`${key}\` schedule ${i + 1}: ${error.message}`, [sat]));
            }
        });
    }
    actions.sort((a, b) => cmp(`${a.model ?? ""}/${a.namespace.join("/")}/${a.name}`, `${b.model ?? ""}/${b.namespace.join("/")}/${b.name}`));
    schedules.sort((a, b) => cmp(a.action, b.action) || cmp(a.cron, b.cron));
    return { actions, schedules };
}
function readOptions(text, file, out) {
    const lit = exportedLiteral(text, "options");
    if (!lit)
        return { value: {}, read: true, line: null, text: null };
    try {
        return { value: evaluateLiteral(lit.text, file) ?? {}, read: true, line: lit.line, text: lit.text };
    }
    catch (error) {
        const value = {};
        const timeout = /\btimeoutMS\s*:\s*([\d_]+)\s*[,}\n]/.exec(lit.text);
        if (timeout)
            value.timeoutMS = Number(timeout[1].replace(/_/g, ""));
        const tx = /\btransactional\s*:\s*(true|false)\b/.exec(lit.text);
        if (tx)
            value.transactional = tx[1] === "true";
        const triggers = {};
        const sub = (key) => {
            const m = new RegExp(`\\b${key}\\s*:\\s*`).exec(lit.text);
            if (!m)
                return undefined;
            const start = m.index + m[0].length;
            const end = matchingBracket(lit.text, start);
            if (end === -1)
                return undefined;
            try {
                return evaluateLiteral(lit.text.slice(start, end + 1), file);
            }
            catch {
                return undefined;
            }
        };
        const scheduler = sub("scheduler");
        if (scheduler)
            triggers.scheduler = scheduler;
        const shopify = sub("shopify");
        if (shopify)
            triggers.shopify = shopify;
        if (/\bapi\s*:\s*false\b/.test(lit.text))
            triggers.api = false;
        value.triggers = triggers;
        out.push(finding("options-unread", `${file}: ${error.message}`, [{ file, line: lit.line }]));
        return { value, read: false, line: lit.line, text: lit.text };
    }
}
function readRoutes(tree, out) {
    const routes = [];
    for (const file of tree.files) {
        if (!file.startsWith(ROUTES_DIR))
            continue;
        const rel = file.slice(ROUTES_DIR.length);
        const at = { file, line: 1 };
        let parsed;
        try {
            parsed = parseRouteFile(rel);
        }
        catch (error) {
            if (isDocPath(file))
                continue;
            out.push(finding("route-unread", error.message, [at]));
            continue;
        }
        if (parsed.kind === "ignore")
            continue;
        if (parsed.kind === "scope") {
            routes.push({ kind: "scope", methods: [], path: "/" + parsed.dir, at });
            continue;
        }
        const url = parsed.url;
        routes.push({ kind: "route", methods: [...parsed.methods].sort(), path: url, at });
        if (isReservedPath(url))
            out.push(finding("reserved-route", `${parsed.methods.join(",")} ${url}`, [at]));
    }
    return routes.sort((a, b) => cmp(a.path, b.path) || cmp(a.methods.join(","), b.methods.join(",")));
}
function filterModels(models) {
    const ported = models.filter((m) => !m.namespace.length && !DEFAULT_SKIP.includes(m.name));
    const scoped = ported.map((m) => {
        const link = (field, model) => ({ field, key: `${field}Id`, gadgetType: "belongsTo", notNull: false, references: { model } });
        const own = Object.entries(m.definition?.fields ?? {}).flatMap(([field, def]) => {
            const to = relationOf(def);
            return to?.kind === "belongsTo" ? [link(field, to.target)] : [];
        });
        const resource = m.definition?.storageKey.replace(/^DataModel-Shopify-/, "") ?? "";
        const shopify = m.definition?.shopify?.fields?.shop !== undefined || BUILTIN_FIELDS[resource]?.includes("shop");
        return { name: m.name, columns: shopify ? [...own, link("shop", SHOP_MODEL)] : own };
    });
    const scopes = scopeRules(scoped);
    return new Map(ported.map((m, i) => [m.name, m.definition ? { name: m.name, typename: typenameOf(m.name), scope: scopes.get(scoped[i]) } : null]));
}
function readPermissions(tree, models, out) {
    const known = filterModels(models);
    const file = PERMISSIONS_FILES.find((f) => tree.has(f));
    if (!file)
        return [];
    const text = tree.read(file) ?? "";
    const perms = readLiteral(text, "permissions", file, out);
    const roles = [];
    if (!perms || typeof perms.roles !== "object" || perms.roles === null)
        return roles;
    const rolesAt = Math.max(0, text.search(/\broles\s*:/));
    for (const [name, role] of Object.entries(perms.roles)) {
        if (!role || typeof role !== "object")
            continue;
        const roleIndex = indexOfKey(text, name, rolesAt);
        const at = { file, line: roleIndex === -1 ? 1 : lineAt(text, roleIndex) };
        const grants = [];
        const add = (access, model, action, grant, from) => {
            if (grant !== true && !(grant && typeof grant === "object"))
                return;
            let filter = null;
            if (grant !== true) {
                const path = typeof grant.filter === "string" ? String(grant.filter) : "";
                const filterFile = resolveFilter(tree, path);
                const on = model === null ? null : isUnportedSync(model, action) ? UNPORTED_SYNC : (known.get(model) ?? undefined);
                const source = filterFile ? (tree.read(filterFile) ?? "") : null;
                const scope = source === null ? "missing" : gellyScope(source, model, on);
                const shown = shownFilter(path);
                const why = source !== null && on !== undefined ? filterRefusal(source, on)?.reason : undefined;
                filter = { file: filterFile ?? (path ? shown : ""), scope };
                const served = model === null || (name === SHOP_SESSION_ROLE && (Boolean(on) || !DEFAULT_SKIP.includes(model)));
                if (scope !== "shop" && served) {
                    const line = lineAt(text, from === -1 ? 0 : from);
                    out.push(finding("filtered-grant", `role \`${shownName(name)}\`: ${access} ${model ? `\`${model}\`${action ? `.${shownName(action)}` : ""}` : `\`${shownName(action)}\``}, filter ${path ? `\`${shown}\`` : "(none named)"} (${scope === "missing" ? "the file is not in the tree: paths start at the App's folder" : scope === "customer" ? "limits rows to the signed-in customer" : `a filter that is not Shop scope${why ? `: ${why}` : ""}`})`, [{ file, line }, ...(filterFile ? [{ file: filterFile, line: 1 }] : [])]));
                }
            }
            grants.push({ access, model, action, filter });
        };
        for (const [model, g] of Object.entries((role.models ?? {}))) {
            if (!g || typeof g !== "object")
                continue;
            const mi = indexOfKey(text, model, roleIndex === -1 ? 0 : roleIndex);
            add("read", model, null, g.read, mi);
            for (const [action, grant] of Object.entries((g.actions ?? {})))
                add("run", model, action, grant, mi);
        }
        const ai = indexOfKey(text, "actions", roleIndex === -1 ? 0 : roleIndex);
        for (const [action, grant] of Object.entries((role.actions ?? {})))
            add("run", null, action, grant, ai);
        const d = role.default;
        roles.push({
            name,
            grants: grants.sort((a, b) => cmp(`${a.model ?? ""}/${a.action ?? ""}/${a.access}`, `${b.model ?? ""}/${b.action ?? ""}/${b.access}`)),
            defaults: d && typeof d === "object" ? { read: d.read === true, run: d.action === true } : null,
            at,
        });
    }
    return roles.sort((a, b) => cmp(a.name, b.name));
}
function resolveFilter(tree, path) {
    const file = posix.normalize(path || ".");
    return tree.has(file) ? file : null;
}
export function gellyScope(source, model, on) {
    const text = source.replace(/#[^\r\n]*/g, "");
    const guess = (name) => {
        const column = name === SHOP_MODEL ? "id" : (/\bwhere\s+(shopId|\w+ShopId)\b/.exec(text)?.[1] ?? "shopId");
        return { name, typename: typenameOf(name), scope: { scope: "shop", field: "shop", column, nullable: false } };
    };
    if (!filterRefusal(source, model === null ? null : (on ?? guess(model))))
        return "shop";
    return /\bwhere\s+\w+\s*==\s*\$session\.shopifyCustomerId\s*\]/.test(text) ? "customer" : "other";
}
const STOREFRONT_SCOPES = ["write_themes", "write_script_tags", "write_open_pixels"];
function networkAccessGap(config) {
    const declared = config?.network_access;
    const hosts = unique(hostLines(JSON.stringify(declared ?? {})).map((h) => h.host));
    if (hosts.length)
        return { kind: "source-host", hosts };
    return Array.isArray(declared?.allowed_sources) ? null : { kind: "undeclared" };
}
export function declaresNetworkAccess(text) {
    try {
        return networkAccessGap(parseToml(text)) === null;
    }
    catch {
        return false;
    }
}
function checkNetworkAccess(tree, configs, hasConfig, extensions, out) {
    const theme = extensions.find((e) => e.surface === "theme");
    if (!hasConfig && theme)
        out.push(finding("network-access", "The App uses a theme app extension, and there is no Shopify app config to declare `[network_access] allowed_sources` in", [theme.at]));
    for (const [file, config] of configs) {
        const gap = networkAccessGap(config);
        if (!gap)
            continue;
        const text = tree.read(file) ?? "";
        const scopes = [...splitScopes(config.access_scopes?.scopes), ...splitScopes(config.access_scopes?.optional_scopes)];
        const uses = [...(theme ? ["a theme app extension"] : []), ...(config.app_proxy ? ["an app proxy"] : []), ...STOREFRONT_SCOPES.filter((s) => scopes.includes(s)).map((s) => `the \`${s}\` scope`)];
        const table = ["[network_access]", "[app_proxy]", "[access_scopes]"].find((t) => text.includes(t) && (t !== "[access_scopes]" || STOREFRONT_SCOPES.some((s) => scopes.includes(s))));
        const at = { file, line: table ? lineOfText(text, table) : 1 };
        if (gap.kind === "source-host")
            out.push(finding("network-access", `\`[network_access]\` in \`${file}\` names the Source's host (${gap.hosts.join(", ")})`, [at]));
        else if (uses.length)
            out.push(finding("network-access", `The App uses ${uses.join(", ")}, and \`${file}\` has no \`[network_access] allowed_sources\``, [at]));
    }
}
function readShopify(tree, settings, actions, extensions, out) {
    const configFiles = tree.files.filter((f) => /(^|\/)shopify\.app(\.[^/]+)?\.toml$/.test(f));
    const rootConfigs = configFiles.filter((f) => !f.includes("/"));
    const others = new Map();
    for (const f of configFiles.filter((f) => f.includes("/")))
        others.set(f.slice(0, f.lastIndexOf("/")), f);
    for (const f of tree.files) {
        const m = /^(.+?)\/extensions\/[^/]+\/shopify\.extension\.toml$/.exec(f);
        if (m && !others.has(m[1]))
            others.set(m[1], f);
    }
    for (const [dir, f] of [...others].sort())
        out.push(finding("second-shopify-app", `\`${dir}/\``, [{ file: f, line: 1 }]));
    const shopifySettings = settings?.plugins?.connections?.shopify;
    const parsed = new Map();
    for (const f of rootConfigs) {
        const text = tree.read(f) ?? "";
        try {
            parsed.set(f, parseToml(text));
        }
        catch (error) {
            out.push(finding("unknown-config", `${f}: ${error.message}`, [{ file: f, line: 1 }]));
        }
        const hosts = hostLines(text);
        if (hosts.length)
            out.push(finding("config-host", unique(hosts.map((h) => h.host)).join(", "), hosts.map((h) => ({ file: f, line: h.line }))));
    }
    checkNetworkAccess(tree, parsed, rootConfigs.length > 0, extensions, out);
    if (!rootConfigs.length && !shopifySettings)
        return null;
    const primaryFile = parsed.has("shopify.app.toml") ? "shopify.app.toml" : [...parsed.keys()][0];
    const primary = primaryFile ? parsed.get(primaryFile) : undefined;
    const primaryText = primaryFile ? tree.read(primaryFile) ?? "" : "";
    if (parsed.size)
        out.push(finding("shopify-config", `${parsed.size} config${parsed.size === 1 ? "" : "s"}: ${[...parsed.keys()].join(", ")}`, [...parsed.keys()].map((file) => ({ file, line: 1 }))));
    const scopes = splitScopes(primary?.access_scopes?.scopes);
    const optionalScopes = splitScopes(primary?.access_scopes?.optional_scopes);
    const topics = [];
    const compliance = new Set();
    for (const sub of Array.isArray(primary?.webhooks?.subscriptions) ? primary.webhooks.subscriptions : []) {
        for (const t of Array.isArray(sub?.topics) ? sub.topics : [])
            topics.push({ topic: String(t), from: "config", at: { file: primaryFile, line: lineOfText(primaryText, `"${t}"`) } });
        for (const t of Array.isArray(sub?.compliance_topics) ? sub.compliance_topics : [])
            compliance.add(String(t));
    }
    for (const a of actions)
        for (const t of a.triggers.webhooks)
            topics.push({ topic: t, from: "action", at: a.at });
    topics.sort((a, b) => cmp(a.topic, b.topic) || cmp(a.from, b.from));
    let appProxy = null;
    if (primary?.app_proxy?.url) {
        const at = { file: primaryFile, line: lineOfText(primaryText, "[app_proxy]") };
        appProxy = { url: String(primary.app_proxy.url), subpath: primary.app_proxy.subpath ?? null, prefix: primary.app_proxy.prefix ?? null, at };
        SOURCE_HOST.lastIndex = 0;
        if (SOURCE_HOST.test(appProxy.url))
            out.push(finding("app-proxy-source", `\`${appProxy.url}\`${/\/api\/graphql\b/.test(appProxy.url) ? " (Gadget's GraphQL API)" : ""}`, [at]));
    }
    const customerAuthentication = shopifySettings?.customerAuthenticationEnabled === true;
    if (customerAuthentication)
        out.push(finding("customer-authentication", "settings.gadget.ts: `customerAuthenticationEnabled: true`", [{ file: "settings.gadget.ts", line: lineOfText(tree.read("settings.gadget.ts") ?? "", "customerAuthenticationEnabled") }]));
    return {
        apiVersion: typeof shopifySettings?.apiVersion === "string" ? shopifySettings.apiVersion : typeof primary?.webhooks?.api_version === "string" ? primary.webhooks.api_version : null,
        scopes,
        optionalScopes,
        webhookTopics: topics,
        complianceTopics: [...compliance].sort(),
        appProxy,
        configs: [...parsed].map(([file, c]) => ({
            file,
            name: typeof c?.name === "string" ? c.name : null,
            handle: typeof c?.handle === "string" ? c.handle : null,
            applicationUrl: typeof c?.application_url === "string" ? c.application_url : null,
            clientId: typeof c?.client_id === "string" ? c.client_id : null,
            embedded: typeof c?.embedded === "boolean" ? c.embedded : null,
        })),
        customerAuthentication,
    };
}
function splitScopes(v) {
    const list = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",") : [];
    return unique(list.map((s) => s.trim()).filter(Boolean)).sort();
}
export function protectedData(inv) {
    const topics = (inv.shopify?.webhookTopics ?? []).map((t) => t.topic).filter((t) => PROTECTED_TOPIC.test(t));
    const models = inv.models.filter((m) => m.kind === "shopify" && PROTECTED_MODEL.test(m.name)).map((m) => `model ${m.name}`);
    return [...unique(topics).sort(), ...models];
}
function readExtensions(tree, out) {
    const exts = [];
    const rootPkg = (readJson(tree, "package.json") ?? {});
    const rootScripts = Object.entries((rootPkg.scripts ?? {}));
    for (const file of tree.files) {
        const m = /^(extensions\/.+)\/shopify\.extension\.toml$/.exec(file);
        if (!m)
            continue;
        const dir = m[1];
        const text = tree.read(file) ?? "";
        let doc;
        try {
            doc = parseToml(text);
        }
        catch (error) {
            out.push(finding("unknown-config", `${file}: ${error.message}`, [{ file, line: 1 }]));
            continue;
        }
        const inDir = tree.files.filter((f) => f.startsWith(dir + "/"));
        const lockfiles = inDir.filter((f) => LOCKFILES.has(basename(f)) && f.split("/").length === dir.split("/").length + 1);
        const extPkg = readJson(tree, `${dir}/package.json`);
        const hasBuild = Boolean(extPkg?.scripts?.build) || inDir.some((f) => f.startsWith(`${dir}/src/`));
        const entries = Array.isArray(doc?.extensions) && doc.extensions.length ? doc.extensions : [doc];
        for (const e of entries) {
            const type = typeof e?.type === "string" ? e.type : typeof doc?.type === "string" ? doc.type : null;
            const targets = unique([
                ...(Array.isArray(e?.targeting) ? e.targeting.map((t) => t?.target).filter((t) => typeof t === "string") : []),
                ...(Array.isArray(e?.extension_points) ? e.extension_points.map((t) => (typeof t === "string" ? t : t?.target)).filter((t) => typeof t === "string") : []),
            ]).sort();
            const handle = typeof e?.handle === "string" ? e.handle : typeof doc?.handle === "string" ? doc.handle : null;
            const ext = {
                dir,
                handle,
                name: typeof e?.name === "string" ? e.name : typeof doc?.name === "string" ? doc.name : null,
                type,
                targets,
                surface: surfaceOf(type, targets),
                lockfiles,
                hasBuild,
                at: { file, line: handle ? lineOfText(text, handle) : 1 },
            };
            exts.push(ext);
            if (ext.surface === "customer-account")
                out.push(finding("customer-account-extension", `\`${handle ?? dir}\` (${targets.filter((t) => t.startsWith("customer-account.")).join(", ")})`, [ext.at]));
        }
        for (const lock of lockfiles.filter((f) => !/package-lock\.json$|npm-shrinkwrap\.json$/.test(f))) {
            out.push(finding("extension-lockfile", `\`${lock}\``, [{ file: lock, line: 1 }]));
        }
        const isTheme = entries.some((e) => surfaceOf(typeof e?.type === "string" ? e.type : doc?.type ?? null, []) === "theme");
        if (isTheme) {
            const missing = [];
            const names = [];
            for (const f of inDir.filter((x) => x.endsWith(".liquid"))) {
                const t = tree.read(f) ?? "";
                for (const am of t.matchAll(/["']([^"'{}\s]+)["']\s*\|\s*asset_url/g)) {
                    if (!tree.has(`${dir}/assets/${am[1]}`)) {
                        missing.push({ file: f, line: lineAt(t, am.index ?? 0) });
                        names.push(am[1]);
                    }
                }
            }
            if (missing.length)
                out.push(finding("extension-built-output", `\`${dir}\`: blocks load ${unique(names).map((n) => `\`assets/${n}\``).join(", ")}, which the repository does not hold`, missing));
            if (extPkg?.scripts?.build)
                out.push(finding("extension-built-output", `\`${dir}\` builds with \`${extPkg.scripts.build}\`; a theme extension deploys only what its folder holds`, [{ file: `${dir}/package.json`, line: lineOfText(tree.read(`${dir}/package.json`) ?? "", '"build"') }]));
        }
        for (const [script, cmd] of rootScripts) {
            if (typeof cmd === "string" && cmd.includes(dir + "/")) {
                out.push(finding("extension-built-output", `the App's \`${script}\` script writes into \`${dir}\`: \`${cmd}\``, [{ file: "package.json", line: lineOfText(tree.read("package.json") ?? "", `"${script}"`) }]));
            }
        }
    }
    return exts.sort((a, b) => cmp(a.dir, b.dir) || cmp(a.handle ?? "", b.handle ?? ""));
}
function surfaceOf(type, targets) {
    if (targets.some((t) => t.startsWith("customer-account.")))
        return "customer-account";
    if (type === "theme" || type === "theme_app_extension")
        return "theme";
    if (type === "function" || (type ?? "").endsWith("_function") || (type ?? "").startsWith("function"))
        return "function";
    if (type === "web_pixel_extension" || type === "web_pixel")
        return "web-pixel";
    if ((type ?? "").startsWith("flow_"))
        return "flow";
    if (targets.some((t) => t.startsWith("admin.")))
        return "admin";
    if (targets.some((t) => t.startsWith("purchase.") || t.startsWith("checkout.")))
        return "checkout";
    if (targets.some((t) => t.startsWith("pos.")))
        return "pos";
    if (type === "checkout_ui_extension")
        return "checkout";
    if (type === "admin_action" || type === "admin_block" || type === "admin_link")
        return "admin";
    if (type === "pos_ui_extension")
        return "pos";
    if (type === "customer_accounts_ui_extension")
        return "customer-account";
    return "other";
}
function readAdmin(tree, pkg) {
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    const has = (n) => Object.hasOwn(deps, n);
    const webFiles = tree.files.filter((f) => f.startsWith("web/"));
    const dir = webFiles.length ? "web" : tree.files.some((f) => f.startsWith("app/")) ? "app" : null;
    let framework;
    if (tree.files.some((f) => /^react-router\.config\.[cm]?[jt]s$/.test(f)) || has("@react-router/dev"))
        framework = "react-router";
    else if (Object.keys(deps).some((d) => d.startsWith("@remix-run/")))
        framework = "remix";
    else if (has("next"))
        framework = "next";
    else if (dir && (has("vite") || tree.files.some((f) => /^vite\.config\.[cm]?[jt]s$/.test(f))))
        framework = "vite-spa";
    else
        framework = dir ? "unknown" : "none";
    const router = framework === "vite-spa" ? (["react-router", "react-router-dom", "@tanstack/react-router", "wouter"].find(has) ?? null) : null;
    const ui = ["@shopify/polaris", "@shopify/app-bridge-react", "@shopify/polaris-web-components", "@shopify/ui-extensions-react"].filter(has).sort();
    const sourceClients = Object.keys(deps).filter((d) => d.startsWith("@gadgetinc/") || d.startsWith("@gadget-client/")).sort();
    return { framework, dir, router, ui, sourceClients };
}
function whereOf(file) {
    if (file.startsWith("web/") || file.startsWith("app/"))
        return "browser";
    if (file.startsWith("extensions/"))
        return "extension";
    if (file.startsWith("api/"))
        return "server";
    return "tooling";
}
function envKind(name) {
    if (/^(GADGET_|GGT_)/.test(name))
        return "source";
    if (PLATFORM_ENV.has(name) || /^(GLOW_|KIT_)/.test(name))
        return "platform";
    if (SECRET_NAME.test(name))
        return "secret";
    return "setting";
}
function scanCode(tree, actions, out) {
    const env = new Map();
    const note = (name, at, where, isSwitch) => {
        const e = env.get(name) ?? { at: [], where: new Set(), switchAt: 0 };
        if (!e.at.some((x) => x.file === at.file && x.line === at.line))
            e.at.push(at);
        e.where.add(where);
        if (isSwitch)
            e.switchAt++;
        env.set(name, e);
    };
    const longGlobals = actions.filter((a) => !a.model && a.timeoutMs !== null && a.timeoutMs > FRONT_DOOR_MS);
    const browserCalls = new Map();
    const hostsByFile = [];
    for (const file of tree.files) {
        if (isSecretFile(file) || isTestPath(file) || isDocPath(file) || LOCKFILES.has(basename(file)))
            continue;
        const isSource = SOURCE_FILE.test(file) && !file.endsWith(".d.ts");
        const isConfig = /(^|\/)shopify\.app(\.[^/]+)?\.toml$/.test(file);
        if (!isSource && !TEXT_FILE.test(file))
            continue;
        const raw = tree.read(file);
        if (raw === null)
            continue;
        const code = isSource ? stripComments(raw) : raw;
        if (isReadSource(file))
            for (const r of checkReadsSource(file, raw).unsized)
                out.push(finding("unsized-read", r.detail, [{ file, line: r.line }]));
        if (!isConfig) {
            const hosts = hostLines(code);
            if (hosts.length)
                hostsByFile.push({ file, hosts });
        }
        if (!isSource)
            continue;
        const where = whereOf(file);
        const lineOf = (i) => lineAt(code, i);
        const lines = code.split("\n");
        const isSwitchLine = (line) => /===|!==|==|!=|\?|\bif\s*\(|\bswitch\s*\(|\.includes\(|\.startsWith\(|&&|\|\|/.test(lines[line - 1] ?? "");
        for (const m of code.matchAll(/process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g))
            note(m[1], { file, line: lineOf(m.index) }, where, isSwitchLine(lineOf(m.index)));
        for (const m of code.matchAll(/process\.env\[\s*["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]\s*\]/g))
            note(m[1], { file, line: lineOf(m.index) }, where, isSwitchLine(lineOf(m.index)));
        for (const m of code.matchAll(/import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g)) {
            if (!VITE_BUILTINS.has(m[1]))
                note(m[1], { file, line: lineOf(m.index) }, where, isSwitchLine(lineOf(m.index)));
        }
        for (const m of code.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*process\.env\b/g)) {
            for (const part of m[1].split(",")) {
                const name = part.split(/[:=]/)[0].trim();
                if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
                    note(name, { file, line: lineOf(m.index) }, where, false);
            }
        }
        if (where === "server") {
            for (const m of code.matchAll(/\bconfig\.([A-Z][A-Z0-9_]+)\b/g))
                note(m[1], { file, line: lineOf(m.index) }, where, isSwitchLine(lineOf(m.index)));
        }
        const rawHooks = new Set();
        for (const m of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
            const names = m[1].split(",").map((n) => n.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim()).filter(Boolean);
            const mod = m[2];
            if (mod === "@gadgetinc/react" || mod === "urql" || mod.startsWith("@urql/"))
                for (const n of names)
                    if (n === "useQuery" || n === "useMutation")
                        rawHooks.add(n);
            if (mod === "gadget-server" || mod === "gadget-server/shopify") {
                const missing = names.filter((n) => !SHIM_EXPORTS.has(n));
                if (missing.length)
                    out.push(finding("source-import", `\`${missing.join("`, `")}\` from \`${mod}\``, [{ file, line: lineOf(m.index) }]));
            }
            else if (mod.startsWith("gadget-server/")) {
                out.push(finding("source-import", `\`${mod}\``, [{ file, line: lineOf(m.index) }]));
            }
        }
        for (const hook of rawHooks) {
            for (const m of code.matchAll(new RegExp(`\\b${hook}\\s*[<(]`, "g")))
                out.push(finding("raw-graphql", `\`${hook}\``, [{ file, line: lineOf(m.index) }]));
        }
        if (where === "browser" || where === "extension") {
            for (const m of code.matchAll(/\blive\s*:\s*true\b/g))
                out.push(finding("live-query", "`live: true`", [{ file, line: lineOf(m.index) }]));
        }
        for (const m of code.matchAll(/\.upsert\s*\(/g))
            out.push(finding("upsert", "`upsert(...)`", [{ file, line: lineOf(m.index) }]));
        for (const m of code.matchAll(/\b_atomics\b/g))
            out.push(finding("atomics", "`_atomics`", [{ file, line: lineOf(m.index) }]));
        if (where !== "browser") {
            for (const m of code.matchAll(/\b(api\.shopifySync\.\w+|globalShopifySync|abortSync|shopifySync)\s*\(/g))
                out.push(finding("shopify-sync", `\`${m[1]}(...)\``, [{ file, line: lineOf(m.index) }]));
            for (const m of code.matchAll(/\bshopify\.currentShop\b(?!Id)/g))
                out.push(finding("current-shop", "`connections.shopify.currentShop`", [{ file, line: lineOf(m.index) }]));
        }
        if (where === "browser") {
            for (const a of longGlobals) {
                const ref = ["api", ...a.namespace, a.name].join("\\.");
                for (const m of code.matchAll(new RegExp(`\\b${ref}\\b(?!\\.)`, "g"))) {
                    const before = code.slice(Math.max(0, m.index - 40), m.index);
                    if (/enqueue\s*\(\s*$/.test(before))
                        continue;
                    const list = browserCalls.get(a) ?? [];
                    list.push({ file, line: lineOf(m.index) });
                    browserCalls.set(a, list);
                }
            }
        }
    }
    for (const { file, hosts } of hostsByFile) {
        out.push(finding("source-host", unique(hosts.map((h) => h.host)).join(", "), hosts.map((h) => ({ file, line: h.line }))));
    }
    for (const [a, calls] of browserCalls) {
        out.push(finding("long-request", `\`${[...a.namespace, a.name].join(".")}\` (timeoutMS ${a.timeoutMs}) is awaited from the admin`, [a.at, ...calls]));
    }
    const entries = [...env]
        .map(([name, e]) => ({ name, kind: envKind(name), where: [...e.where].sort(), readBy: e.at.sort((a, b) => cmp(a.file, b.file) || a.line - b.line) }))
        .sort((a, b) => cmp(a.name, b.name));
    for (const e of entries) {
        if (e.kind !== "source")
            continue;
        const switches = env.get(e.name).switchAt;
        out.push(finding("source-env", `\`${e.name}\`${switches ? `, used as a switch in ${switches} place${switches === 1 ? "" : "s"}` : ""} (${e.readBy.length} read${e.readBy.length === 1 ? "" : "s"})`, e.readBy));
    }
    return entries;
}
function hostLines(text) {
    const out = [];
    SOURCE_HOST.lastIndex = 0;
    for (const m of text.matchAll(SOURCE_HOST))
        out.push({ host: m[0].toLowerCase(), line: lineAt(text, m.index ?? 0) });
    return out;
}
function checkPackages(tree, out) {
    for (const file of tree.files.filter((f) => basename(f) === "package.json" && !isTestPath(f))) {
        const pkg = readJson(tree, file);
        if (!pkg)
            continue;
        const text = tree.read(file) ?? "";
        for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
            for (const [name, spec] of Object.entries((pkg[field] ?? {}))) {
                const s = String(spec);
                const at = { file, line: lineOfText(text, `"${name}"`) };
                if (/^file:.*\.(tgz|tar\.gz)$/.test(s))
                    out.push(finding("vendored-tarball", `\`${name}\`: \`${s}\``, [at]));
                if (name === "gadget-server" || name.startsWith("@gadgetinc/") || name.startsWith("@gadget-client/") || /gadget-inc\/|(^|[:/])\.gadget\//.test(s)) {
                    out.push(finding("source-dependency", `\`${name}\`: \`${s}\``, [at]));
                }
            }
        }
    }
    for (const f of tree.files)
        if (/\.(tgz|tar\.gz)$/.test(f))
            out.push(finding("vendored-tarball", `\`${f}\``, [{ file: f, line: 1 }]));
}
function checkTree(tree, out) {
    for (const s of tree.symlinks) {
        const inside = !s.target.startsWith("/") && !posix.normalize(posix.join(posix.dirname(s.path), s.target)).startsWith("..");
        out.push(finding("symlink", inside ? `\`${s.path}\` → \`${s.target}\`` : `\`${s.path}\` → a path outside the repository`, [{ file: s.path, line: 1 }]));
    }
    for (const f of tree.files) {
        if (DEPLOYABLES.has(basename(f)) && !isTestPath(f) && !isDocPath(f))
            out.push(finding("other-deployable", `\`${f}\``, [{ file: f, line: 1 }]));
    }
}
function readJson(tree, file) {
    const text = tree.read(file);
    if (!text)
        return null;
    try {
        return JSON.parse(text);
    }
    catch {
        return null;
    }
}
function sourceSlug(tree, pkg, shopify) {
    const desc = typeof pkg.description === "string" ? /Gadget app ([a-z0-9-]+)/i.exec(pkg.description) : null;
    if (desc)
        return desc[1];
    const client = Object.keys({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }).find((d) => d.startsWith("@gadget-client/"));
    if (client)
        return client.slice("@gadget-client/".length);
    const url = shopify?.configs.map((c) => c.applicationUrl).find((u) => u && /\.gadget\.app/.test(u));
    const m = url ? /\/\/([a-z0-9-]+?)(?:--[a-z0-9-]+)?\.gadget\.app/.exec(url) : null;
    return m ? m[1] : null;
}
function packageManager(tree, pkg) {
    if (typeof pkg.packageManager === "string")
        return pkg.packageManager.split("+")[0];
    if (tree.has("yarn.lock"))
        return "yarn";
    if (tree.has("pnpm-lock.yaml"))
        return "pnpm";
    if (tree.has("package-lock.json"))
        return "npm";
    if (tree.has("bun.lockb") || tree.has("bun.lock"))
        return "bun";
    return null;
}
function nodeVersion(tree, pkg) {
    if (typeof pkg.engines?.node === "string")
        return pkg.engines.node;
    const nvmrc = tree.read(".nvmrc")?.trim();
    if (nvmrc)
        return nvmrc;
    const tv = /^nodejs\s+(\S+)/m.exec(tree.read(".tool-versions") ?? "");
    return tv ? tv[1] : null;
}
function indexOfKey(text, key, from = 0) {
    const re = new RegExp(`(^|[\\s{,])(["']?)${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\2\\s*:`, "gm");
    re.lastIndex = from;
    const m = re.exec(text);
    return m ? m.index + m[1].length : -1;
}
function lineOfKey(text, key, from = 0) {
    const i = indexOfKey(text, key, from);
    return i === -1 ? 1 : lineAt(text, i);
}
function lineOfText(text, needle) {
    const i = text.indexOf(needle);
    return i === -1 ? 1 : lineAt(text, i);
}
function basename(f) {
    return f.slice(f.lastIndexOf("/") + 1);
}
function stem(f) {
    return basename(f).replace(/\.[cm]?[jt]sx?$/, "");
}
function unique(xs) {
    return [...new Set(xs)];
}
function cmp(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}

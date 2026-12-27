import fs from "node:fs";
import path from "node:path";
import { parse } from "@babel/parser";
import { CasesError, HOOK_ONLY_OPTIONS, readCallOf, RECORD_OF_SHOP } from "./cases.js";
export const READ_HOOKS = {
    useFindMany: "findMany",
    useFindFirst: "findFirst",
    useFindOne: "findOne",
    useMaybeFindFirst: "maybeFindFirst",
    useMaybeFindOne: "maybeFindOne",
};
export const ACTION_HOOKS = ["useAction", "useGlobalAction", "useBulkAction", "useActionForm"];
const READ_METHOD_NAMES = new Set(Object.values(READ_HOOKS));
const OPTION_KEYS = new Set(["select", "filter", "sort", "search", "first", "last", "after", "before"]);
const HOOK_ONLY = new Set(HOOK_ONLY_OPTIONS);
const SOURCE = /\.(?:tsx?|jsx?|mts|cts|mjs|cjs)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".vite", "coverage", "__tests__", "__mocks__"]);
const TEST_FILE = /\.(?:test|spec|stories)\.[^.]+$|\.d\.[mc]?ts$/;
export const REASONS = {
    write: "a model action: it writes the record; compare never writes",
    globalAction: "a global action: compare never runs actions (whatever it calls, Shopify included)",
    globalShopify: "a global action that calls Shopify's Admin API: compare never calls Shopify",
    enqueue: "starts an action as a background job: compare never starts jobs",
    route: "a call to one of the App's own routes (api.fetch): not a model read",
    raw: "a raw GraphQL request (api.query / api.mutate): compare reads models only",
    shopifyFetch: "a direct call to Shopify's Admin API: compare never calls Shopify",
    session: "useGet reads a singleton (the current session), not a model's rows",
    handsApi: "hands api on: the reads it makes there happen where this scan cannot follow; write cases for them by hand",
};
const NOT_CHILDREN = new Set(["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments", "comments", "tokens", "range"]);
export function childrenOf(n) {
    const out = [];
    for (const [k, v] of Object.entries(n)) {
        if (NOT_CHILDREN.has(k) || !v || typeof v !== "object")
            continue;
        for (const c of Array.isArray(v) ? v : [v])
            if (c && typeof c === "object" && typeof c.type === "string")
                out.push(c);
    }
    return out.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}
export const WRAPPERS = new Set(["TSAsExpression", "TSSatisfiesExpression", "TSNonNullExpression", "TSTypeAssertion", "ParenthesizedExpression", "TypeCastExpression"]);
export function unwrap(n) {
    while (n && WRAPPERS.has(n.type))
        n = n.expression;
    return n;
}
export const isIdent = (n, name) => !!n && n.type === "Identifier" && (name === undefined || n.name === name);
export const isMember = (n) => !!n && (n.type === "MemberExpression" || n.type === "OptionalMemberExpression");
export const isCall = (n) => !!n && (n.type === "CallExpression" || n.type === "OptionalCallExpression");
const isFunction = (n) => /Function|ArrowFunction|ObjectMethod|ClassMethod/.test(n.type) && Array.isArray(n.params);
export function propName(m) {
    if (!m.computed && isIdent(m.property))
        return m.property.name;
    const p = unwrap(m.property);
    if (p?.type === "StringLiteral")
        return p.value;
    return null;
}
function apiPath(n, apiNames) {
    const names = [];
    let at = unwrap(n);
    while (isMember(at)) {
        const p = propName(at);
        if (p === null)
            return null;
        names.unshift(p);
        at = unwrap(at.object);
    }
    return isIdent(at) && apiNames.has(at.name) && names.length ? names : null;
}
const RUNTIME = Symbol("runtime");
const join = (base, key) => (base ? `${base}.${key}` : key);
export function lookup(name, scope) {
    for (let i = scope.ancestors.length - 1; i >= 0; i--) {
        const a = scope.ancestors[i];
        if (isFunction(a) && a.params.some((p) => paramNames(p).includes(name)))
            return null;
        const body = a.type === "Program" || a.type === "BlockStatement" || a.type === "StaticBlock" ? a.body : null;
        if (!body)
            continue;
        for (let s of body) {
            if (s.type === "ExportNamedDeclaration" && s.declaration)
                s = s.declaration;
            if (s.type !== "VariableDeclaration")
                continue;
            for (const d of s.declarations) {
                if (!(isIdent(d.id) && d.id.name === name))
                    continue;
                return s.kind === "const" && d.init ? { init: d.init, ancestors: scope.ancestors.slice(0, i + 1) } : null;
            }
        }
    }
    return null;
}
function paramNames(p) {
    if (isIdent(p))
        return [p.name];
    if (p.type === "AssignmentPattern")
        return paramNames(p.left);
    if (p.type === "RestElement")
        return paramNames(p.argument);
    if (p.type === "TSParameterProperty")
        return paramNames(p.parameter);
    if (p.type === "ObjectPattern")
        return p.properties.flatMap((q) => paramNames((q.type === "RestElement" ? q.argument : q.value)));
    if (p.type === "ArrayPattern")
        return p.elements.flatMap((e) => (e ? paramNames(e) : []));
    return [];
}
function readValue(node, scope, at, seen = new Set()) {
    const n = unwrap(node);
    if (!n)
        return RUNTIME;
    switch (n.type) {
        case "StringLiteral":
        case "NumericLiteral":
        case "BooleanLiteral":
            return { value: n.value, computed: [] };
        case "NullLiteral":
            return { value: null, computed: [] };
        case "TemplateLiteral":
            return n.expressions.length === 0 ? { value: n.quasis[0].value.cooked, computed: [] } : RUNTIME;
        case "UnaryExpression": {
            if (n.operator !== "-" && n.operator !== "+")
                return RUNTIME;
            const v = readValue(n.argument, scope, at, seen);
            return v !== RUNTIME && typeof v.value === "number" ? { value: n.operator === "-" ? -v.value : v.value, computed: [] } : RUNTIME;
        }
        case "Identifier": {
            if (n.name === "undefined")
                return { value: undefined, computed: [] };
            const found = lookup(n.name, scope);
            if (!found || seen.has(found.init))
                return RUNTIME;
            return readValue(found.init, { ...scope, ancestors: found.ancestors }, at, new Set([...seen, found.init]));
        }
        case "MemberExpression": {
            const key = propName(n);
            if (key === null || n.optional)
                return RUNTIME;
            const obj = readValue(n.object, scope, at, seen);
            if (obj === RUNTIME || !obj.value || typeof obj.value !== "object" || Array.isArray(obj.value) || obj.computed.length)
                return RUNTIME;
            if (!Object.hasOwn(obj.value, key))
                return RUNTIME;
            return { value: obj.value[key], computed: [] };
        }
        case "ArrayExpression": {
            const out = [];
            for (const e of n.elements) {
                if (!e || e.type === "SpreadElement")
                    return RUNTIME;
                const v = readValue(e, scope, at, seen);
                if (v === RUNTIME || v.computed.length)
                    return RUNTIME;
                out.push(v.value);
            }
            return { value: out, computed: [] };
        }
        case "ObjectExpression": {
            const out = {};
            const computed = [];
            for (const p of n.properties) {
                if (p.type === "SpreadElement") {
                    const v = readValue(p.argument, scope, at, seen);
                    if (v !== RUNTIME && v.value && typeof v.value === "object" && !Array.isArray(v.value)) {
                        Object.assign(out, v.value);
                        computed.push(...v.computed);
                    }
                    else
                        computed.push(join(at, `...${scope.text(p.argument)}`));
                    continue;
                }
                const k = p.computed ? unwrap(p.key) : p.key;
                const key = isIdent(k) && !p.computed ? k.name : k?.type === "StringLiteral" || k?.type === "NumericLiteral" ? String(k.value) : null;
                if (key === null) {
                    computed.push(join(at, `[${scope.text(p.key)}]`));
                    continue;
                }
                if (p.type !== "ObjectProperty") {
                    computed.push(join(at, key));
                    continue;
                }
                const v = readValue(p.value, scope, join(at, key), seen);
                if (v === RUNTIME) {
                    computed.push(join(at, key));
                    delete out[key];
                    continue;
                }
                const emptied = v.computed.length > 0 && !!v.value && typeof v.value === "object" && !Array.isArray(v.value) && Object.keys(v.value).length === 0;
                if (v.value === undefined || emptied)
                    delete out[key];
                else
                    out[key] = v.value;
                computed.push(...v.computed);
            }
            return { value: out, computed };
        }
        default:
            return RUNTIME;
    }
}
function sourceFiles(dir, rel = "") {
    const out = [];
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) {
            if (!SKIP_DIRS.has(e.name) && !e.name.startsWith("."))
                out.push(...sourceFiles(dir, r));
        }
        else if (e.isFile() && SOURCE.test(e.name) && !TEST_FILE.test(e.name))
            out.push(r);
    }
    return out;
}
export function pluginsFor(file) {
    if (/\.[mc]?ts$/.test(file))
        return ["typescript"];
    if (/\.tsx$/.test(file))
        return ["typescript", "jsx"];
    return ["jsx"];
}
export function oneLine(s, max = 100) {
    const t = s.replace(/\s+/g, " ").replace(/\(\s/g, "(").replace(/\s\)/g, ")").replace(/ \./g, ".").trim();
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
const SHOPIFY_CLIENT = /connections\.shopify\.(?:current|forShop|forShopId|forShopDomain)\b|\.graphql\s*\(|\bshopify\.rest\b/;
function shopifyActions(dir) {
    const cache = new Map();
    return (name) => {
        if (!dir)
            return false;
        if (!cache.has(name)) {
            const file = ["ts", "tsx", "js", "jsx", "mts", "mjs"].map((x) => path.join(dir, `${name}.${x}`)).find((f) => fs.existsSync(f));
            const text = file ? fs.readFileSync(file, "utf8") : "";
            cache.set(name, SHOPIFY_CLIENT.test(text));
        }
        return cache.get(name);
    };
}
function addApiAliases(program, apiNames) {
    const isApi = (n) => {
        const u = unwrap(n);
        if (isIdent(u))
            return apiNames.has(u.name);
        return u?.type === "LogicalExpression" && (u.operator === "||" || u.operator === "??") && (isApi(u.left) || isApi(u.right));
    };
    const renamed = [];
    const pattern = (p) => {
        if (p?.type !== "ObjectPattern")
            return;
        for (const q of p.properties) {
            if (q.type !== "ObjectProperty" || q.computed || !(isIdent(q.key, "api") || q.key.value === "api"))
                continue;
            let v = q.value;
            if (v.type === "AssignmentPattern")
                v = v.left;
            if (isIdent(v))
                renamed.push(v.name);
        }
    };
    const inits = [];
    const walk = (n) => {
        if (n.type === "VariableDeclarator") {
            if (isIdent(n.id) && n.init)
                inits.push([n.id.name, n.init]);
            pattern(n.id);
        }
        if (isFunction(n))
            for (const p of n.params)
                pattern(p.type === "AssignmentPattern" ? p.left : p);
        for (const c of childrenOf(n))
            walk(c);
    };
    walk(program);
    for (const r of renamed)
        apiNames.add(r);
    for (let grew = true; grew;) {
        grew = false;
        for (const [name, init] of inits)
            if (!apiNames.has(name) && isApi(init))
                (apiNames.add(name), (grew = true));
    }
}
export function scanAdmin(webDir, options = {}) {
    const root = path.resolve(webDir);
    if (!fs.statSync(root).isDirectory())
        throw new CasesError(`${webDir} is not a directory`);
    const prefix = (options.sitePrefix ?? path.basename(root)).replace(/\\/g, "/").replace(/\/+$/, "");
    const actionsDir = options.actionsDir === undefined ? path.join(root, "..", "api", "actions") : options.actionsDir;
    const callsShopify = shopifyActions(actionsDir && fs.existsSync(actionsDir) ? actionsDir : null);
    const result = { cases: [], skipped: [], couldNotRead: [], files: [] };
    const order = new Map();
    for (const rel of sourceFiles(root)) {
        result.files.push(rel);
        const file = `${prefix ? `${prefix}/` : ""}${rel}`;
        const text = fs.readFileSync(path.join(root, rel), "utf8");
        let program;
        try {
            const ast = parse(text, { sourceType: "module", plugins: pluginsFor(rel), errorRecovery: true });
            program = ast.program;
            for (const e of ast.errors ?? [])
                push(result.couldNotRead, { site: `${file}:${e.loc?.line ?? 1}`, call: "(the file)", reason: `does not parse cleanly (${e.message}): calls near here may be missing` }, [file, e.loc?.line ?? 1, 0]);
        }
        catch (error) {
            const line = error.loc?.line ?? 1;
            push(result.couldNotRead, { site: `${file}:${line}`, call: "(the file)", reason: `does not parse (${error.message}): none of its calls were read` }, [file, line, 0]);
            continue;
        }
        const textOf = (n) => text.slice(n.start ?? 0, n.end ?? 0);
        const apiNames = new Set(["api"]);
        for (const s of program.body) {
            if (s.type !== "ImportDeclaration")
                continue;
            for (const sp of s.specifiers)
                if (sp.type === "ImportSpecifier" && (sp.imported.name ?? sp.imported.value) === "api")
                    apiNames.add(sp.local.name);
        }
        addApiAliases(program, apiNames);
        const where = (n) => [n.loc?.start.line ?? 1, n.loc?.start.column ?? 0];
        const siteOf = (n) => `${file}:${where(n)[0]}`;
        const sortKey = (n) => [file, ...where(n)];
        const skip = (n, call, reason) => push(result.skipped, { site: siteOf(n), call: oneLine(call), reason }, sortKey(n));
        const unread = (n, call, reason) => push(result.couldNotRead, { site: siteOf(n), call: oneLine(call), reason }, sortKey(n));
        const actionReason = (names) => {
            if (names.length === 1) {
                const [name] = names;
                if (name === "enqueue")
                    return REASONS.enqueue;
                if (name === "fetch")
                    return REASONS.route;
                if (name === "query" || name === "mutate")
                    return REASONS.raw;
                return callsShopify(name) ? REASONS.globalShopify : REASONS.globalAction;
            }
            return REASONS.write;
        };
        const read = (call, method, modelNode, idNode, optsNode, ancestors, callText) => {
            const scope = { ancestors, text: textOf };
            const names = apiPath(modelNode, apiNames);
            if (!names)
                return unread(call, callText, "the model is not written as api.<model>: write this case by hand");
            if (names.length !== 1)
                return unread(call, callText, `api.${names.join(".")} is a namespaced model, which compare cannot name: write this case by hand`);
            const model = names[0];
            const byId = method === "findOne" || method === "maybeFindOne";
            let id = RECORD_OF_SHOP;
            if (byId) {
                const v = readValue(idNode, scope, "id");
                if (v !== RUNTIME && (typeof v.value === "number" || (typeof v.value === "string" && /^\d{1,20}$/.test(v.value))))
                    id = String(v.value);
            }
            if (!optsNode)
                return unread(call, callText, "names no select: compare never reads a model's whole default selection; write the case by hand with a select");
            const opts = readValue(optsNode, scope, "");
            if (opts === RUNTIME || !opts.value || typeof opts.value !== "object" || Array.isArray(opts.value))
                return unread(call, callText, `its options are built at run time (${oneLine(textOf(optsNode), 60)}): write the case by hand`);
            const written = opts.value;
            const computed = opts.computed.filter((p) => !HOOK_ONLY.has(p.split(".")[0]));
            const kept = {};
            for (const [k, v] of Object.entries(written)) {
                if (OPTION_KEYS.has(k) || HOOK_ONLY.has(k))
                    kept[k] = v;
                else
                    computed.push(k);
            }
            const inSelect = computed.filter((p) => p === "select" || p.startsWith("select."));
            if (inSelect.length)
                return unread(call, callText, `${"select" in kept ? "part of its select" : "its select"} is built at run time (${inSelect.join(", ")}): write the case by hand`);
            if (!("select" in kept))
                return unread(call, callText, "names no select: compare never reads a model's whole default selection; write the case by hand with a select");
            const c = { site: siteOf(call), model, method, args: byId ? [id, kept] : [kept], ...(computed.length ? { computed } : {}) };
            try {
                readCallOf(c);
            }
            catch (error) {
                return unread(call, callText, `not a case compare can run: ${error.message.replace(`${c.site}: `, "")}`);
            }
            push(result.cases, c, sortKey(call));
            if (computed.length) {
                const spread = computed.some((p) => p.startsWith("..."));
                unread(call, callText, `written as a case without what is built at run time (${computed.join(", ")})${spread ? "; a spread may also replace an option written before it" : ""}: check compare asking without it is still the same question, or write the case by hand`);
            }
        };
        const visit = (n, ancestors) => {
            if (isCall(n))
                onCall(n, ancestors);
            if (n.type === "JSXAttribute" && n.value?.type === "JSXExpressionContainer") {
                const v = unwrap(n.value.expression);
                const el = ancestors[ancestors.length - 1];
                const tag = el?.type === "JSXOpeningElement" ? textOf(el.name) : "?";
                if (isIdent(v) && apiNames.has(v.name) && !/(^|\.)Provider$/.test(tag))
                    skip(n, `<${tag} ${textOf(n)}>`, REASONS.handsApi);
            }
            const next = [...ancestors, n];
            for (const c of childrenOf(n))
                visit(c, next);
        };
        const onCall = (call, ancestors) => {
            const callee = unwrap(call.callee);
            const args = call.arguments ?? [];
            const hook = isIdent(callee) ? callee.name : null;
            const callText = textOf(call);
            if (hook && READ_HOOKS[hook]) {
                const method = READ_HOOKS[hook];
                const byId = method === "findOne" || method === "maybeFindOne";
                return read(call, method, args[0], byId ? args[1] : undefined, byId ? args[2] : args[1], ancestors, callText);
            }
            if (hook && ACTION_HOOKS.includes(hook)) {
                const names = apiPath(args[0], apiNames);
                if (!names)
                    return unread(call, callText, `${hook} of an action not written as api.<action>: write its skipped entry, and any read its findBy makes, by hand`);
                skip(call, `${hook}(${textOf(unwrap(args[0]))})`, actionReason(names));
                if (hook === "useActionForm" && names.length === 2 && args[1]) {
                    const opts = unwrap(args[1]);
                    const findBy = opts?.type === "ObjectExpression" ? opts.properties.find((p) => p.type === "ObjectProperty" && propName({ type: "x", property: p.key, computed: p.computed }) === "findBy") : undefined;
                    if (findBy) {
                        const formOpts = { ...opts, properties: opts.properties.filter((p) => p.type !== "ObjectProperty" || ["select"].includes(propName({ type: "x", property: p.key, computed: p.computed }) ?? "")) };
                        const model = unwrap(args[0]).object;
                        read(call, "findOne", model, findBy.value, formOpts, ancestors, `${callText} (its findBy load)`);
                    }
                }
                return;
            }
            if (hook === "useGet") {
                return skip(call, `useGet(${args[0] ? textOf(args[0]) : ""})`, REASONS.session);
            }
            if (hook && /^use(FindBy|List|Table)$/.test(hook)) {
                return unread(call, callText, `${hook} builds its read inside the hook: write the case by hand`);
            }
            if (hook === "fetch") {
                const url = readValue(args[0], { ancestors, text: textOf }, "");
                if (url !== RUNTIME && typeof url.value === "string" && url.value.startsWith("shopify:"))
                    return skip(call, `fetch(${JSON.stringify(url.value)})`, REASONS.shopifyFetch);
            }
            const names = apiPath(callee, apiNames);
            if (names) {
                const method = names[names.length - 1];
                if (names.length >= 2 && READ_METHOD_NAMES.has(method)) {
                    const byId = method === "findOne" || method === "maybeFindOne";
                    const modelNode = callee.object;
                    return read(call, method, modelNode, byId ? args[0] : undefined, byId ? args[1] : args[0], ancestors, callText);
                }
                if (names.length >= 2 && /^(findBy|findMany|findFirst|findOne|maybeFind)/.test(method))
                    return unread(call, callText, `api.${names.join(".")} reads by a field: compare reads with findMany, findFirst, findOne, maybeFindFirst or maybeFindOne; write it as a findFirst with a filter by hand`);
                return skip(call, textOf(callee), actionReason(names));
            }
            const name = oneLine(textOf(callee), 60);
            for (const a of args) {
                const u = unwrap(a);
                const passed = apiPath(u, apiNames);
                if (passed && u) {
                    if (READ_METHOD_NAMES.has(passed[passed.length - 1]))
                        unread(call, `${name}(${textOf(u)})`, `hands the read api.${passed.join(".")} to ${name}: write the case by hand`);
                    else
                        skip(call, `${name}(${textOf(u)})`, actionReason(passed));
                }
            }
            if (args.some((a) => handsApi(a)))
                skip(call, `${name}(${args.map((a) => (handsApi(a) ? oneLine(textOf(a), 60) : "…")).join(", ")})`, REASONS.handsApi);
        };
        const handsApi = (a) => {
            const u = unwrap(a);
            if (isIdent(u))
                return apiNames.has(u.name);
            if (u?.type === "ObjectExpression")
                return u.properties.some((p) => p.type === "ObjectProperty" && isIdent(unwrap(p.value)) && apiNames.has(unwrap(p.value).name));
            return false;
        };
        visit(program, []);
    }
    function push(list, item, key) {
        order.set(item, key);
        list.push(item);
    }
    const byPlace = (a, b) => {
        const [fa, la, ca] = order.get(a);
        const [fb, lb, cb] = order.get(b);
        return fa < fb ? -1 : fa > fb ? 1 : la - lb || ca - cb;
    };
    result.cases.sort(byPlace);
    result.skipped.sort(byPlace);
    result.couldNotRead.sort(byPlace);
    const counts = new Map();
    for (const c of result.cases)
        counts.set(c.site, (counts.get(c.site) ?? 0) + 1);
    for (const c of result.cases)
        if (counts.get(c.site) > 1)
            c.site = `${c.site}:${order.get(c)[2] + 1}`;
    return result;
}

import { parse } from "@babel/parser";
import { isTestPath, readTree, SOURCE_FILE } from "../assess/tree.js";
import { childrenOf, isCall, isIdent, isMember, lookup, oneLine, pluginsFor, propName, unwrap, WRAPPERS } from "../compare/scan.js";
export function isReadSource(file) {
    return SOURCE_FILE.test(file) && !isTestPath(file) && !/\.d\.[cm]?ts$/.test(file) && !/\.stories\.[^/]+$/.test(file);
}
const MARK = /\bcheck-reads-ok\b:?[ \t]*(.*)/;
const isUnread = (s) => typeof s === "object";
const TOP_SIZE = ["first", "last"];
const NESTED_SIZE = ["first"];
const MAX_DEPTH = 20;
export function checkReadsSource(file, text) {
    const out = { unsized: [], unchecked: [], marked: [] };
    let program;
    let comments;
    try {
        const ast = parse(text, { sourceType: "module", plugins: pluginsFor(file), errorRecovery: true });
        program = ast.program;
        comments = (ast.comments ?? []);
        const error = ast.errors?.[0];
        if (error)
            out.unchecked.push({ file, line: error.loc?.line ?? 1, detail: `the file does not parse cleanly (${error.message}): reads near here may be missing` });
    }
    catch (error) {
        const line = error.loc?.line ?? 1;
        out.unchecked.push({ file, line, detail: `the file does not parse (${error.message}): none of its reads were checked` });
        return out;
    }
    const textOf = (n) => oneLine(text.slice(n.start ?? 0, n.end ?? 0), 60);
    const lineOf = (n) => n.loc?.start.line ?? 1;
    const marks = marksOf(comments);
    const hooks = hookNames(program);
    const changed = changedNames(program);
    const resolve = (node, scope, depth = 0) => {
        const n = unwrap(node);
        if (!n || depth > MAX_DEPTH)
            return null;
        if (isIdent(n) && n.name !== "undefined") {
            const found = changed.has(n.name) ? null : lookup(n.name, scope);
            return found && resolve(found.init, { ...scope, ancestors: found.ancestors }, depth + 1);
        }
        if (isMember(n)) {
            const key = propName(n);
            const object = key === null ? null : resolve(n.object, scope, depth + 1);
            if (object?.node.type !== "ObjectExpression")
                return null;
            for (const p of [...object.node.properties].reverse()) {
                if (p.type !== "ObjectProperty" || keyOf(p) === null)
                    return null;
                if (keyOf(p) === key)
                    return resolve(p.value, object.scope, depth + 1);
            }
            return null;
        }
        return { node: n, scope };
    };
    const sizeIn = (node, scope, keys) => {
        if (!node)
            return "no";
        const sizes = outcomesOf(node, scope, keys).map((o) => (o.includes("yes") ? "yes" : (o.find((e) => typeof e === "object") ?? "no")));
        return sizes.find(isUnread) ?? (sizes.every((x) => x === sizes[0]) ? sizes[0] : { unread: `\`${textOf(node)}\` states a size only some of the time` });
    };
    const outcomesOf = (node, scope, keys, depth = 0) => {
        const all = (e) => keys.map(() => e);
        const unread = [all({ unread: `\`${textOf(node)}\` is built at run time` })];
        const at = depth > MAX_DEPTH ? null : resolve(node, scope);
        if (!at)
            return unread;
        const n = at.node;
        const inside = (x) => outcomesOf(x, at.scope, keys, depth + 1);
        if (isNothing(n))
            return [all("keep")];
        if (n.type === "ConditionalExpression")
            return distinct([...inside(n.consequent), ...inside(n.alternate)]);
        if (n.type === "LogicalExpression")
            return distinct([...(n.operator === "&&" ? [all("keep")] : inside(n.left)), ...inside(n.right)]);
        if (n.type !== "ObjectExpression")
            return unread;
        let before = [all("keep")];
        for (const p of n.properties) {
            let next;
            const key = keyOf(p);
            if (p.type === "SpreadElement")
                next = inside(p.argument);
            else if (key === null)
                next = [all({ unread: `the key \`[${textOf(p.key)}]\` is built at run time` })];
            else if (!keys.includes(key))
                continue;
            else
                next = (p.type === "ObjectProperty" ? valuesOf(p.value, at.scope) : ["yes"]).map((v) => keys.map((k) => (k === key ? v : "keep")));
            before = distinct(before.flatMap((a) => next.map((b) => b.map((e, i) => (e === "keep" ? a[i] : e)))));
        }
        return before;
    };
    const valuesOf = (node, scope) => {
        const n = resolve(node, scope)?.node;
        if (!n)
            return ["yes"];
        if (isNothing(n))
            return ["no"];
        if (n.type === "ConditionalExpression" && [n.consequent, n.alternate].some((x) => isNothing(unwrap(x))))
            return ["yes", "no"];
        return ["yes"];
    };
    const note = (size, from, to, unsized, what) => {
        if (size === "yes")
            return;
        const mark = marks.find((m) => m.end >= from - 1 && m.start <= to);
        if (mark?.reason)
            return void out.marked.push({ file, line: to, detail: mark.reason });
        const noReason = mark ? " (its check-reads-ok mark gives no reason, so it does not count)" : "";
        if (isUnread(size))
            out.unchecked.push({ file, line: to, detail: `${what}: ${size.unread}${noReason}` });
        else
            out.unsized.push({ file, line: to, detail: `${unsized}${noReason}` });
    };
    const readCall = (call, what, options, args, scope, line) => {
        const spread = args.find((a) => a.type === "SpreadElement");
        const size = spread ? { unread: `its arguments are spread (\`${textOf(spread)}\`)` } : sizeIn(options, scope, TOP_SIZE);
        note(size, lineOf(call), line, `${what} states no size, so it returns 50 rows at most: say how many with \`first\`, or read every page`, what);
    };
    const visit = (n, ancestors) => {
        const scope = { ancestors, text: textOf };
        if (isCall(n)) {
            const callee = unwrap(n.callee);
            const args = n.arguments ?? [];
            if (isIdent(callee) && hooks.has(callee.name))
                readCall(n, `useFindMany(${args[0] ? textOf(args[0]) : ""})`, args[1], args, scope, lineOf(n));
            else if (isIdent(callee, "findMany"))
                readCall(n, "findMany", args[0], args, scope, lineOf(n));
            else if (isFindMany(callee))
                readCall(n, textOf(callee), args[0], args, scope, lineOf(callee.property));
        }
        else if (isFindMany(n) && !isUsedInPlace(n, ancestors)) {
            const line = lineOf(n.property);
            note({ unread: "is handed on, so its options are written elsewhere" }, lineOf(n), line, "", textOf(n));
        }
        else if (n.type === "ObjectExpression")
            nestedList(n, scope);
        const next = [...ancestors, n];
        for (const c of childrenOf(n))
            visit(c, next);
    };
    const nestedList = (n, scope) => {
        const properties = n.properties;
        const edges = properties.find((p) => p.type === "ObjectProperty" && keyOf(p) === "edges");
        if (!edges)
            return;
        const value = resolve(edges.value, scope);
        if (value) {
            if (value.node.type !== "ObjectExpression")
                return;
            const inner = value.node.properties;
            if (!inner.some((p) => p.type === "SpreadElement" || ["node", "cursor"].includes(keyOf(p) ?? "")))
                return;
        }
        const owner = scope.ancestors.at(-1);
        const field = owner?.type === "ObjectProperty" ? keyOf(owner) : null;
        const what = field ? `the nested list \`${field}\`` : "a nested list";
        const [from, to] = [lineOf(owner?.type === "ObjectProperty" ? owner : n), lineOf(edges)];
        if (!value)
            return note({ unread: `\`${textOf(edges.value)}\` is built at run time` }, from, to, "", what);
        let size = "no";
        for (const p of properties) {
            if (p.type === "SpreadElement") {
                const from = resolve(p.argument, scope)?.node;
                const known = from?.type === "ObjectExpression" && from.properties.every((q) => q.type === "ObjectProperty" && !isArgsKey(q) && keyOf(q) !== null);
                if (!known)
                    size = { unread: `\`...${textOf(p.argument)}\` may change its size` };
            }
            else if (isArgsKey(p))
                size = p.type === "ObjectProperty" ? sizeIn(p.value, scope, NESTED_SIZE) : "yes";
            else if (keyOf(p) === null)
                size = { unread: `the key \`[${textOf(p.key)}]\` is built at run time` };
        }
        const beside = properties.some((p) => p.type === "ObjectProperty" && keyOf(p) === "first");
        const unsized = beside
            ? `${what} has its \`first\` beside \`edges\`, where nothing reads it, so it returns 50 rows at most for each parent: write \`[api.$args]: { first: … }\``
            : `${what} states no size, so it returns 50 rows at most for each parent: add \`[api.$args]: { first: … }\``;
        note(size, from, to, unsized, what);
    };
    visit(program, []);
    for (const list of [out.unsized, out.unchecked, out.marked])
        list.sort((a, b) => a.line - b.line);
    return out;
}
function keyOf(p) {
    if (!p.key)
        return null;
    const k = p.key;
    return !p.computed && isIdent(k) ? k.name : k.type === "StringLiteral" ? k.value : null;
}
function isArgsKey(p) {
    if (keyOf(p) === "$args")
        return true;
    const k = p.computed ? unwrap(p.key) : null;
    return (isMember(k) && propName(k) === "$args") || isIdent(k, "FIELD_ARGS") || isIdent(k, "FIELD_ARGS_KEY");
}
const isNothing = (n) => isIdent(n, "undefined") || n.type === "NullLiteral" || (n.type === "BooleanLiteral" && n.value === false);
function distinct(outcomes) {
    const kinds = new Map();
    for (const o of outcomes) {
        const kind = o.map((e) => (typeof e === "object" ? "unread" : e)).join();
        if (!kinds.has(kind))
            kinds.set(kind, o);
    }
    return [...kinds.values()];
}
function isFindMany(n) {
    if (!isMember(n) || propName(n) !== "findMany")
        return false;
    for (let at = unwrap(n.object); isMember(at); at = unwrap(at.object))
        if (propName(at) === "query")
            return false;
    return true;
}
function isUsedInPlace(n, ancestors) {
    let child = n;
    let i = ancestors.length - 1;
    while (i >= 0 && WRAPPERS.has(ancestors[i].type))
        child = ancestors[i--];
    const parent = ancestors[i];
    if (!parent)
        return false;
    return (isCall(parent) && parent.callee === child) || (parent.type === "AssignmentExpression" && parent.left === child) || (parent.type === "UnaryExpression" && parent.operator === "typeof");
}
function hookNames(program) {
    const names = new Set(["useFindMany"]);
    for (const s of program.body) {
        if (s.type !== "ImportDeclaration")
            continue;
        for (const sp of s.specifiers)
            if (sp.type === "ImportSpecifier" && (sp.imported.name ?? sp.imported.value) === "useFindMany")
                names.add(sp.local.name);
    }
    return names;
}
function changedNames(program) {
    const names = new Set();
    const rootOf = (n) => {
        let at = unwrap(n);
        while (isMember(at))
            at = unwrap(at.object);
        if (isIdent(at))
            names.add(at.name);
    };
    const walk = (n) => {
        if (n.type === "AssignmentExpression" && isMember(unwrap(n.left)))
            rootOf(n.left);
        if (n.type === "UnaryExpression" && n.operator === "delete")
            rootOf(n.argument);
        if (isCall(n)) {
            const callee = unwrap(n.callee);
            if (isMember(callee) && propName(callee) === "assign" && isIdent(callee.object, "Object"))
                rootOf(n.arguments[0]);
        }
        for (const c of childrenOf(n))
            walk(c);
    };
    walk(program);
    return names;
}
function marksOf(comments) {
    const out = [];
    comments.forEach((c, i) => {
        const m = MARK.exec(c.value);
        if (!m)
            return;
        const start = c.loc.start.line;
        let end = c.loc.end.line;
        for (let next = comments[i + 1], j = i + 1; c.type === "CommentLine" && next?.type === "CommentLine" && next.loc.start.line === end + 1 && next.loc.start.column === c.loc.start.column; next = comments[++j])
            end++;
        out.push({ start, end, reason: m[1].replace(/\*+\s*$/, "").trim() });
    });
    return out;
}
export function checkReadsTree(tree) {
    const report = { unsized: [], unchecked: [], marked: [], files: 0 };
    for (const file of tree.files) {
        if (!isReadSource(file))
            continue;
        report.files++;
        const text = tree.read(file);
        if (text === null) {
            report.unchecked.push({ file, line: 1, detail: "the file is too large to read, or is not text: none of its reads were checked" });
            continue;
        }
        const found = checkReadsSource(file, text);
        report.unsized.push(...found.unsized);
        report.unchecked.push(...found.unchecked);
        report.marked.push(...found.marked);
    }
    return report;
}
export function checkReads(dir) {
    return checkReadsTree(readTree(dir));
}
export function formatReads(report) {
    const lines = (notes) => notes.map((n) => `  ${n.file}:${n.line}  ${n.detail}`);
    return [
        `check-reads: ${report.unsized.length} read(s) with no size, ${report.unchecked.length} not checked, ${report.marked.length} marked as meant (${report.files} files)`,
        ...lines(report.unsized),
        ...(report.unchecked.length ? ["not checked, look at these by hand:", ...lines(report.unchecked)] : []),
    ].join("\n");
}

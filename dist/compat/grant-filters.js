import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { SHOP_SESSION_ROLE } from "./permissions.js";
import { typenameOf } from "./schema.js";
import { isTestFile, listSources, stripComments } from "../portability/index.js";
const REPAIRS = {
    predicate: "If a filter only means \"this Shop's rows\", write it as `filter ($session: Session) on <Model> [where <Shop column> == $session.shopId]`. " +
        "If it allows less than that, remove the grant and check who may do this in a server route or action.",
    file: "A filter's path starts at the App's folder: `root` in defineApp, or without it the folder the App is started from. " +
        "Restore the file or correct its path. For a compiled App whose `root` is its output folder, copy the .gelly files there too, or set `root` to the App's folder.",
    action: "On a global action: check who may run it inside the action, then grant `true`.",
    via: "On a model with no Shop column of its own: if the filter only means \"this Shop's rows\", grant `true`, and the Kit still keeps every call to the caller's Shop. " +
        "If it allows less than that, remove the grant and check who may do this in a server route or action.",
    global: "On a model every Shop shares: give the model a Shop scope, or remove the grant.",
};
export function filterRemedy(problems) {
    const repairs = [...new Set(problems.map((p) => p.repair))].map((r) => REPAIRS[r]);
    return ["The Kit does not evaluate Gelly, so it cannot keep to such a filter.", ...repairs, "See `filtered-grant` in the Kit's docs/porting-playbook.md."].join(" ");
}
export function shownFilter(filter) {
    if (typeof filter !== "string" || !filter.trim())
        return "<missing or invalid>";
    return /^[\p{L}\p{N}_. /\\@()+-]{1,200}\.gelly$/u.test(filter) ? filter : "<not a path to a .gelly file>";
}
export function filterRefusal(source, model) {
    if (!model)
        return { reason: "a global action has no rows the Kit could limit, so it can keep to no filter on one", repair: "action" };
    const { scope } = model;
    if (scope.scope === "via")
        return { reason: "this model has no Shop column of its own, so the Kit can keep to no filter on it", repair: "via" };
    if (scope.scope === "global")
        return { reason: "every Shop shares this model, so the Kit can keep to no filter on it", repair: "global" };
    const text = source.replace(/#[^\r\n]*/g, "").trim();
    const modern = /^filter\s*\(\s*\$session\s*:\s*Session\s*\)\s+on\s+(\w+)\s*\[\s*where\s+(\w+)\s*==\s*\$session\.shopId\s*\]$/;
    const fragment = /^fragment\s+Filter\s*\(\s*\$session\s*:\s*Session\s*\)\s+on\s+(\w+)\s*\{\s*\*\s*\[\s*where\s+(\w+)\s*==\s*\$session\.shopId\s*\]\s*\}$/;
    const match = modern.exec(text) ?? fragment.exec(text);
    if (match && match[1] === model.typename && match[2] === scope.column)
        return null;
    return { reason: "not an exact predicate for this model's manifest Shop column", repair: "predicate" };
}
export const UNPORTED_SYNC = { name: "shopifySync", typename: "ShopifySync", scope: { scope: "shop", field: "shop", column: "shopId", nullable: false } };
export const isUnportedSync = (model, action) => model === UNPORTED_SYNC.name && (action === "run" || action === "abort");
export const shownName = (name) => name.replace(/[\p{Cc}\u2028\u2029]+/gu, " ");
function* filteredGrants(permissions, models) {
    const byName = new Map([...models].map((m) => [m.name, m]));
    const filtered = (grant) => typeof grant === "object" && grant !== null;
    for (const [role, grants] of Object.entries(permissions?.roles ?? {})) {
        for (const [name, grant] of Object.entries((role === SHOP_SESSION_ROLE && grants?.models) || {})) {
            const model = byName.get(name);
            if (model && filtered(grant?.read))
                yield { role, target: `${name}.read`, filter: grant.read.filter, model };
            for (const [action, value] of Object.entries(grant?.actions ?? {})) {
                const served = model ?? (isUnportedSync(name, action) ? UNPORTED_SYNC : undefined);
                if (served && filtered(value))
                    yield { role, target: `${name}.${action}`, filter: value.filter, model: served };
            }
        }
        for (const [action, value] of Object.entries(grants?.actions ?? {}))
            if (filtered(value))
                yield { role, target: `global.${action}`, filter: value.filter, model: null };
    }
}
export async function grantFilterProblems(permissions, models, root) {
    const problems = [];
    for (const { role, target, filter, model } of filteredGrants(permissions, models)) {
        let refusal = filterRefusal("", model);
        if (refusal?.repair === "predicate") {
            if (typeof filter !== "string" || !filter.trim())
                refusal = { reason: "missing or invalid filter path", repair: "file" };
            else {
                try {
                    refusal = filterRefusal(await fs.readFile(path.resolve(root, filter), "utf8"), model);
                }
                catch (error) {
                    refusal = { reason: `cannot read filter (${error.code ?? "read failed"})`, repair: "file" };
                }
            }
        }
        if (refusal)
            problems.push({ line: `role ${shownName(role)}, ${shownName(target)}, filter ${shownFilter(filter)}: ${refusal.reason}`, repair: refusal.repair });
    }
    return problems;
}
export async function filterRoot(permissions, models, folders) {
    const named = [...filteredGrants(permissions, models)].map((g) => g.filter).filter((f) => typeof f === "string");
    for (const folder of folders) {
        for (const f of named)
            if (await fs.stat(path.resolve(folder, f)).then((s) => s.isFile(), () => false))
                return folder;
    }
    return folders[0];
}
export async function refuseUnsupportedFilters(permissions, models, root) {
    const problems = await grantFilterProblems(permissions, models, root);
    if (problems.length)
        throw new Error(`the App's permissions have ${problems.length} grant filter(s) the Kit cannot honour: ${problems.map((p) => p.line).join("; ")}. ${filterRemedy(problems)}`);
}
function dataExport(source, name, file) {
    const match = new RegExp(`export\\s+const\\s+${name}\\b[^=]*=\\s*`).exec(source);
    if (!match)
        throw new Error(`${file}: no plain ${name} export`);
    const body = source.slice(match.index + match[0].length).trim().replace(/export\s+type\s+Manifest\s*=\s*typeof\s+manifest;?\s*$/, "").trim().replace(/;\s*$/, "").replace(/\s+as\s+const\s*$/, "");
    const json = vm.runInNewContext(`JSON.stringify((${body}))`, Object.create(null), { timeout: 1000, microtaskMode: "afterEvaluate", filename: file });
    if (typeof json !== "string")
        throw new Error(`${file}: not an object export`);
    return JSON.parse(json);
}
export const PERMISSIONS_FILES = ["accessControl/permissions.gadget.ts", "permissions.gadget.ts"];
async function startedModules(root) {
    const read = (name) => fs.readFile(path.join(root, name), "utf8").catch(() => "");
    let commands = (await read("Dockerfile")).replace(/[[\]",]+/g, " ");
    try {
        commands += `\n${Object.values(JSON.parse(await read("package.json")).scripts ?? {}).join("\n")}`;
    }
    catch {
    }
    const named = [...commands.matchAll(/\bglow-kit[ \t]+(?:start|worker|build)[ \t]+([^\s;&|"'-][^\s;&|"']*)/g)].map((m) => m[1]);
    if (named.length)
        return [...new Set(named)];
    for (const entry of ["app.js", "app.mjs", "app.ts"])
        if (await fs.stat(path.join(root, entry)).then(() => true, () => false))
            return [entry];
    return ["dist/app.js"];
}
function rootOption(source, folder, appFolder) {
    const text = stripComments(source);
    const call = /\bdefineApp\)?\s*\(\s*\{/.exec(text);
    if (!call)
        return null;
    const options = text.slice(call.index);
    if (!/\broot\b\s*[:,}]/.test(options))
        return appFolder;
    if (/\broot\s*:\s*process\.cwd\(\)\s*[,}]/.test(options))
        return appFolder;
    const here = String.raw `(?:import\.meta\.dirname|__dirname)`;
    const match = new RegExp(String.raw `\broot\s*:\s*(?:${here}|(?:path\.)?(?:join|resolve)\(\s*${here}((?:\s*,\s*(?:"[^"]*"|'[^']*'))*)\s*,?\s*\))\s*[,}]`).exec(options);
    if (!match)
        return null;
    return path.join(folder, ...[...(match[1] ?? "").matchAll(/["']([^"']*)["']/g)].map((m) => m[1]));
}
async function otherFilterFolders(root) {
    const folders = new Set();
    for (const module of await startedModules(root)) {
        const file = path.resolve(root, module);
        if (path.dirname(file) === path.resolve(root))
            continue;
        let source = await fs.readFile(file, "utf8").catch(() => null);
        for (const f of source === null ? await listSources(root) : []) {
            const text = isTestFile(path.relative(root, f)) ? "" : await fs.readFile(f, "utf8");
            if (stripComments(text).includes("defineApp("))
                source ??= text;
        }
        if (source === null)
            continue;
        const folder = rootOption(source, path.dirname(file), path.resolve(root));
        if (folder === null) {
            return { unseen: `the App starts from \`${module}\`, and this check cannot work out the \`root\` it gives defineApp. Write it as \`path.join(import.meta.dirname, "..")\` (with as many ".." as reach the App's folder), or leave it out and start the App from its folder` };
        }
        if (folder === path.resolve(root))
            continue;
        const shown = path.relative(root, folder);
        if (!(await fs.stat(folder).then((s) => s.isDirectory(), () => false))) {
            return { unseen: `the App starts from \`${module}\` and looks for its filter files in \`${shown}\`, which is not there: run this after the build, or set \`root\` to the App's folder` };
        }
        folders.add(folder);
    }
    return { folders: [...folders] };
}
export async function checkPermissionFiles(root) {
    const unread = (why) => ({ problems: [], unread: `${why}, so grant filters are not checked here. The App's start checks them, and refuses one the Kit cannot honour` });
    let found;
    for (const name of PERMISSIONS_FILES) {
        try {
            found = { name, source: await fs.readFile(path.join(root, name), "utf8") };
            break;
        }
        catch (error) {
            if (error.code !== "ENOENT")
                return unread(`cannot read ${name}`);
        }
    }
    if (!found)
        return (await mayHaveGrants(root)) ? unread(`found no ${PERMISSIONS_FILES.join(" or ")}`) : { problems: [] };
    try {
        const permissions = dataExport(found.source, "permissions", found.name);
        if (!permissions?.roles || typeof permissions.roles !== "object")
            throw new Error("permissions needs roles");
        const manifest = dataExport(await fs.readFile(path.join(root, "db/manifest.ts"), "utf8"), "manifest", "db/manifest.ts");
        if (!manifest?.models || typeof manifest.models !== "object")
            throw new Error("manifest needs models");
        const models = Object.entries(manifest.models).map(([name, m]) => ({ name, typename: typenameOf(name), scope: m.scope }));
        const problems = await grantFilterProblems(permissions, models, root);
        const reads = [...filteredGrants(permissions, models)].some((g) => filterRefusal("", g.model)?.repair === "predicate");
        if (problems.length || !reads)
            return { problems };
        const other = await otherFilterFolders(root);
        if ("unseen" in other)
            return { problems, unseen: other.unseen };
        for (const folder of other.folders) {
            for (const p of await grantFilterProblems(permissions, models, folder))
                problems.push({ ...p, line: `${p.line} in \`${path.relative(root, folder)}\`` });
        }
        return { problems };
    }
    catch {
        return unread(`cannot read ${found.name} and db/manifest.ts as plain data exports`);
    }
}
async function mayHaveGrants(root) {
    if (await fs.stat(path.join(root, "db/manifest.ts")).then(() => true, () => false))
        return true;
    for (const file of await listSources(root)) {
        if (isTestFile(path.relative(root, file)))
            continue;
        if (/\bcompat\b["']?\s*[:,}]|\bcreateCompat\b|\bGadgetPermissions\b/.test(stripComments(await fs.readFile(file, "utf8"))))
            return true;
    }
    return false;
}

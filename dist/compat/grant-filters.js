import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
const REMEDY = "The Kit does not evaluate this filter; only its manifest Shop scope is enforced. Remove the grant or enforce the intended authorization on the server. The next breaking release will refuse unsupported grant filters.";
function exactShopFilter(source, model) {
    const text = source.replace(/#[^\n]*/g, "").trim();
    const modern = /^filter\s*\(\s*\$session\s*:\s*Session\s*\)\s+on\s+(\w+)\s*\[\s*where\s+(\w+)\s*==\s*\$session\.shopId\s*\]$/;
    const fragment = /^fragment\s+Filter\s*\(\s*\$session\s*:\s*Session\s*\)\s+on\s+(\w+)\s*\{\s*\*\s*\[\s*where\s+(\w+)\s*==\s*\$session\.shopId\s*\]\s*\}$/;
    const match = modern.exec(text) ?? fragment.exec(text);
    return !!match && match[1] === model.typename &&
        (model.scope.scope === "root" || model.scope.scope === "shop") && match[2] === model.scope.column;
}
export async function grantFilterWarnings(permissions, models, root) {
    const warnings = [];
    const byName = new Map([...models].map((m) => [m.name, m]));
    const files = new Map();
    async function inspect(role, target, grant, model) {
        if (!grant || typeof grant !== "object")
            return;
        const filter = grant.filter;
        const label = `grant filter: role ${role}, ${target}, filter ${typeof filter === "string" ? filter : "<missing or invalid>"}`;
        let reason;
        if (typeof filter !== "string" || !filter.trim())
            reason = "missing or invalid filter path";
        else {
            const file = path.resolve(root, filter);
            if (!files.has(file))
                files.set(file, fs.readFile(file, "utf8"));
            try {
                const source = await files.get(file);
                if (model && exactShopFilter(source, model))
                    return;
                reason = "not an exact predicate for this model's manifest Shop column";
            }
            catch (error) {
                reason = `cannot read filter (${error.code ?? "read failed"})`;
            }
        }
        warnings.push(`${label}: ${reason}. ${REMEDY}`);
    }
    for (const [role, grants] of Object.entries(permissions?.roles ?? {})) {
        for (const [name, grant] of Object.entries(grants?.models ?? {})) {
            const model = byName.get(name);
            if (!model || !grant)
                continue;
            await inspect(role, `${name}.read`, grant.read, model);
            for (const [action, value] of Object.entries(grant.actions ?? {}))
                await inspect(role, `${name}.${action}`, value, model);
        }
        for (const [action, value] of Object.entries(grants?.actions ?? {}))
            await inspect(role, `global.${action}`, value);
    }
    return warnings;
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
export async function checkPermissionFiles(root) {
    const file = path.join(root, "accessControl/permissions.gadget.ts");
    let source;
    try {
        source = await fs.readFile(file, "utf8");
    }
    catch (error) {
        if (error.code === "ENOENT")
            return [];
        return [`grant filter: cannot inspect ${file} (cannot read permissions). ${REMEDY}`];
    }
    try {
        const permissions = dataExport(source, "permissions", file);
        if (!permissions?.roles || typeof permissions.roles !== "object")
            throw new Error("permissions needs roles");
        const manifestFile = path.join(root, "db/manifest.ts");
        const manifest = dataExport(await fs.readFile(manifestFile, "utf8"), "manifest", manifestFile);
        if (!manifest?.models || typeof manifest.models !== "object")
            throw new Error("manifest needs models");
        const models = Object.entries(manifest.models).map(([name, m]) => ({ name, typename: name.charAt(0).toUpperCase() + name.slice(1), scope: m.scope }));
        return await grantFilterWarnings(permissions, models, root);
    }
    catch {
        return [`grant filter: cannot inspect ${file} and db/manifest.ts as plain data exports. Check startup diagnostics for the actual compat permissions/manifest, or use conventional plain exports. ${REMEDY}`];
    }
}

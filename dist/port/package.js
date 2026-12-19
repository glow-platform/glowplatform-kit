import { createRequire } from "node:module";
const kitPkg = createRequire(import.meta.url)("../../package.json");
export function isGadgetPackage(name, spec) {
    return name.startsWith("@gadget-client/") || name.startsWith("@gadgetinc/") || name === "gadget-server" || name === "ggt" || /^link:\.gadget\//.test(spec);
}
const TSX_IMPORT = /--import[= ]['"]?tsx\b/;
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
export function rewritePackageJson(text, kit, usesKitReact) {
    const pkg = JSON.parse(text);
    const changes = [];
    const removed = [];
    const todos = [];
    const indent = /^\{\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
    const deps = { ...(pkg.dependencies ?? {}) };
    const dev = { ...(pkg.devDependencies ?? {}) };
    for (const bag of [deps, dev]) {
        for (const [name, spec] of Object.entries(bag)) {
            if (!isGadgetPackage(name, spec))
                continue;
            delete bag[name];
            removed.push(name);
        }
    }
    if (removed.length)
        changes.push(`Gadget's packages removed: ${removed.map((n) => `\`${n}\``).join(", ")}`);
    const add = (bag, name, spec) => {
        if (deps[name] !== undefined || dev[name] !== undefined)
            return;
        bag[name] = spec;
        changes.push(`\`${name}\` ${spec} added`);
    };
    add(deps, kit, kitPkg.version);
    add(deps, "drizzle-orm", kitPkg.dependencies["drizzle-orm"]);
    add(deps, "tsx", kitPkg.devDependencies.tsx);
    add(dev, "drizzle-kit", kitPkg.devDependencies["drizzle-kit"]);
    if (usesKitReact)
        add(deps, "react-hook-form", kitPkg.devDependencies["react-hook-form"]);
    const out = {};
    for (const [k, v] of Object.entries(pkg)) {
        if (k === "dependencies")
            out[k] = sorted(deps);
        else if (k === "devDependencies")
            out[k] = sorted(dev);
        else
            out[k] = v;
    }
    if (!("dependencies" in out))
        out.dependencies = sorted(deps);
    if (!("devDependencies" in out) && Object.keys(dev).length)
        out.devDependencies = sorted(dev);
    if (out.type !== "module") {
        if (out.type !== undefined) {
            todos.push({ file: "package.json", line: 0, code: "port-package", title: "The package is CommonJS", detail: `\`"type": ${JSON.stringify(out.type)}\`: the Kit loads App source as ES modules; set it to \`"module"\`` });
        }
        else {
            out.type = "module";
            changes.push('`"type": "module"`');
        }
    }
    const scripts = { ...(out.scripts ?? {}) };
    const ggt = Object.entries(scripts).filter(([, cmd]) => /(^|[\s;&|(])(npx\s+)?ggt(\s|$)/.test(cmd));
    for (const [name] of ggt)
        delete scripts[name];
    if (ggt.length)
        changes.push(`scripts that run Gadget's CLI removed: ${ggt.map(([n]) => `\`${n}\``).join(", ")}`);
    if (!scripts.typecheck) {
        scripts.typecheck = "tsc --noEmit";
        changes.push("`typecheck` script (`tsc --noEmit`), which CI runs");
    }
    const test = scripts.test;
    if (typeof test === "string" && test.trim() && !TSX_IMPORT.test(test)) {
        if (/NODE_OPTIONS/.test(test)) {
            todos.push({ file: "package.json", line: 0, code: "port-package", title: "The test script sets NODE_OPTIONS", detail: `\`${test}\`: add \`--import=tsx\` to its NODE_OPTIONS, or tests that import gadget-server fail with "does not provide an export named"` });
        }
        else {
            scripts.test = `NODE_OPTIONS=--import=tsx ${test}`;
            changes.push("`test` script runs with `NODE_OPTIONS=--import=tsx`, as the Kit loads the App");
        }
    }
    if (out.scripts !== undefined || Object.keys(scripts).length)
        out.scripts = scripts;
    const resolutions = out.resolutions;
    if (resolutions && typeof resolutions === "object") {
        const plain = Object.entries(resolutions).filter(([k]) => /^(@[^/]+\/)?[^/*]+$/.test(k));
        const pattern = Object.keys(resolutions).filter((k) => !/^(@[^/]+\/)?[^/*]+$/.test(k));
        const overrides = { ...(out.overrides ?? {}) };
        const direct = (k) => [out.dependencies, out.devDependencies].find((b) => b && typeof b === "object" && k in b);
        for (const [k, v] of plain) {
            const bag = direct(k);
            if (bag) {
                if (bag[k] !== v)
                    changes.push(`\`${k}\` pinned to its yarn resolution, \`${v}\``);
                bag[k] = v;
            }
            else
                overrides[k] ??= v;
        }
        if (Object.keys(overrides).length)
            out.overrides = overrides;
        else
            delete out.overrides;
        if (pattern.length) {
            out.resolutions = Object.fromEntries(pattern.map((k) => [k, resolutions[k]]));
            todos.push({ file: "package.json", line: 0, code: "port-package", title: "yarn resolutions npm does not read", detail: `\`${pattern.join("`, `")}\`: write each as a nested npm \`overrides\` entry, then remove \`resolutions\`` });
        }
        else
            delete out.resolutions;
        if (plain.length)
            changes.push("yarn `resolutions` → npm `overrides`");
    }
    if (typeof out.packageManager === "string" && /^(yarn|pnpm)@/.test(out.packageManager)) {
        delete out.packageManager;
        changes.push("`packageManager` (yarn) removed: the Platform builds with npm");
    }
    const engines = out.engines;
    if (engines?.node && !nodeAllows24(engines.node)) {
        todos.push({ file: "package.json", line: 0, code: "port-engines", title: "The App's Node range leaves out the Platform's Node", detail: `\`engines.node\` is \`${engines.node}\`: the Platform and the Kit's CI run Node 24. Widen it once the App runs there` });
    }
    return { content: JSON.stringify(out, null, indent) + "\n", changes, removed, todos };
}
function nodeAllows24(range) {
    const parts = range.split("||").map((p) => p.trim());
    if (parts.length > 1)
        return parts.some(nodeAllows24);
    const caret = /^[\^~]\s*v?(\d+)/.exec(range) ?? /^v?(\d+)(?:\.(?:\d+|x|\*))*$/.exec(range);
    if (caret)
        return Number(caret[1]) === 24;
    const lt = /<\s*(\d+)/.exec(range);
    if (lt && Number(lt[1]) <= 24)
        return false;
    const gte = />=?\s*(\d+)/.exec(range);
    if (gte && Number(gte[1]) > 24)
        return false;
    return true;
}
export function parseJsonc(text) {
    let out = "";
    let i = 0;
    while (i < text.length) {
        const c = text[i];
        if (c === '"') {
            const end = stringEnd(text, i);
            out += text.slice(i, end);
            i = end;
        }
        else if (c === "/" && text[i + 1] === "/") {
            while (i < text.length && text[i] !== "\n")
                i++;
        }
        else if (c === "/" && text[i + 1] === "*") {
            const end = text.indexOf("*/", i + 2);
            i = end === -1 ? text.length : end + 2;
        }
        else {
            out += c;
            i++;
        }
    }
    return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}
function stringEnd(text, start) {
    let i = start + 1;
    while (i < text.length && text[i] !== '"')
        i += text[i] === "\\" ? 2 : 1;
    return i + 1;
}
export function rewriteTsconfig(text, kit) {
    const cfg = parseJsonc(text);
    const changes = [];
    const todos = [];
    const preset = `${kit}/tsconfig.compat.json`;
    const ext = cfg.extends;
    if (ext !== preset && !(Array.isArray(ext) && ext.includes(preset))) {
        cfg.extends = ext === undefined ? preset : [...(Array.isArray(ext) ? ext : [ext]), preset];
        changes.push(`extends \`${preset}\``);
    }
    const co = { ...(cfg.compilerOptions ?? {}) };
    const shimTypes = `${kit}/compat/gadget-server`;
    if (Array.isArray(co.types) && !co.types.includes(shimTypes)) {
        co.types = [...co.types, shimTypes];
        changes.push("the Kit's `gadget-server` types");
    }
    if (co.allowImportingTsExtensions !== true) {
        co.allowImportingTsExtensions = true;
        changes.push("`allowImportingTsExtensions` (app.ts imports `.ts` files)");
    }
    for (const [k, v] of [["module", "Preserve"], ["moduleResolution", "Bundler"]]) {
        if (co[k] !== undefined && String(co[k]).toLowerCase() !== v.toLowerCase() && !(k === "module" && /^es(next|20\d\d)$/i.test(String(co[k])))) {
            todos.push({ file: "tsconfig.json", line: 0, code: "port-package", title: `tsconfig sets \`${k}\` itself`, detail: `\`${String(co[k])}\` overrides the Kit preset's \`${v}\`` });
        }
    }
    if (co.paths !== undefined || co.baseUrl !== undefined) {
        const base = typeof co.baseUrl === "string" ? co.baseUrl.replace(/^\.\/?/, "").replace(/\/$/, "") : "";
        const up = base ? base.split("/").map(() => "..").join("/") + "/" : "./";
        const target = `${up}node_modules/${kit}/dist/compat/gadget-server/index`;
        const paths = { ...(co.paths ?? {}) };
        let added = false;
        for (const name of ["gadget-server", "gadget-server/shopify"]) {
            if (paths[name]?.[0] === target)
                continue;
            paths[name] = [target];
            added = true;
        }
        if (added) {
            co.paths = paths;
            changes.push("`paths` for `gadget-server` (the App's own `paths` or `baseUrl` replace the preset's)");
        }
    }
    cfg.compilerOptions = co;
    const exclude = Array.isArray(cfg.exclude) ? cfg.exclude : null;
    if (exclude && !exclude.includes("web/dist")) {
        cfg.exclude = [...exclude, "web/dist"];
        changes.push("`web/dist` excluded");
    }
    if (!changes.length)
        return { content: text, changes, todos };
    const ordered = { extends: cfg.extends };
    for (const [k, v] of Object.entries(cfg))
        if (k !== "extends")
            ordered[k] = v;
    if (/\/\/|\/\*/.test(text.replace(/"(?:[^"\\]|\\.)*"/g, '""')))
        changes.push("(written as JSON: its comments are gone)");
    return { content: JSON.stringify(ordered, null, 2) + "\n", changes, todos };
}
export function rewriteGitignore(text) {
    const lines = (text ?? "").split("\n").map((l) => l.trim());
    if (lines.includes(".glow-kit/") || lines.includes(".glow-kit") || lines.includes("/.glow-kit/"))
        return { content: text ?? "", changes: [] };
    const body = text ?? "";
    return { content: `${body}${body && !body.endsWith("\n") ? "\n" : ""}# The Glow Kit's local output: its bundle, and the records assess and port keep.\n.glow-kit/\n`, changes: ["`.glow-kit/` ignored"] };
}

import { SHIM_EXPORTS } from "../assess/index.js";
export const KIT_REACT_EXPORTS = new Set([
    "useFindMany", "useFindFirst", "useFindOne", "useMaybeFindFirst", "useMaybeFindOne", "useAction", "useGlobalAction", "splitVariables", "useActionForm", "Provider",
    "Controller", "Form", "FormProvider", "appendErrors", "get", "set", "useController", "useFieldArray", "useForm", "useFormContext", "useFormState", "useWatch",
]);
export const SHIM_TYPE_ONLY = new Set([
    "ActionContext", "GlobalActionContext", "ActionRun", "ActionOnSuccess", "GlobalActionRun", "GlobalActionOnSuccess", "RouteHandler", "Logger", "GadgetModel",
    "GadgetPermissions", "GadgetSettings", "Server", "RunShopifySyncActionContext", "CompleteShopifySyncActionContext", "ErrorShopifySyncActionContext", "AbortShopifySyncActionContext",
]);
const GENERATED_CONTEXT = /^[A-Z][A-Za-z0-9]*?(Global)?ActionContext$/;
const isJs = (file) => /\.(c|m)?jsx?$/.test(file);
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const newlines = (s) => (s.match(/\n/g) ?? []).length;
function parseSpecs(body) {
    return body
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((text) => {
        const m = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(text);
        return m ? { name: m[2], alias: m[3] ?? null, type: Boolean(m[1]), text } : { name: "", alias: null, type: false, text };
    });
}
const NAMED_IMPORT = (mod) => new RegExp(`import(\\s+type)?\\s*\\{([^}]*)\\}\\s*from\\s*(["'])${mod.replace(/[/\\^$*+?.()|[\]{}-]/g, "\\$&")}\\3(\\s*;)?`, "g");
export function rewriteSource(file, text, ctx) {
    const changes = [];
    const todos = [];
    let out = text;
    out = out.replace(NAMED_IMPORT("@gadgetinc/react"), (whole, typeKw, body, q, semi, offset) => {
        const specs = parseSpecs(body);
        const known = specs.filter((s) => s.name && KIT_REACT_EXPORTS.has(s.name));
        const unknown = specs.filter((s) => !s.name || !KIT_REACT_EXPORTS.has(s.name));
        if (unknown.length) {
            todos.push({
                file, line: lineOf(text, offset), code: "source-dependency",
                title: "A `@gadgetinc/react` hook the Kit does not have",
                detail: `\`${unknown.map((s) => s.name || s.text).join("`, `")}\`: rewrite it with the Kit's hooks or the App's own code (the Kit has no ${unknown.map((s) => s.name || s.text).join(", ")})`,
            });
        }
        if (!known.length)
            return whole;
        changes.push("`@gadgetinc/react` hooks → the Kit's");
        if (!unknown.length)
            return `import${typeKw ?? ""} {${body}} from ${q}${ctx.kit}/react${q}${semi ?? ""}`;
        const pad = "\n".repeat(newlines(whole));
        return `import${typeKw ?? ""} { ${known.map((s) => s.text).join(", ")} } from ${q}${ctx.kit}/react${q}; import${typeKw ?? ""} { ${unknown.map((s) => s.text).join(", ")} } from ${q}@gadgetinc/react${q}${semi ?? ""}${pad}`;
    });
    out = out.replace(NAMED_IMPORT("@gadgetinc/react-shopify-app-bridge"), (whole, typeKw, body, q, semi, offset) => {
        const specs = parseSpecs(body);
        const only = specs.length === 1 && specs[0].name === "useGadget" && !typeKw ? specs[0] : null;
        const local = only?.alias ?? "useGadget";
        const calls = [...text.matchAll(new RegExp(`\\b${local}\\s*\\(`, "g"))];
        const destructured = [...text.matchAll(new RegExp(`(?:const|let)\\s*\\{([^}]*)\\}\\s*=\\s*${local}\\s*\\(\\s*\\)`, "g"))];
        const fields = destructured.flatMap((m) => m[1].split(",").map((f) => f.trim().split(/\s*:\s*/)[0]).filter(Boolean));
        const safe = only !== null && ctx.sessionModule !== null && calls.length > 0 && calls.length === destructured.length && fields.every((f) => f === "isAuthenticated" || f === "loading");
        if (!safe) {
            todos.push({
                file, line: lineOf(text, offset), code: "source-dependency",
                title: "`@gadgetinc/react-shopify-app-bridge` is imported",
                detail: specs.some((s) => s.name === "Provider")
                    ? "Remove Gadget's `Provider` around the App (the Kit's admin needs none: App Bridge's token is the session, sent by `web/api`'s `createBrowserApi`), and read the session from `useKitSession` (the port's session module)"
                    : `\`${specs.map((s) => s.name || s.text).join("`, `")}\`: read the session from \`useKitSession\` (the port's session module) instead`,
            });
            return whole;
        }
        changes.push("`useGadget` → `useKitSession`");
        const rel = relativeModule(file, ctx.sessionModule);
        return `import { useKitSession as ${local} } from ${q}${rel}${q}${semi ?? ""}${"\n".repeat(newlines(whole))}`;
    });
    const exported = new Set();
    out = out.replace(/^module\.exports\.([A-Za-z_$][\w$]*)\s*=\s*/gm, (whole, name) => {
        if (exported.has(name) || new RegExp(`^export\\s+(const|let|var|function|async\\s+function)\\s+${name}\\b`, "m").test(text))
            return whole;
        exported.add(name);
        return `export const ${name} = `;
    });
    if (exported.size)
        changes.push("`module.exports.<name>` → `export const <name>` (ESM)");
    const cjs = /\.c[jt]s$/.test(file) ? null : /^\s*(?:module\.exports\s*=|exports\.[A-Za-z_$][\w$]*\s*=)|^(?!\s*(?:\/\/|\*)).*?\brequire\s*\(\s*["']/m.exec(out);
    if (cjs) {
        todos.push({ file, line: lineOf(out, cjs.index + (cjs[0].length - cjs[0].trimStart().length)), code: "port-package", title: "CommonJS in an ES module", detail: "`require` or `module.exports =` is a ReferenceError once the package is `\"type\": \"module\"`: rewrite it as `import` / `export`, or rename the file `.cjs`" });
    }
    const generated = (name) => GENERATED_CONTEXT.test(name) && !SHIM_EXPORTS.has(name);
    const kitName = (name) => (/GlobalActionContext$/.test(name) ? "GlobalActionContext" : "ActionContext");
    const mentionsGadgetServer = /["']gadget-server["']/.test(out);
    const renamed = new Set();
    if (mentionsGadgetServer)
        for (const m of out.matchAll(/\b([A-Z][A-Za-z0-9]*ActionContext)\b/g))
            if (generated(m[1]))
                renamed.add(m[1]);
    out = out.replace(/(import\(\s*["']gadget-server["']\s*\)\s*\.\s*)([A-Za-z_$][\w$]*)/g, (whole, head, name) => (generated(name) ? `${head}${kitName(name)}` : whole));
    const dropped = new Set();
    out = out.replace(NAMED_IMPORT("gadget-server"), (whole, typeKw, body, q, semi) => {
        const specs = parseSpecs(body);
        const js = isJs(file) && !typeKw;
        if (!specs.some((s) => generated(s.name) || (js && !s.alias && SHIM_TYPE_ONLY.has(s.name))))
            return whole;
        const kept = [];
        const seen = new Set();
        for (const s of specs) {
            if (!s.name) {
                kept.push(s.text);
                continue;
            }
            const name = generated(s.name) ? kitName(s.name) : s.name;
            if (js && !s.alias && SHIM_TYPE_ONLY.has(name)) {
                dropped.add(name);
                continue;
            }
            const text = generated(s.name) ? `${s.type ? "type " : ""}${name}${s.alias ? ` as ${s.alias}` : ""}` : s.text;
            if (seen.has(text))
                continue;
            seen.add(text);
            kept.push(text);
        }
        const pad = "\n".repeat(newlines(whole));
        return kept.length ? `import${typeKw ?? ""} { ${kept.join(", ")} } from ${q}gadget-server${q}${semi ?? ""}${pad}` : pad;
    });
    for (const name of renamed)
        out = out.replace(new RegExp(`(?<![\\w$."'])${name}\\b`, "g"), kitName(name));
    if (isJs(file)) {
        const imported = new Set([...out.matchAll(NAMED_IMPORT("gadget-server"))].flatMap((m) => parseSpecs(m[2]).map((s) => s.alias ?? s.name)));
        for (const name of new Set([...dropped, ...[...renamed].map(kitName)])) {
            if (imported.has(name))
                continue;
            out = out.replace(new RegExp(`(\\{\\s*)${name}(\\s*[}<\\[|])`, "g"), (_w, a, b) => `${a}import("gadget-server").${name}${b}`);
        }
    }
    if (renamed.size)
        changes.push("Gadget's generated context types → `ActionContext` / `GlobalActionContext`");
    if (dropped.size)
        changes.push("types imported as values in JavaScript → JSDoc `import(\"gadget-server\")` types");
    return { content: out, changes: [...new Set(changes)], todos };
}
export function rewriteIndexHtml(text) {
    let out = text;
    const changes = [];
    const drop = (re, what, replacement = "") => {
        if (!re.test(out))
            return;
        out = out.replace(re, replacement);
        changes.push(what);
    };
    drop(/^[ \t]*<!--\s*GADGET_CONFIG\s*-->[ \t]*\r?\n?/gm, "Gadget's `<!--GADGET_CONFIG-->` placeholder (the Kit injects nothing there)");
    drop(/^([ \t]*)<link[^>]*href=["']https:\/\/assets\.gadget\.dev\/assets\/reset\.min\.css["'][^>]*>[ \t]*$/gm, "Gadget's hosted reset stylesheet (its rules are now inline)", "$1<style>html, body, #root { margin: 0; min-height: 100%; }</style>");
    drop(/^[ \t]*<script[^>]*src=["']https:\/\/assets\.gadget\.dev\/[^"']*["'][^>]*>\s*<\/script>[ \t]*\r?\n?/gm, "Gadget's hosted scripts");
    return { content: out, changes };
}
export function isGadgetClientFile(text) {
    const code = text
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .split("\n")
        .map((l) => l.replace(/\/\/.*$/, "").trim())
        .filter(Boolean);
    if (code.length !== 2)
        return false;
    const imp = /^import\s*\{\s*(\w+)\s*\}\s*from\s*["']@gadget-client\/[\w.-]+["'];?$/.exec(code[0]);
    return imp !== null && new RegExp(`^export\\s+const\\s+api\\s*=\\s*new\\s+${imp[1]}\\s*\\(.*\\);?$`).test(code[1]);
}
const commentLines = (lines) => lines.map((l) => `${"/"}/ ${l}\n`).join("");
export function kitClientFile(kit, js) {
    const head = `${commentLines([
        "The App's API client on the Glow Kit (written by `glow-kit port`; Gadget's was `new Client()` from",
        "@gadget-client). Same calls: `api.<model>.findMany(...)`, `api.<action>(...)`. The session is App",
        "Bridge's token, sent as a bearer header; the Kit verifies it and installs the Shop from it.",
    ])}import { createBrowserApi } from "${kit}/compat/client";
`;
    return js
        ? `${head}
export const appBridge = () => globalThis.shopify;

export async function sessionHeaders() {
  const idToken = appBridge()?.idToken;
  if (!idToken) return {};
  return { authorization: \`Bearer \${await idToken.call(appBridge())}\` };
}

export const api = createBrowserApi({ headers: sessionHeaders });
`
        : `${head}
type AppBridgeGlobal = { idToken?: () => Promise<string> };

export const appBridge = () => (globalThis as { shopify?: AppBridgeGlobal }).shopify;

export async function sessionHeaders(): Promise<Record<string, string>> {
  const idToken = appBridge()?.idToken;
  if (!idToken) return {};
  return { authorization: \`Bearer \${await idToken.call(appBridge())}\` };
}

export const api = createBrowserApi({ headers: sessionHeaders });
`;
}
export function sessionFile(apiModule) {
    return `${commentLines([
        "What `useGadget()` from @gadgetinc/react-shopify-app-bridge told the admin: is there a session",
        "yet? Written by `glow-kit port`. On the Kit the session is App Bridge's token (the api client sends it",
        'as a bearer header), so "authenticated" means App Bridge can mint one. Outside the Shopify admin',
        "there is no `shopify.idToken`, or it never answers, and the page reads unauthenticated.",
    ])}import { useEffect, useState } from "react";
import { appBridge } from "${apiModule}";

${"/" + "** How long to wait for App Bridge's first token before calling the page unauthenticated. *" + "/"}
export const SESSION_TOKEN_TIMEOUT_MS = 8000;

export async function hasSessionToken(timeoutMs = SESSION_TOKEN_TIMEOUT_MS): Promise<boolean> {
  const bridge = appBridge();
  if (!bridge?.idToken) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const token = await Promise.race([
      bridge.idToken(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("App Bridge gave no session token")), timeoutMs);
      }),
    ]);
    return typeof token === "string" && token.length > 0;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useKitSession(): { isAuthenticated: boolean; loading: boolean } {
  const [state, setState] = useState<{ isAuthenticated: boolean; loading: boolean }>({ isAuthenticated: false, loading: true });
  useEffect(() => {
    let live = true;
    void hasSessionToken().then((ok) => {
      if (live) setState({ isAuthenticated: ok, loading: false });
    });
    return () => {
      live = false;
    };
  }, []);
  return state;
}
`;
}
export function relativeModule(from, to) {
    const a = from.split("/").slice(0, -1);
    const b = to.replace(/\.[cm]?[jt]sx?$/, "").split("/");
    let i = 0;
    while (i < a.length && i < b.length - 1 && a[i] === b[i])
        i++;
    const up = a.length - i;
    const rel = [...(up ? Array(up).fill("..") : ["."]), ...b.slice(i)].join("/");
    return rel;
}

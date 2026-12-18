import { COMPLIANCE_TOPICS } from "../webhooks/types.js";
import { DEFAULT_WEBHOOK_API_VERSION } from "../webhooks/registry.js";
export const KIT_OWN_TOPICS = ["app/uninstalled"];
export function handlerTopics(inv) {
    const all = new Set((inv.shopify?.webhookTopics ?? []).map((t) => t.topic.toLowerCase()));
    return [...all].filter((t) => !COMPLIANCE_TOPICS.includes(t) && !KIT_OWN_TOPICS.includes(t)).sort();
}
export function apiVersionOf(inv) {
    return inv.shopify?.apiVersion ?? DEFAULT_WEBHOOK_API_VERSION;
}
export function topicOwner(inv, topic) {
    const actions = inv.actions.filter((a) => a.triggers.webhooks.some((t) => t.toLowerCase() === topic));
    if (actions.length)
        return actions.map((a) => `${a.model ? `the ${a.model} model's ${a.name} action` : `the global action ${a.name}`} (${a.at.file})`).join(", ");
    const model = modelForTopic(inv.models, topic);
    const from = inv.shopify?.webhookTopics.find((t) => t.topic.toLowerCase() === topic);
    const where = from ? ` (subscribed in ${from.at.file})` : "";
    return model ? `the ${model.name} model, written by Gadget's Shopify connection${where}` : `no model: Gadget's Shopify connection received it${where}`;
}
export function modelForTopic(models, topic) {
    const resource = topic.split("/")[0] ?? "";
    const singular = resource.endsWith("ies") ? `${resource.slice(0, -3)}y` : resource.endsWith("ses") ? resource.slice(0, -2) : resource.replace(/s$/, "");
    const name = `shopify${singular.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("")}`;
    return models.find((m) => m.name === name) ?? null;
}
const lit = (v) => {
    if (typeof v === "string")
        return JSON.stringify(v);
    if (Array.isArray(v))
        return `[${v.map(lit).join(", ")}]`;
    if (v && typeof v === "object")
        return `{ ${Object.entries(v).map(([k, x]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${lit(x)}`).join(", ")} }`;
    return String(v);
};
function scheduleLines(inv, todos) {
    const byAction = new Map();
    for (const s of inv.schedules) {
        const trigger = s.source && "trigger" in s.source ? s.source.trigger : { cron: s.cron };
        byAction.set(s.action, [...(byAction.get(s.action) ?? []), { trigger, file: s.at.file }]);
    }
    const lines = [];
    for (const [action, entries] of [...byAction].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
        const dot = action.indexOf(".");
        const ref = dot > 0 ? lit({ kind: "model", model: action.slice(0, dot), action: action.slice(dot + 1) }) : JSON.stringify(action);
        if (action.includes("/")) {
            todos.push({ file: entries[0].file, line: 0, code: "namespaced-action", title: "A schedule on a namespaced global action", detail: `\`${action}\`: the compat loader takes \`api/actions/<action>\` only; app.ts names it as it is` });
        }
        lines.push(`  // ${entries[0].file}`, `  ...fromGadgetScheduler(${ref}, ${lit(entries.map((e) => e.trigger))}),`);
    }
    return lines;
}
export function appModule(input, todos) {
    const { inventory: inv, kit, appId } = input;
    const shopify = inv.shopify !== null;
    const schedules = scheduleLines(inv, todos);
    const admin = adminOptions(inv, input.files, todos);
    const delivery = Object.entries({ dev: input.delivery.dev, production: input.delivery.production }).filter(([, t]) => t);
    const head = [
        `// ${inv.app.name ?? appId} on the Glow Kit. Written by \`glow-kit port\` from the Gadget App's inventory; PORTING.md`,
        "// lists what it left to do. What Gadget's platform did for the App, and where it is now:",
        "//",
        "//   Gadget                                  Kit",
        "//   api/models/*/schema.gadget.ts           db/ (glow-kit port-schema) + compat.manifest",
        ...(input.permissions ? ["//   accessControl/permissions.gadget.ts     compat.permissions"] : []),
        ...(shopify ? ["//   Shopify connection (auth, install)      shopifyAuth() + the Kit's install lifecycle", "//   Shopify connection (webhooks)           webhooks.handlers (kit/webhooks.ts)", "//   shopifyGdprRequest                      gdpr (the Kit's compliance module)"] : []),
        ...(schedules.length ? ["//   scheduler triggers in action options    jobs.schedules"] : []),
        "//   api/actions, api/models/*/actions       compat (loaded unchanged)",
        "//   api/routes                              routesDir (loaded unchanged)",
    ];
    const imports = [
        `import { defineApp } from "${kit}/app";`,
        ...(shopify ? [`import { shopifyAuth } from "${kit}/auth";`] : []),
        ...(schedules.length ? [`import { fromGadgetScheduler } from "${kit}/jobs";`] : []),
        ...(input.permissions ? ['import { permissions } from "./accessControl/permissions.gadget.ts";'] : []),
        'import { manifest } from "./db/manifest.ts";',
        ...(shopify ? ['import { webhookHandlers } from "./kit/webhooks.ts";'] : []),
    ];
    const body = [];
    if (shopify) {
        body.push("", "// The scopes shopify.app.toml asks for: the Shopify app is the same one, so merchants keep it installed.", `export const auth = shopifyAuth({ scopes: ${lit(inv.shopify.scopes)} });`);
    }
    if (schedules.length) {
        body.push("", "// The scheduler triggers the action files declare in `options.triggers.scheduler`, as they are (all UTC).", "export const SCHEDULES = [", ...schedules, "];");
    }
    const compat = [`manifest: manifest as never`, ...(input.permissions ? ["permissions"] : []), `actionsDir: "api"`, ...(shopify ? ["shopifyAuth: auth"] : [])];
    const def = [
        "",
        "export default defineApp({",
        `  id: ${JSON.stringify(appId)},`,
        "  root: import.meta.dirname,",
        '  routesDir: "api/routes",',
        ...(admin ? [`  admin: ${admin},`] : []),
        ...(shopify ? ["  modules: [auth],"] : []),
        `  compat: { ${compat.join(", ")} },`,
        ...(schedules.length ? ["  jobs: { schedules: SCHEDULES },"] : []),
    ];
    if (shopify) {
        def.push("  webhooks: {", `    apiVersion: ${JSON.stringify(apiVersionOf(inv))},`, ...(delivery.length
            ? ["    // The topics the Platform made for this App.", "    delivery: {", ...delivery.map(([env, topic]) => `      ${env}: { pubsubTopic: ${JSON.stringify(topic)} },`), "    },"]
            : ["    // delivery: { dev: { pubsubTopic }, production: { pubsubTopic } }: the topics the Platform makes for the App (PORTING.md)."]), "    handlers: webhookHandlers,", "  },", "  // shop/redact deletes the Shop's rows from the manifest's map. customers/redact deletes only what is", "  // named here: model: { customer: { email | id | orderId: <field> } } (PORTING.md).", "  gdpr: { redaction: {} },");
    }
    def.push("});", "");
    return [...head, ...imports, ...body, ...def].join("\n");
}
function adminOptions(inv, files, todos) {
    const config = (re, fallback) => files.find((f) => re.test(f)) ?? fallback;
    const dir = inv.admin.dir ?? "web";
    const appBridge = inv.shopify?.configs.some((c) => c.embedded) ?? false;
    const bridge = appBridge ? ", appBridge: true" : "";
    switch (inv.admin.framework) {
        case "vite-spa":
            todos.push({ file: config(/^vite\.config\.[cm]?[jt]s$/, "vite.config.ts"), line: 0, code: "port-admin", title: "Build the admin into web/dist", detail: `app.ts serves \`${dir}/dist\`: remove Gadget's Vite plugin (\`gadget-server/vite\`) and set \`build.outDir\` to it` });
            return `{ dist: ${JSON.stringify(`${dir}/dist`)}${bridge} }`;
        case "react-router":
            todos.push({ file: config(/^react-router\.config\.[cm]?[jt]s$/, "react-router.config.ts"), line: 0, code: "port-admin", title: "Build the admin as a single-page app", detail: `app.ts serves \`${dir}/dist/client\` and the root calls \`markMounted()\`: set \`ssr: false\`, remove Gadget's React Router plugin, and build into it` });
            return `{ dist: ${JSON.stringify(`${dir}/dist/client`)}${bridge}, mountSignal: "explicit" }`;
        case "none":
            return null;
        default:
            todos.push({ file: inv.admin.dir ?? "", line: 0, code: "port-admin", title: "An admin the port does not know how to serve", detail: `\`${inv.admin.framework}\`: build it to static files and add \`admin: { dist }\` to app.ts` });
            return null;
    }
}
export function webhooksModule(inv, kit) {
    const topics = handlerTopics(inv);
    return [
        "// One handler per Shopify topic the Gadget App received. Written by `glow-kit port`: each is a stub.",
        "// On Gadget the Shopify connection wrote these rows itself (or ran the action named below); on the Kit",
        "// the App writes them, with the monotonic upsert the context gives it (README, \"Webhooks\").",
        "//",
        "// A stub throws, so a delivery fails and stays in the inbox: nothing is lost before the handler is",
        "// written, and `glow-kit webhooks replay` puts each one back through it afterwards.",
        `import type { WebhookContext } from "${kit}/webhooks";`,
        "",
        "const notPorted = (topic: string, onGadget: string) => (_ctx: WebhookContext): never => {",
        "  throw new Error(`webhook ${topic} has no handler yet (on Gadget: ${onGadget})`);",
        "};",
        "",
        "export const webhookHandlers = {",
        ...topics.map((t) => `  ${JSON.stringify(t)}: notPorted(${JSON.stringify(t)}, ${JSON.stringify(topicOwner(inv, t))}),`),
        "};",
        "",
    ].join("\n");
}

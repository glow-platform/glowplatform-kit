import { resolveWebhooks } from "../webhooks/declare.js";
import { subscriptionBlocks } from "../webhooks/registry.js";
import { rewriteShopifyConfig } from "../webhooks/toml.js";
import { KIT_OWN_TOPICS } from "./app-module.js";
export const platformUrl = (platformId) => `https://${platformId}.glowplatform.app`;
export const AUTH_CALLBACK = "/_kit/auth/callback";
const tomlString = (s) => JSON.stringify(s);
export function portSubscriptions(source, env, input) {
    const noop = () => undefined;
    const handlers = Object.fromEntries([...input.topics, ...KIT_OWN_TOPICS].map((t) => [t, noop]));
    const resolved = resolveWebhooks({ apiVersion: input.apiVersion, handlers, delivery: { [env]: { pubsubTopic: input.pubsubTopic } } }, { appId: input.appId });
    return rewriteShopifyConfig(source, { blocks: subscriptionBlocks(resolved, env, input.appId), apiVersion: resolved.apiVersion });
}
export function setTomlKey(source, table, key, value) {
    const lines = source.split("\n").map((text) => ({ text }));
    let current = null;
    let lastKeyInTable = -1;
    let tableHeader = -1;
    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].text.trim();
        const header = /^\[\[?\s*([^\]]+?)\s*\]\]?$/.exec(t);
        if (header) {
            current = header[1];
            if (current === table)
                tableHeader = i;
            continue;
        }
        if (current !== table)
            continue;
        if (/^[A-Za-z0-9_-]+\s*=/.test(t))
            lastKeyInTable = i;
        if (new RegExp(`^${key}\\s*=`).test(t)) {
            let end = i;
            if (/=\s*\[/.test(t) && !/\]\s*(#.*)?$/.test(t))
                while (end < lines.length - 1 && !/\]\s*(#.*)?$/.test(lines[end].text.trim()))
                    end++;
            lines.splice(i, end - i + 1, { text: `${key} = ${value}` });
            return lines.map((l) => l.text).join("\n");
        }
    }
    const line = { text: `${key} = ${value}` };
    if (lastKeyInTable >= 0)
        lines.splice(lastKeyInTable + 1, 0, line);
    else if (table !== null && tableHeader >= 0)
        lines.splice(tableHeader + 1, 0, line);
    else if (table !== null)
        lines.push({ text: "" }, { text: `[${table}]` }, line);
    else
        lines.unshift(line);
    return lines.map((l) => l.text).join("\n");
}
export function dropTomlKey(source, key) {
    const lines = source.split("\n");
    const firstTable = lines.findIndex((l) => /^\s*\[/.test(l));
    const idx = lines.findIndex((l, i) => (firstTable === -1 || i < firstTable) && new RegExp(`^\\s*${key}\\s*=`).test(l));
    if (idx >= 0)
        lines.splice(idx, 1);
    return lines.join("\n");
}
const MARK = "# Served by the Glow Platform:";
export function withHeader(source, lines) {
    if (source.includes(MARK))
        return source;
    return [`${MARK} written by \`glow-kit port\` from Gadget's shopify.app.toml.`, ...lines.map((l) => `# ${l}`), "", source.replace(/^(#[^\n]*\n)+\n?/, "")].join("\n");
}
export function withoutHeader(source) {
    return source.startsWith(MARK) ? source.replace(/^(#[^\n]*\n)+\n?/, "") : source;
}
export function pointAtPlatform(source, input) {
    let out = source;
    if (input.clientId)
        out = setTomlKey(out, null, "client_id", tomlString(input.clientId));
    if (input.url) {
        out = setTomlKey(out, null, "application_url", tomlString(input.url));
        out = setTomlKey(out, "auth", "redirect_urls", `[ ${tomlString(`${input.url}${AUTH_CALLBACK}`)} ]`);
    }
    return out;
}

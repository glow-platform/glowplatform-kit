import { createHmac, timingSafeEqual } from "node:crypto";
import { parseShop } from "./shop.js";
export class AppProxyError extends Error {
    reason;
    constructor(reason, detail) {
        super(`app proxy request refused: ${detail}`);
        this.reason = reason;
        this.name = "AppProxyError";
    }
}
export const DEFAULT_APP_PROXY_TOLERANCE_SECONDS = 90;
const SHOPIFY_PARAMS = ["shop", "logged_in_customer_id", "path_prefix", "timestamp", "signature"];
function signedText(query) {
    const values = new Map();
    for (const [key, value] of query) {
        if (key === "signature")
            continue;
        const list = values.get(key);
        if (list)
            list.push(value);
        else
            values.set(key, [value]);
    }
    const pairs = [...values].map(([key, list]) => Buffer.from(`${key}=${list.join(",")}`)).sort(Buffer.compare);
    return Buffer.concat(pairs);
}
const hmacOf = (text, secret) => createHmac("sha256", secret).update(text).digest();
export function signAppProxyQuery(query, secret) {
    return hmacOf(signedText(query), secret).toString("hex");
}
export function verifyAppProxyRequest(url, options) {
    const secrets = (typeof options.apiSecret === "string" ? [options.apiSecret] : [...options.apiSecret]).filter(Boolean);
    if (!secrets.length)
        throw new Error("verifyAppProxyRequest: apiSecret is required");
    const at = url.indexOf("?");
    const query = new URLSearchParams(at < 0 ? "" : url.slice(at + 1));
    const signature = query.get("signature");
    if (!signature)
        throw new AppProxyError("missing", "no signature");
    for (const name of SHOPIFY_PARAMS)
        if (query.getAll(name).length > 1)
            throw new AppProxyError("malformed", `${name} appears more than once`);
    if (!/^[0-9a-f]{64}$/.test(signature))
        throw new AppProxyError("signature", "bad signature");
    const presented = Buffer.from(signature, "hex");
    const text = signedText(query);
    if (!secrets.some((secret) => timingSafeEqual(hmacOf(text, secret), presented)))
        throw new AppProxyError("signature", "bad signature");
    for (const name of SHOPIFY_PARAMS) {
        if (name !== "signature" && text.indexOf(`${name}=`) !== text.lastIndexOf(`${name}=`))
            throw new AppProxyError("malformed", `the signed text names ${name} more than once`);
    }
    const timestamp = query.get("timestamp") ?? "";
    if (!/^\d{1,12}$/.test(timestamp))
        throw new AppProxyError("malformed", "timestamp is missing");
    const age = Math.abs((options.now ?? Date.now()) / 1000 - Number(timestamp));
    if (age > (options.toleranceSeconds ?? DEFAULT_APP_PROXY_TOLERANCE_SECONDS))
        throw new AppProxyError("expired", "timestamp is too far from now");
    const named = query.get("shop");
    const shop = parseShop(named);
    if (!shop || named !== shop)
        throw new AppProxyError("malformed", "shop is not a myshopify.com domain");
    const customer = query.get("logged_in_customer_id") ?? "";
    if (customer && !/^\d{1,20}$/.test(customer))
        throw new AppProxyError("malformed", "logged_in_customer_id is not an id");
    return Object.freeze({ shop, loggedInCustomerId: customer || null, pathPrefix: query.get("path_prefix") || null });
}

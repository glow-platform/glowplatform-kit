import { BlockList, isIP } from "node:net";
export function senderAddress(req, env) {
    const entries = forwardedEntries(req.headers);
    const added = entries.length - (env === "production" ? 2 : 1);
    const sender = addressAt(entries, added);
    if (!sender)
        return req.socketIp ?? "unknown";
    if (env !== "production" || !isCloudflare(sender) || !isPlatformHost(req.headers.host) || madeAtCloudflare(req.headers))
        return sender;
    return addressAt(entries, added - 1) ?? sender;
}
const madeAtCloudflare = (headers) => headers["cf-worker"] !== undefined || headers["cf-biso-devtools"] !== undefined;
export function forwardedEntries(headers) {
    const raw = headers["x-forwarded-for"];
    return (Array.isArray(raw) ? raw.join(",") : (raw ?? "")).split(",").map((s) => s.trim()).filter(Boolean);
}
function addressAt(entries, index) {
    const entry = entries[index]?.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "");
    return entry && isIP(entry) ? entry : undefined;
}
const isPlatformHost = (host) => /^[a-z0-9-]+\.glowplatform\.app(:\d+)?$/i.test(host ?? "");
const CLOUDFLARE_RANGES = [
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
    "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
    "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];
const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
    const [net, bits] = range.split("/");
    cloudflare.addSubnet(net, Number(bits), isIP(net) === 6 ? "ipv6" : "ipv4");
}
const isCloudflare = (ip) => cloudflare.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
export function installSenderAddress(fastify, env) {
    let counted = env !== "dev";
    fastify.addHook("onRequest", (request, _reply, done) => {
        Object.defineProperty(request, "ip", { value: senderOf(request, env), enumerable: true, configurable: true });
        if (!counted) {
            const entries = forwardedEntries(request.headers).length;
            if (entries) {
                counted = true;
                request.log.info({ xffEntries: entries }, "X-Forwarded-For entries on this service's first forwarded request");
            }
        }
        done();
    });
}
export const senderOf = (request, env) => senderAddress({ headers: request.headers, socketIp: request.socket?.remoteAddress }, env);

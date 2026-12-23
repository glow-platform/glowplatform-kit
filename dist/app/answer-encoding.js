import { promisify } from "node:util";
import zlib from "node:zlib";
import { DEFAULT_THRESHOLD_BYTES } from "../compress/index.js";
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
export function pickEncoding(acceptEncoding) {
    const raw = Array.isArray(acceptEncoding) ? acceptEncoding.join(",") : (acceptEncoding ?? "");
    const q = new Map();
    for (const part of raw.split(",")) {
        const [name, ...params] = part.trim().toLowerCase().split(";");
        if (!name)
            continue;
        const qp = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
        const value = qp ? Number(qp.slice(2)) : 1;
        q.set(name, Number.isFinite(value) ? value : 0);
    }
    const accepts = (name) => (q.get(name) ?? q.get("*") ?? 0) > 0;
    if (accepts("br"))
        return "br";
    if (accepts("gzip"))
        return "gzip";
    return null;
}
export async function compressAnswer(body, encoding) {
    if (encoding === "gzip")
        return gzip(body);
    return brotli(body, {
        params: {
            [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
            [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
            [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length,
        },
    });
}
export function precompressed(body, thresholdBytes = DEFAULT_THRESHOLD_BYTES) {
    const raw = Buffer.from(body, "utf8");
    if (raw.length < thresholdBytes)
        return { body };
    return {
        body,
        br: zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT } }),
        gzip: zlib.gzipSync(raw, { level: 9 }),
    };
}
export function withVary(current, value) {
    const list = (Array.isArray(current) ? current.join(",") : String(current ?? "")).split(",").map((s) => s.trim()).filter(Boolean);
    if (!list.some((v) => v.toLowerCase() === value.toLowerCase()))
        list.push(value);
    return list.join(", ");
}
export { DEFAULT_THRESHOLD_BYTES };

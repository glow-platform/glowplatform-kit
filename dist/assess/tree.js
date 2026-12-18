import fs from "node:fs";
import path from "node:path";
const SKIP_DIRS = new Set(["node_modules", ".git", ".gadget", ".cache", ".turbo", ".next", ".vercel", ".wrangler", ".shopify", "coverage", ".glow-kit"]);
const NOTES_DIRS = new Set([".agents", ".claude", ".clinerules", ".codex", ".cursor", ".gemini", ".vscode", ".idea", ".playwright-mcp", "memory-bank", ".github"]);
export function isSecretFile(rel) {
    const base = rel.split("/").at(-1) ?? rel;
    return /^\.env(\..*)?$/i.test(base) || /^\.(npmrc|yarnrc(\.yml)?|netrc|pypirc)$/i.test(base) || /\.(pem|key|p12|pfx|keystore)$/i.test(base) || /^\.dev\.vars$/.test(base);
}
export const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
export function isTestPath(rel) {
    return /(^|\/)(test|tests|__tests__|__mocks__|e2e|fixtures?|test-helpers|test-utils)\//.test(rel) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel) || /(^|\/)vitest\.[^/]*$|(^|\/)jest\.[^/]*$|(^|\/)playwright\.[^/]*$/.test(rel);
}
export function isDocPath(rel) {
    return /\.(md|mdx|txt|rst)$/i.test(rel) || /(^|\/)docs?\//.test(rel);
}
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
export function readTree(root) {
    const abs = path.resolve(root);
    const files = [];
    const symlinks = [];
    const walk = (dir, rel) => {
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
            const r = rel ? `${rel}/${entry.name}` : entry.name;
            const full = path.join(dir, entry.name);
            if (entry.isSymbolicLink()) {
                let target = "";
                try {
                    target = fs.readlinkSync(full);
                }
                catch {
                }
                symlinks.push({ path: r, target });
            }
            else if (entry.isDirectory()) {
                if (SKIP_DIRS.has(entry.name) || NOTES_DIRS.has(entry.name))
                    continue;
                if ((entry.name === "dist" || entry.name === "build") && rel !== "")
                    continue;
                walk(full, r);
            }
            else if (entry.isFile()) {
                files.push(r);
            }
        }
    };
    walk(abs, "");
    files.sort();
    const set = new Set(files);
    const cache = new Map();
    return {
        root: abs,
        files,
        symlinks,
        has: (rel) => set.has(rel),
        read(rel) {
            if (cache.has(rel))
                return cache.get(rel);
            let text = null;
            if (set.has(rel) && !isSecretFile(rel)) {
                try {
                    const full = path.join(abs, rel);
                    const stat = fs.lstatSync(full);
                    if (stat.isFile() && stat.size <= MAX_TEXT_BYTES) {
                        const buf = fs.readFileSync(full);
                        if (!buf.subarray(0, 8192).includes(0))
                            text = buf.toString("utf8");
                    }
                }
                catch {
                    text = null;
                }
            }
            cache.set(rel, text);
            return text;
        },
    };
}
export function lineAt(text, index) {
    let line = 1;
    for (let i = 0; i < index && i < text.length; i++)
        if (text.charCodeAt(i) === 10)
            line++;
    return line;
}
export function exportedLiteral(source, name) {
    const re = new RegExp(`export\\s+const\\s+${name}\\b[^=;]*=\\s*`, "g");
    const m = re.exec(source);
    if (!m)
        return null;
    const start = m.index + m[0].length;
    const end = matchingBracket(source, start);
    if (end === -1)
        return null;
    return { text: source.slice(start, end + 1), line: lineAt(source, start) };
}
export function matchingBracket(src, start) {
    const open = src[start];
    if (open !== "{" && open !== "[")
        return -1;
    const stack = [];
    let i = start;
    while (i < src.length) {
        const c = src[i];
        const n = src[i + 1];
        if (c === "/" && n === "/") {
            const nl = src.indexOf("\n", i);
            i = nl === -1 ? src.length : nl;
            continue;
        }
        if (c === "/" && n === "*") {
            const close = src.indexOf("*/", i + 2);
            i = close === -1 ? src.length : close + 2;
            continue;
        }
        if (c === '"' || c === "'") {
            i++;
            while (i < src.length && src[i] !== c && src[i] !== "\n")
                i += src[i] === "\\" ? 2 : 1;
            i++;
            continue;
        }
        if (c === "`") {
            i++;
            while (i < src.length && src[i] !== "`") {
                if (src[i] === "\\")
                    i += 2;
                else if (src[i] === "$" && src[i + 1] === "{") {
                    const close = matchingBracket(src, i + 1);
                    if (close === -1)
                        return -1;
                    i = close + 1;
                }
                else
                    i++;
            }
            i++;
            continue;
        }
        if (c === "{" || c === "[" || c === "(")
            stack.push(c);
        else if (c === "}" || c === "]" || c === ")") {
            const want = c === "}" ? "{" : c === "]" ? "[" : "(";
            if (stack.pop() !== want)
                return -1;
            if (stack.length === 0)
                return i;
        }
        i++;
    }
    return -1;
}

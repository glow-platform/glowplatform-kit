import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PortError } from "./types.js";
export function yarnSwaps(tree, current, dryRun) {
    const yarns = tree.files.filter((file) => /^extensions\/.+\/yarn\.lock$/.test(file));
    if (tree.has("yarn.lock"))
        yarns.unshift("yarn.lock");
    if (!yarns.length)
        return [];
    const targets = yarns.map((file) => file.replace(/yarn\.lock$/, "package-lock.json"));
    const changes = [];
    const stage = dryRun ? null : fs.mkdtempSync(path.join(fs.realpathSync(tree.root), ".glow-npm-"));
    try {
        for (const [i, yarn] of yarns.entries()) {
            const file = targets[i];
            const manifest = yarn.replace(/yarn\.lock$/, "package.json");
            const fail = (reason) => {
                const rest = targets.filter((t) => t !== file);
                throw new PortError(`could not regenerate ${file} from ${yarn}: ${reason}. No port edits applied.` +
                    (rest.length ? ` Also left unchanged: ${rest.join(", ")}.` : ""));
            };
            const pkg = current(manifest) ?? fail(`missing or unreadable ${manifest}`);
            if (fs.lstatSync(path.join(tree.root, file), { throwIfNoEntry: false }))
                fail("destination already exists, reconcile the two lockfiles first");
            let content;
            if (stage) {
                const cwd = path.join(stage, String(i));
                fs.mkdirSync(cwd);
                fs.writeFileSync(path.join(cwd, "package.json"), pkg);
                fs.copyFileSync(path.join(tree.root, yarn), path.join(cwd, "yarn.lock"));
                if (yarn === "yarn.lock") {
                    for (const rel of tree.files.filter((f) => f.endsWith("/package.json"))) {
                        const text = current(rel);
                        if (text === null)
                            continue;
                        fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
                        fs.writeFileSync(path.join(cwd, rel), text);
                    }
                }
                const result = spawnSync("npm", [
                    "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund",
                    "--fetch-retries=0", "--prefix", cwd, "--cache", path.join(stage, "cache"),
                ], { cwd, encoding: "utf8", timeout: 120_000 });
                if (result.status !== 0) {
                    const code = result.error?.code ?? /npm (?:ERR!|error) code ([A-Z0-9_]+)/.exec(result.stderr)?.[1];
                    fail(`npm install --package-lock-only failed (${code ?? result.signal ?? result.status}). Check network access to the registry and dependency constraints, then retry`);
                }
                try {
                    const text = fs.readFileSync(path.join(cwd, "package-lock.json"), "utf8");
                    const lock = JSON.parse(text);
                    if (lock.lockfileVersion && lock.packages?.[""] && !text.includes(path.basename(stage)))
                        content = text;
                }
                catch {
                }
                if (!content)
                    fail("npm did not produce a valid lockfile");
            }
            changes.push({ file, kind: "create", content, why: [`${dryRun ? "regenerate" : "regenerated"} from ${yarn} with npm`] });
            changes.push({ file: yarn, kind: "remove", why: [`replaced by ${file}`] });
        }
        return changes;
    }
    finally {
        if (stage)
            fs.rmSync(stage, { recursive: true, force: true });
    }
}

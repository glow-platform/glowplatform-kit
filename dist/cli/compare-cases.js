import fs from "node:fs";
import path from "node:path";
import { CasesError, checkCasesFile } from "../compare/cases.js";
import { CasesFileError, readHandBlock, renderCasesFile } from "../compare/cases-file.js";
import { scanAdmin } from "../compare/scan.js";
const USAGE = `compare cases: usage:
  glow-kit compare cases <admin dir, e.g. web> [--out <file.ts>] [--actions <dir>] [--site-prefix <prefix>]
      --out          write the cases file there (kept: its hand-written block); without it, to stdout
      --actions      the App's global actions, to tell which call Shopify (default <admin dir>/../api/actions)
      --site-prefix  what each site starts with (default the admin directory's name: web/routes/index.tsx:74)`;
export async function compareCasesCommand(args) {
    const flags = new Map();
    const positional = [];
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--out" || a === "--actions" || a === "--site-prefix") {
            const v = args[++i];
            if (v === undefined || v.startsWith("--"))
                return usage(`${a} needs a value`);
            flags.set(a, v);
        }
        else if (a === "--help" || a === "-h") {
            process.stdout.write(`${USAGE}\n`);
            return 0;
        }
        else if (a.startsWith("--"))
            return usage(`unknown option ${a.slice(0, 40)}`);
        else
            positional.push(a);
    }
    if (positional.length !== 1)
        return usage("needs exactly one admin directory");
    const dir = positional[0];
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
        return usage(`${dir} is not a directory`);
    const out = flags.get("--out");
    const actions = flags.get("--actions");
    try {
        let hand = null;
        if (out && fs.existsSync(out)) {
            try {
                hand = readHandBlock(fs.readFileSync(out, "utf8"));
            }
            catch (error) {
                if (error instanceof CasesFileError) {
                    process.stderr.write(`compare cases: ${out}: ${error.message}\n`);
                    return 2;
                }
                throw error;
            }
        }
        const scan = scanAdmin(dir, { ...(actions ? { actionsDir: path.resolve(actions) } : {}), ...(flags.has("--site-prefix") ? { sitePrefix: flags.get("--site-prefix") } : {}) });
        const command = ["glow-kit compare cases", dir, ...[...flags].flatMap(([k, v]) => [k, v])].join(" ");
        const rendered = renderCasesFile(scan, { command, hand });
        checkCasesFile({ cases: scan.cases.filter((c) => !rendered.replaced.includes(c.site)), skipped: scan.skipped });
        if (out) {
            fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
            fs.writeFileSync(out, rendered.text);
        }
        else
            process.stdout.write(rendered.text);
        const err = process.stderr;
        err.write(`compare cases: ${scan.files.length} files read in ${dir}: ${scan.cases.length} cases, ${scan.skipped.length} skipped, ${scan.couldNotRead.length} could not read${out ? `; written to ${out}` : ""}\n`);
        if (hand)
            err.write(`compare cases: kept the hand-written block (${hand.caseSites.length} cases, ${hand.skippedSites.length} skipped)${rendered.replaced.length ? `; it replaces the scanned ${rendered.replaced.join(", ")}` : ""}\n`);
        for (const s of rendered.orphaned)
            err.write(`compare cases: the hand-written entry at ${s} has no call there now: check it\n`);
        for (const u of scan.couldNotRead)
            err.write(`compare cases: could not read ${u.site}: ${u.call}: ${u.reason}\n`);
        return 0;
    }
    catch (error) {
        if (error instanceof CasesError) {
            process.stderr.write(`compare cases: ${error.message}\n`);
            return 1;
        }
        process.stderr.write(`compare cases: failed: ${error.message ?? String(error)}\n`);
        return 1;
    }
}
function usage(message) {
    process.stderr.write(`compare cases: ${message}\n${USAGE}\n`);
    return 2;
}

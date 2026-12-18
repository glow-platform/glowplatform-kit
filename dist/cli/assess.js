import fs from "node:fs";
import path from "node:path";
import { assessRepository, AssessError, renderReport } from "../assess/index.js";
import { takeSourceFlag } from "../source/index.js";
const USAGE = "usage: glow-kit assess <path> [--out <dir>] [--json] [--source gadget]";
export function assessCommand(argv) {
    const picked = takeSourceFlag(argv);
    if ("error" in picked)
        return usage(picked.error);
    const sourceGiven = argv.some((a) => a === "--source" || a.startsWith("--source="));
    const args = picked.args;
    let root;
    let out;
    let json = false;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--json")
            json = true;
        else if (a === "--out") {
            out = args[++i];
            if (!out)
                return usage("--out needs a directory");
        }
        else if (a === "-h" || a === "--help") {
            process.stdout.write(USAGE + "\n");
            return 0;
        }
        else if (a.startsWith("-"))
            return usage(`unknown option ${a}`);
        else if (root === undefined)
            root = a;
        else
            return usage(`unexpected argument ${a}`);
    }
    if (!root)
        return usage("name the App's repository");
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory())
        return usage(`${root} is not a directory`);
    let result;
    try {
        result = assessRepository(root, sourceGiven ? { source: picked.source } : {});
    }
    catch (error) {
        if (error instanceof AssessError) {
            process.stderr.write(`assess: ${error.message}\n`);
            return 2;
        }
        throw error;
    }
    const { inventory, report } = result;
    const markdown = renderReport(report);
    const dir = out ?? path.join(root, ".glow-kit", "assess");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
    fs.writeFileSync(path.join(dir, "report.md"), markdown);
    process.stdout.write(json ? JSON.stringify(report, null, 2) + "\n" : markdown);
    process.stderr.write(`assess: ${report.verdict}; wrote ${path.join(dir, "inventory.json")} and ${path.join(dir, "report.md")}\n`);
    return report.verdict === "unsupported" ? 4 : 0;
}
function usage(message) {
    process.stderr.write(`assess: ${message}\n${USAGE}\n`);
    return 2;
}

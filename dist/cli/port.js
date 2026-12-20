import fs from "node:fs";
import { AssessError, PortError, portRepository } from "../port/index.js";
import { takeSourceFlag } from "../source/index.js";
const USAGE = "usage: glow-kit port <path> [--app <id>] [--types <snapshot>] [--client-id <id>] [--pubsub-topic <topic>] [--platform-id <id>]\n" +
    "                     [--dev-client-id <id>] [--dev-name <name>] [--dev-url <url>] [--dev-pubsub-topic <topic>] [--dry-run] [--source gadget]\nConverting yarn.lock files requires npm and registry access. --dry-run stays offline.";
const FLAGS = {
    "--app": "appId",
    "--types": "types",
    "--client-id": "clientId",
    "--pubsub-topic": "pubsubTopic",
    "--platform-id": "platformId",
    "--dev-client-id": "devClientId",
    "--dev-name": "devName",
    "--dev-url": "devUrl",
    "--dev-pubsub-topic": "devPubsubTopic",
};
export function portCommand(argv) {
    const picked = takeSourceFlag(argv);
    if ("error" in picked)
        return usage(picked.error);
    const sourceGiven = argv.some((a) => a === "--source" || a.startsWith("--source="));
    const args = picked.args;
    let root;
    const options = {};
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        const eq = a.indexOf("=");
        const [flag, inline] = a.startsWith("--") && eq > 0 ? [a.slice(0, eq), a.slice(eq + 1)] : [a, undefined];
        if (flag === "--dry-run")
            options.dryRun = true;
        else if (flag in FLAGS) {
            const value = inline ?? args[++i];
            if (!value || value.startsWith("--"))
                return usage(`${flag} needs a value`);
            options[FLAGS[flag]] = value;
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
    if (options.types && !fs.existsSync(options.types))
        return usage(`--types ${options.types} does not exist`);
    let result;
    try {
        result = portRepository(root, options, sourceGiven ? { source: picked.source } : {});
    }
    catch (error) {
        if (error instanceof AssessError || error instanceof PortError) {
            process.stderr.write(`port: ${error.message}\n`);
            return 2;
        }
        throw error;
    }
    const verb = result.dryRun ? "would " : "";
    const say = (s) => process.stdout.write(s + "\n");
    if (!result.changes.length) {
        say(`port: nothing to change in ${root}: ${result.first ? "it is already ported" : "every edit the port makes is already made"}. PORTING.md lists what is left (${result.todos.length} from the port).`);
    }
    else {
        say(`port: ${result.dryRun ? "dry run, nothing written. It would make" : "made"} ${result.changes.length} change${result.changes.length === 1 ? "" : "s"} in ${root} (App id ${result.appId}):`);
        for (const c of result.changes)
            say(`  ${c.kind === "remove" ? `${verb}remove` : c.kind === "create" ? `${verb}write  ` : `${verb}rewrite`} ${c.file}: ${c.why.join("; ")}`);
    }
    for (const f of result.kept)
        say(`  kept    ${f}: edited since the port wrote it, so left as it is`);
    if (result.deliveryBlock) {
        say(`port: app.ts does not declare where the Shopify configs now deliver, so \`glow-kit webhooks toml --check\` fails until it does. Add this to the webhooks block of its defineApp:`);
        for (const line of result.deliveryBlock.split("\n"))
            say(`    ${line}`);
    }
    if (result.changes.length)
        say(`port: ${result.todos.length} item${result.todos.length === 1 ? "" : "s"} the port left, and every finding that needs an agent, are checkboxes in PORTING.md.`);
    return 0;
}
function usage(message) {
    process.stderr.write(`port: ${message}\n${USAGE}\n`);
    return 2;
}

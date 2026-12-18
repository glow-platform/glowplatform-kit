#!/usr/bin/env node
import { spawn } from "node:child_process";
import { writeSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { pickBundle } from "../runtime/pick-bundle.js";
import { withoutTsx } from "../runtime/without-tsx.js";
function runBundleWithoutTsx(file, command, execArgv, env) {
    const args = [...execArgv, file, command];
    const execve = process.execve;
    if (typeof execve === "function")
        execve(process.execPath, [process.execPath, ...args], env);
    const child = spawn(process.execPath, args, { env, stdio: "inherit" });
    const signals = ["SIGTERM", "SIGINT", "SIGHUP"];
    const forward = (signal) => child.kill(signal);
    for (const s of signals)
        process.on(s, forward);
    return new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code, signal) => {
            for (const s of signals)
                process.off(s, forward);
            resolve(code ?? 128 + ((signal && { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 }[signal]) || 1));
        });
    });
}
async function run(argv) {
    const [command, arg] = argv;
    if (command === "start" || command === "worker") {
        const choice = pickBundle(arg, process.env, process.cwd());
        if (choice.use) {
            const plain = withoutTsx(process.execArgv, process.env);
            const note = plain.loaded ? `, without tsx (${plain.dropped.join(", ")}): the bundle is plain JavaScript` : "";
            writeSync(2, `glow-kit: ${command} from the bundle ${choice.record.bundle} (built ${choice.record.builtAt})${note}\n`);
            if (plain.loaded)
                return runBundleWithoutTsx(choice.file, command, plain.execArgv, plain.env);
            const bundle = (await import(pathToFileURL(choice.file).href));
            return bundle.main([command]);
        }
        if (choice.reason)
            process.stderr.write(`glow-kit: not using the bundle: ${choice.reason}; starting from source\n`);
    }
    const { loadTsxForSource } = await import("../runtime/source-loader.js");
    await loadTsxForSource(process.cwd(), withoutTsx(process.execArgv, process.env).loaded);
    const { main } = await import("./main.js");
    return main(argv);
}
run(process.argv.slice(2)).then((code) => {
    if (code >= 0)
        process.exit(code);
}, async (error) => {
    const text = String(error?.stack ?? error);
    const scrub = await import("../app/request-log.js").then((m) => m.redactText, () => (t) => t.replace(/shp(?:at|ua|rt|ca|ss|pa)_[A-Za-z0-9_-]+/g, "[redacted]"));
    process.stderr.write(`glow-kit: ${scrub(text)}\n`);
    process.exit(1);
});

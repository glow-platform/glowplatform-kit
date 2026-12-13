const LOADING_OPTIONS = new Set(["--import", "--loader", "--experimental-loader", "--require", "-r"]);
export function isTsx(spec) {
    const s = spec.replace(/\\/g, "/");
    return /^tsx(\/|$)/.test(s) || /\/node_modules\/tsx\//.test(s);
}
export function splitNodeOptions(text) {
    const out = [];
    let cur = "";
    let started = false;
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted && c === "\\" && i + 1 < text.length) {
            cur += text[++i];
        }
        else if (c === '"') {
            quoted = !quoted;
            started = true;
        }
        else if (c === " " && !quoted) {
            if (started)
                out.push(cur);
            cur = "";
            started = false;
        }
        else {
            cur += c;
            started = true;
        }
    }
    if (started)
        out.push(cur);
    return out;
}
export function dropTsx(args) {
    const kept = [];
    const dropped = [];
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        const eq = a.indexOf("=");
        const name = eq > 0 ? a.slice(0, eq) : a;
        if (LOADING_OPTIONS.has(name)) {
            const inline = eq > 0;
            const value = inline ? a.slice(eq + 1) : args[i + 1];
            if (value !== undefined && isTsx(value)) {
                dropped.push(inline ? a : `${a} ${value}`);
                if (!inline)
                    i++;
                continue;
            }
        }
        kept.push(a);
    }
    return { args: kept, dropped };
}
function quote(arg) {
    return /[ "\\]/.test(arg) ? `"${arg.replace(/(["\\])/g, "\\$1")}"` : arg;
}
export function withoutTsx(execArgv, env) {
    const fromArgv = dropTsx(execArgv);
    const fromEnv = dropTsx(splitNodeOptions(env.NODE_OPTIONS ?? ""));
    const dropped = [...fromEnv.dropped, ...fromArgv.dropped];
    if (!dropped.length)
        return { loaded: false };
    const next = { ...env };
    if (fromEnv.dropped.length) {
        if (fromEnv.args.length)
            next.NODE_OPTIONS = fromEnv.args.map(quote).join(" ");
        else
            delete next.NODE_OPTIONS;
    }
    return { loaded: true, dropped, execArgv: fromArgv.args, env: next };
}

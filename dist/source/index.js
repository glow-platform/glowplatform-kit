import { gadget } from "./gadget/index.js";
export { gadget, GadgetTokenReader, gadgetQuietAndForward, forwardRoute, FORWARD_ROUTE } from "./gadget/index.js";
export const SOURCES = Object.freeze({ gadget });
export const DEFAULT_SOURCE = "gadget";
export class UnknownSourceError extends Error {
    given;
    constructor(given) {
        super(`--source ${JSON.stringify(given.slice(0, 40))} is not a Source the Kit can read (it reads: ${Object.keys(SOURCES).join(", ")})`);
        this.given = given;
        this.name = "UnknownSourceError";
    }
}
export function sourceNamed(name = DEFAULT_SOURCE) {
    const source = Object.hasOwn(SOURCES, name) ? SOURCES[name] : undefined;
    if (!source)
        throw new UnknownSourceError(name);
    return source;
}
export function takeSourceFlag(args) {
    const rest = [];
    let name;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === "--source" || a.startsWith("--source=")) {
            const value = a === "--source" ? args[++i] : a.slice("--source=".length);
            if (value === undefined || value === "")
                return { error: "--source needs a name" };
            if (name !== undefined && name !== value)
                return { error: "--source is given twice" };
            name = value;
        }
        else
            rest.push(a);
    }
    try {
        return { source: sourceNamed(name), args: rest };
    }
    catch (error) {
        return { error: error.message };
    }
}

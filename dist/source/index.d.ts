import type { Source } from "./types.js";
export type * from "./types.js";
export { gadget, GadgetTokenReader, gadgetQuietAndForward, forwardRoute, FORWARD_ROUTE } from "./gadget/index.js";
/** Every Source the Kit can read, by its `--source` name. */
export declare const SOURCES: Readonly<Record<string, Source>>;
/** The Source a command reads when `--source` is not given. */
export declare const DEFAULT_SOURCE = "gadget";
export declare class UnknownSourceError extends Error {
    readonly given: string;
    constructor(given: string);
}
/** The Source named `name` (default `gadget`), or throws UnknownSourceError. */
export declare function sourceNamed(name?: string): Source;
/**
 * Take `--source <name>` (or `--source=<name>`) out of a command's arguments. Returns the Source and the
 * arguments without it, or an error message for the command to print with its usage (exit 2).
 */
export declare function takeSourceFlag(args: readonly string[]): {
    source: Source;
    args: string[];
} | {
    error: string;
};

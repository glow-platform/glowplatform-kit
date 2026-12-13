/** Whether a module named to a loading option is tsx: `tsx`, `tsx/esm`, `tsx/cjs`, or a path into a tsx package. */
export declare function isTsx(spec: string): boolean;
/** Split NODE_OPTIONS as Node does: on spaces, with double quotes keeping a value whole and `\` escaping inside them. */
export declare function splitNodeOptions(text: string): string[];
/** One option list (NODE_OPTIONS split, or process.execArgv) without the options that load tsx, and whether there were any. */
export declare function dropTsx(args: readonly string[]): {
    args: string[];
    dropped: string[];
};
export type WithoutTsx = {
    loaded: false;
} | {
    loaded: true;
    dropped: string[];
    execArgv: string[];
    env: NodeJS.ProcessEnv;
};
/**
 * Whether tsx was loaded into this process by NODE_OPTIONS or by Node's own arguments, and if so the arguments and
 * environment for a Node without it. Every other option is kept as it was, the heap size above all.
 */
export declare function withoutTsx(execArgv: readonly string[], env: NodeJS.ProcessEnv): WithoutTsx;

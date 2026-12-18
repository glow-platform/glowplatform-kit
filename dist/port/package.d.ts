import type { Todo } from "./types.js";
/** Gadget's packages: generated links into `.gadget/`, its React client and app-bridge provider, and its CLI. */
export declare function isGadgetPackage(name: string, spec: string): boolean;
export interface PackageRewrite {
    content: string;
    changes: string[];
    removed: string[];
    todos: Todo[];
}
/**
 * The App's package.json on the Kit: Gadget's packages out, the Kit (its public package) and
 * what an App on it installs in (tsx loads its TypeScript, drizzle-orm its schema,
 * drizzle-kit its migrations), `"type": "module"`, yarn's `resolutions` as npm's `overrides`,
 * and scripts that call Gadget's CLI removed. `usesReactHookForm`: the App imports
 * `@gadgetinc/react`, whose form hooks the Kit re-exports from react-hook-form (a peer).
 */
export declare function rewritePackageJson(text: string, kit: string, usesKitReact: boolean): PackageRewrite;
/** JSON with comments and trailing commas, as tsconfig allows. */
export declare function parseJsonc(text: string): unknown;
/**
 * tsconfig.json extends the Kit's preset (`gadget-server` maps to the Kit's, Bundler resolution),
 * adds the shim's types and the `.ts` imports app.ts makes, and keeps the Kit's `paths` where the
 * App's own would replace them. Comments in the file do not survive (it is written as JSON).
 */
export declare function rewriteTsconfig(text: string, kit: string): {
    content: string;
    changes: string[];
    todos: Todo[];
};
/** .gitignore: the Kit's local output (`.glow-kit/`: the bundle, assess's and the port's records). */
export declare function rewriteGitignore(text: string | null): {
    content: string;
    changes: string[];
};

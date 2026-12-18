import type { Todo } from "./types.js";
/** What `<kit>/react` exports by name: its own hooks and react-hook-form's, which it re-exports. */
export declare const KIT_REACT_EXPORTS: ReadonlySet<string>;
/** The gadget-server shim's exports that are types only: a JavaScript file cannot import them as values. `ActionOptions` is a value too (glow-platform#3276). */
export declare const SHIM_TYPE_ONLY: ReadonlySet<string>;
export interface SourceRewrite {
    content: string;
    /** One line per kind of change made, for the summary. */
    changes: string[];
    todos: Todo[];
}
export interface SourceContext {
    kit: string;
    /** Repository-relative path of the App's session.ts, when the port writes one (null: useGadget is not rewritten). */
    sessionModule: string | null;
}
/** Rewrite one source file. `file` is repository-relative. */
export declare function rewriteSource(file: string, text: string, ctx: SourceContext): SourceRewrite;
/** `index.html`: Gadget's injected config, reset stylesheet and performance script come out; the reset's two rules go inline. */
export declare function rewriteIndexHtml(text: string): {
    content: string;
    changes: string[];
};
/** The template-shaped `web/api` Gadget writes: the client package's `Client`, constructed once. Null when the file is anything more. */
export declare function isGadgetClientFile(text: string): boolean;
/** `web/api.ts`: the Kit's browser client, sending App Bridge's session token. The same file PriceGlow's and JourneyGlow's ports wrote. */
export declare function kitClientFile(kit: string, js: boolean): string;
/** `session.ts`: what `useGadget()` told the admin (is there a session yet?), from App Bridge's token. */
export declare function sessionFile(apiModule: string): string;
/** An extensionless import path from `from` to `to`, both repository-relative. */
export declare function relativeModule(from: string, to: string): string;

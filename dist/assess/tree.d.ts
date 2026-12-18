/** Never opened: these can hold tokens and passwords (`.env`, `.env.production`, `.npmrc`, …). */
export declare function isSecretFile(rel: string): boolean;
export declare const SOURCE_FILE: RegExp;
export declare function isTestPath(rel: string): boolean;
export declare function isDocPath(rel: string): boolean;
export interface Tree {
    root: string;
    /** Every regular file, repository-relative with `/`, sorted. Build output, installed packages and notes folders are left out. */
    files: string[];
    /** Symlinks, never followed: where each one is and what it points at (as written). */
    symlinks: Array<{
        path: string;
        target: string;
    }>;
    has(rel: string): boolean;
    /** The file's text, or null for a secret file, a binary file, one over the size cap, or one that is not there. */
    read(rel: string): string | null;
}
export declare function readTree(root: string): Tree;
/** 1-based line of a character offset. */
export declare function lineAt(text: string, index: number): number;
/**
 * The source text of the literal assigned by `export const <name> ... = { ... }`
 * (or `[ ... ]`), cut at its matching bracket, and the line it starts on. Null
 * when the file has no such export or its value is not a bracketed literal.
 * The text is only cut out here; `evaluateLiteral` reads it.
 */
export declare function exportedLiteral(source: string, name: string): {
    text: string;
    line: number;
} | null;
/** Index of the bracket that closes the one at `start`, skipping strings, templates and comments; -1 if none. */
export declare function matchingBracket(src: string, start: number): number;

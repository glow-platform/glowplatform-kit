import type { AdminScan } from "./scan.js";
export declare const HAND_BEGIN = "// <glow-kit compare cases: hand-written>";
export declare const HAND_END = "// </glow-kit compare cases: hand-written>";
export declare const GENERATED_MARK = "// Written by `glow-kit compare cases`";
export declare class CasesFileError extends Error {
    name: string;
}
export interface HandBlock {
    /** The text between the markers, as it was. */
    text: string;
    caseSites: string[];
    skippedSites: string[];
}
/** The hand-written block of a file this command wrote before. Throws when the file is not one of ours. */
export declare function readHandBlock(existing: string): HandBlock;
/** A literal as TypeScript, on one line when it fits in `width`, else one entry a line. */
export declare function printLiteral(v: unknown, indent?: string, width?: number): string;
export interface RenderResult {
    text: string;
    /** Scanned entries a hand entry replaced, by site. */
    replaced: string[];
    /** Hand entries whose site the scan no longer finds a call at. */
    orphaned: string[];
}
/** The whole cases file from a scan and the hand block (an empty one when there is none yet). */
export declare function renderCasesFile(scan: AdminScan, opts: {
    command: string;
    hand?: HandBlock | null;
}): RenderResult;

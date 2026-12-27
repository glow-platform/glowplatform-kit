import { type Tree } from "../assess/tree.js";
export interface ReadNote {
    file: string;
    line: number;
    detail: string;
}
export interface ReadsReport {
    /** Reads that state no size: the check fails on any. */
    unsized: ReadNote[];
    /** Reads the scan could not follow: for a person to look at. */
    unchecked: ReadNote[];
    /** Reads marked `check-reads-ok: <reason>`; `detail` is the reason. */
    marked: ReadNote[];
    /** Files read. */
    files: number;
}
/** The files the check reads: the App's own source, without its tests and type declarations. */
export declare function isReadSource(file: string): boolean;
/** Check one file's text. `file` picks the syntax (.ts, .tsx, .js, …) and names the results. */
export declare function checkReadsSource(file: string, text: string): Omit<ReadsReport, "files">;
/** Check every source file of a tree that is already read. */
export declare function checkReadsTree(tree: Tree): ReadsReport;
export declare function checkReads(dir: string): ReadsReport;
export declare function formatReads(report: ReadsReport): string;

import { type Finding } from "./findings.js";
import type { Inventory } from "./inventory.js";
export declare const REPORT_FORMAT = "glow-kit.assess-report/v1";
/**
 * `script`: everything found moves by script. `agent`: it moves, with agent work at the
 * places listed and the differences in behaviour a person should know. `unsupported`:
 * the Kit has no answer yet for something the App does.
 */
export type Verdict = "script" | "agent" | "unsupported";
export interface Size {
    models: {
        app: number;
        shopify: number;
    };
    actions: {
        model: number;
        global: number;
    };
    schedules: number;
    extensions: number;
    routes: number;
}
export interface Step {
    /** `source-key`, `protected-customer-data`, `deploy-token`, `secret`, `setting`. */
    kind: string;
    /** The name the person is asked for (a secret's name, never its value). */
    name: string;
    why: string;
}
export interface Report {
    format: typeof REPORT_FORMAT;
    source: Inventory["source"];
    verdict: Verdict;
    size: Size;
    findings: Finding[];
    steps: Step[];
}
export declare function buildReport(inv: Inventory, findings: Finding[], protectedData: string[]): Report;
export declare function sizeOf(inv: Inventory): Size;
/** The report as Markdown, for a person. Locations past `maxAt` per finding are counted, not listed. */
export declare function renderReport(r: Report, opts?: {
    maxAt?: number;
}): string;

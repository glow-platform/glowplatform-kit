import type { Source } from "../source/types.js";
import { type Report } from "./report.js";
import type { Inventory } from "./inventory.js";
export * from "./inventory.js";
export { RULES, FRONT_DOOR_MS, type Category, type Code, type Finding, type Rule } from "./findings.js";
export { REPORT_FORMAT, buildReport, renderReport, sizeOf, type Report, type Size, type Step, type Verdict } from "./report.js";
export { KIT_MAX_TIMEOUT_MS, KIT_TRANSACTION_MS, SHIM_EXPORTS, gellyScope } from "./gadget.js";
export declare class AssessError extends Error {
}
export interface Assessment {
    inventory: Inventory;
    report: Report;
}
/**
 * Read the App at `root` with its Source's inventory reader: the one given (`--source`), or the first
 * registered Source that recognises the tree (Gadget, the only one). Throws AssessError when none does.
 */
export declare function assessRepository(root: string, options?: {
    source?: Source;
}): Assessment;

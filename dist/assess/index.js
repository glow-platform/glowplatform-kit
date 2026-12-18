import { createRequire } from "node:module";
import { SOURCES } from "../source/index.js";
import { protectedData } from "./gadget.js";
import { buildReport } from "./report.js";
import { readTree } from "./tree.js";
export * from "./inventory.js";
export { RULES, FRONT_DOOR_MS } from "./findings.js";
export { REPORT_FORMAT, buildReport, renderReport, sizeOf } from "./report.js";
export { KIT_MAX_TIMEOUT_MS, KIT_TRANSACTION_MS, SHIM_EXPORTS, gellyScope } from "./gadget.js";
const pkg = createRequire(import.meta.url)("../../package.json");
export class AssessError extends Error {
}
export function assessRepository(root, options = {}) {
    const tree = readTree(root);
    const source = [options.source ?? Object.values(SOURCES)].flat().find((s) => s.inventory.recognises(tree));
    if (!source)
        throw new AssessError(`${root}: not an App the Kit can read (no settings.gadget.ts, api/models or api/actions, and no gadget-server dependency)`);
    const { inventory, findings } = source.inventory.read(tree, `${pkg.name}@${pkg.version}`);
    return { inventory, report: buildReport(inventory, findings, protectedData(inventory)) };
}

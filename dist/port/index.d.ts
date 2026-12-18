import { AssessError } from "../assess/index.js";
import type { Source } from "../source/types.js";
import type { Change, PortOptions, Todo } from "./types.js";
export type { Change, ChangeKind, PortCode, PortOptions, Todo } from "./types.js";
export { PORT_CODES } from "./types.js";
export { AGENTS_END, AGENTS_FILE, AGENTS_START, agentsSection, playbookPath, withAgentsSection } from "./agents-md.js";
export { PLAYBOOK } from "./porting-md.js";
export { KIT_REACT_EXPORTS, SHIM_TYPE_ONLY, rewriteSource, rewriteIndexHtml, isGadgetClientFile } from "./source.js";
export { rewritePackageJson, rewriteTsconfig } from "./package.js";
export declare const RECORD_FORMAT = "glow-kit.port-record/v1";
/** Where the port keeps what it read and wrote, inside the App. `.glow-kit/` is ignored by git, and by assess's reader. */
export declare const RECORD_DIR = ".glow-kit/port";
export declare class PortError extends Error {
}
export interface PortResult {
    /** The changes made (or, in a dry run, that would be made). */
    changes: Change[];
    /** Files the port wrote earlier and someone has edited since: left alone. */
    kept: string[];
    todos: Todo[];
    /** The first run (no record yet). */
    first: boolean;
    dryRun: boolean;
    appId: string;
}
/**
 * Port the Gadget App at `root`. Throws PortError for a usage problem, AssessError when it is not an App the Kit
 * can read. `seam.source` is the Source whose inventory reader reads the App (default: the one that recognises it).
 */
export declare function portRepository(root: string, options?: PortOptions, seam?: {
    source?: Source;
}): PortResult;
export { AssessError };

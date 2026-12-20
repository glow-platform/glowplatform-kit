import type { Tree } from "../assess/tree.js";
import { type Change } from "./types.js";
export declare function yarnSwaps(tree: Tree, current: (file: string) => string | null, dryRun: boolean): Change[];

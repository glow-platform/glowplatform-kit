import { type GadgetPermissions } from "./permissions.js";
import { type ModelMeta } from "./schema.js";
export type FilterModel = Pick<ModelMeta, "name" | "typename" | "scope">;
/** A grant whose filter the Kit cannot honour: one line that names it, and which repair fits. */
export interface FilterProblem {
    line: string;
    repair: keyof typeof REPAIRS;
}
declare const REPAIRS: {
    predicate: string;
    file: string;
    action: string;
    via: string;
    global: string;
};
/** What to do about these problems; said once, after the list. */
export declare function filterRemedy(problems: readonly FilterProblem[]): string;
/** A grant's filter as a message may show it. Only a path: Gelly written in its place could hold anything. */
export declare function shownFilter(filter: unknown): string;
/**
 * Why the Kit cannot honour a filter with this text on `model` (null: a global action), or null when it can. The one
 * reading of a filter: startup, check-portability, compare and assess all ask here.
 */
export declare function filterRefusal(source: string, model: FilterModel | null): {
    reason: string;
    repair: FilterProblem["repair"];
} | null;
/**
 * `shopifySync.run` and `.abort` are served although the model is not in the manifest (port-schema leaves it out): the
 * engine hands them to the Kit's sync, which keeps a Shop's session to its own Shop. So their filter counts too, and
 * Gadget's usual one is the one the Kit keeps to.
 */
export declare const UNPORTED_SYNC: FilterModel;
export declare const isUnportedSync: (model: string, action: string | null) => boolean;
/** A role's or an action's name as a message may show it: it is the App's text, and a message is one line. */
export declare const shownName: (name: string) => string;
/** Every grant whose filter the Kit cannot honour. */
export declare function grantFilterProblems(permissions: GadgetPermissions | undefined, models: Iterable<FilterModel>, root: string): Promise<FilterProblem[]>;
/** The first of these folders that holds any of the filter files the permissions name, else the first. */
export declare function filterRoot(permissions: GadgetPermissions, models: Iterable<FilterModel>, folders: [string, ...string[]]): Promise<string>;
/** Startup's half: throws with every problem at once, on one line (a container's log splits lines). */
export declare function refuseUnsupportedFilters(permissions: GadgetPermissions | undefined, models: Iterable<FilterModel>, root: string): Promise<void>;
/** Where an App keeps its permissions, as Gadget writes them (assess looks in the same places). */
export declare const PERMISSIONS_FILES: string[];
/**
 * check-portability's half: the conventional data files, without importing or starting the App. `problems` are the
 * ones startup would refuse with. `unread` says why the grants could not be inspected: only startup decides then.
 * `unseen` says why the filter files could not be looked for where the start will: the check fails on it.
 */
export declare function checkPermissionFiles(root: string): Promise<{
    problems: FilterProblem[];
    unread?: string;
    unseen?: string;
}>;
export {};

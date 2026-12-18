import type { GadgetPermissions } from "./permissions.js";
import type { ModelMeta } from "./schema.js";
type FilterModel = Pick<ModelMeta, "name" | "typename" | "scope">;
/** Inspect the actual runtime grants. Models absent from the manifest are unreachable. */
export declare function grantFilterWarnings(permissions: GadgetPermissions | undefined, models: Iterable<FilterModel>, root: string): Promise<string[]>;
/** check-portability's conventional data files; never imports or starts the App. */
export declare function checkPermissionFiles(root: string): Promise<string[]>;
export {};

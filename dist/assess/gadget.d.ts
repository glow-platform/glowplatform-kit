import { type FilterModel } from "../compat/grant-filters.js";
import { type Finding } from "./findings.js";
import { type Inventory } from "./inventory.js";
import { type Tree } from "./tree.js";
/** The Kit's limit on one action's transaction: `MAX_TRANSACTION_MS` in src/compat/tx.ts (a test keeps them equal). */
export declare const KIT_TRANSACTION_MS = 8000;
/** The longest `timeoutMS` the Kit accepts: `MAX_HANDLER_TIMEOUT_MS` in src/jobs/enqueue.ts (a test keeps them equal). */
export declare const KIT_MAX_TIMEOUT_MS: number;
/**
 * What the Kit's `gadget-server` shim exports (src/compat/gadget-server/index.ts; a test keeps the
 * two equal). An App's import of any other name from `gadget-server` needs rewriting.
 */
export declare const SHIM_EXPORTS: ReadonlySet<string>;
export interface GadgetRead {
    inventory: Inventory;
    findings: Finding[];
}
/** True when the tree looks like a Gadget App: its settings file, its api folder, or `gadget-server` in package.json. */
export declare function isGadgetApp(tree: Tree): boolean;
export declare function readGadgetApp(tree: Tree, generatedBy: string): GadgetRead;
/**
 * What a Gelly filter limits rows to. Shop scope is what the App's start accepts, read by the same code
 * (`filterRefusal`): `on` is the model as the port will know it, null for a global action. Without it (a schema that
 * could not be read), the exact form with any Shop column passes, and the start decides.
 */
export declare function gellyScope(source: string, model: string | null, on?: FilterModel | null): "shop" | "customer" | "other";
/** Whether a Shopify config's text declares its storefront network access, and not with the Source's host. */
export declare function declaresNetworkAccess(text: string): boolean;
/** Topics whose deliveries carry protected customer data, and Shopify models that copy it. */
export declare function protectedData(inv: Inventory): string[];

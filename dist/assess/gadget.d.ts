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
 * What a Gelly filter limits rows to. Shop scope is the one form the Kit honours (it applies the
 * manifest's Shop scope to every filtered grant): a single `where <field> == $session.shopId`, where
 * the field is the model's Shop link (`shopId`, `shop`, `shopifyShopId`, …) or `id` on the Shop model.
 */
export declare function gellyScope(source: string, model: string | null): "shop" | "customer" | "other";
/** Topics whose deliveries carry protected customer data, and Shopify models that copy it. */
export declare function protectedData(inv: Inventory): string[];

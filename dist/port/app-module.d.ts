import type { Inventory, ModelEntry } from "../assess/index.js";
import type { Todo } from "./types.js";
/** The Kit answers app/uninstalled itself (it runs the shopifyShop uninstall action): an App's own handler is refused. */
export declare const KIT_OWN_TOPICS: readonly string[];
export interface AppModuleInput {
    inventory: Inventory;
    kit: string;
    appId: string;
    /** accessControl/permissions.gadget.ts is in the tree. */
    permissions: boolean;
    delivery: {
        production?: string;
        dev?: string;
    };
    /** The tree's files, to name the admin's build config. */
    files: readonly string[];
}
/** Topics a handler is written for: every one the App receives, less the compliance topics and the Kit's own. */
export declare function handlerTopics(inv: Inventory): string[];
/** The webhook `api_version` the App is written for: the one it declares, else the Kit's. */
export declare function apiVersionOf(inv: Inventory): string;
/** What wrote the topic's rows on Gadget: the action it triggers, else the Shopify model it names. */
export declare function topicOwner(inv: Inventory, topic: string): string;
/** `products/update` → shopifyProduct; `app_subscriptions/update` → shopifyAppSubscription. Null when the App has no such model. */
export declare function modelForTopic(models: ModelEntry[], topic: string): ModelEntry | null;
export declare function appModule(input: AppModuleInput, todos: Todo[]): string;
/** kit/webhooks.ts: a handler per topic, each a stub that fails (so the inbox keeps the event) and names what wrote it on Gadget. */
export declare function webhooksModule(inv: Inventory, kit: string): string;

export interface GadgetServerAlias {
    find: RegExp;
    replacement: string;
}
/** Vite's `resolve.alias` entries that send `gadget-server` and `gadget-server/shopify` to the Kit's compat module. */
export declare function gadgetServerAlias(): GadgetServerAlias[];

import type { GadgetInternalSource } from "../../export/gadget.js";
import type { ShopListing, ShopTokens, TokenReader } from "../types.js";
/** The Gadget model and the only fields read from it. */
export declare const SHOP_MODEL = "shopifyShop";
/** Without a token: how Shops are found. */
export declare const SHOP_LIST_SELECT: readonly ["id", "myshopifyDomain", "state"];
/**
 * The domain, the install state and the token fields, nothing else. The state is read again with the tokens
 * (glow-platform#168, item 5): a Shop that uninstalled between the listing and this read is not imported.
 */
export declare const TOKEN_SELECT: readonly ["myshopifyDomain", "state", "accessToken", "refreshToken", "accessTokenExpiresAt", "refreshTokenExpiresAt"];
/** What the token reader needs of the Internal API source (a test may pass a fake with these three). */
export type GadgetShopSource = Pick<GadgetInternalSource, "listPage" | "requests" | "label"> & Partial<Pick<GadgetInternalSource, "setRequestGate">>;
export declare class GadgetTokenReader implements TokenReader {
    private readonly source;
    constructor(source: GadgetShopSource);
    get label(): string;
    requests(): Record<string, number>;
    setRequestGate(gate: (() => void) | undefined): void;
    listShops(): AsyncIterable<ShopListing[]>;
    readTokens(shops: ReadonlyArray<{
        id: string;
    }>): Promise<ShopTokens[]>;
}

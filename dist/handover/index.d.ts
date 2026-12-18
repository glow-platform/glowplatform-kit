import { type GadgetShopSource } from "../source/gadget/tokens.js";
import type { TokenReader } from "../source/types.js";
import { type HandoverReport, type TokenHandoverOptions } from "./run.js";
export { runTokenHandover, scrubText, HandoverError, BOUNDARIES, DEFAULT_MAX_REQUESTS, DEFAULT_TOKEN_BATCH, REFRESHES } from "./run.js";
export type { Boundary, HandoverReport, ShopReport, Skipped, TokenHandoverOptions } from "./run.js";
export { SHOP_MODEL, SHOP_LIST_SELECT, TOKEN_SELECT, GadgetTokenReader } from "../source/gadget/tokens.js";
export { HANDOVER_SCHEMA_SQL, HANDOVER_SCHEMA_COLUMNS, HANDOVER_TABLE, HANDOVER_STATES } from "./schema.js";
export type { HandoverState } from "./schema.js";
export type { TokenReader, ShopListing, ShopTokens } from "../source/types.js";
/** The handover's options: a token reader, or (as before #3274) a Gadget Internal API source, read with Gadget's. */
export type HandoverOptions = Omit<TokenHandoverOptions, "tokens"> & ({
    tokens: TokenReader;
    source?: never;
} | {
    source: GadgetShopSource;
    tokens?: never;
});
/** Run the handover. A `source` is a Gadget Internal API source (GadgetInternalSource), read with GadgetTokenReader. */
export declare function runHandover(o: HandoverOptions): Promise<HandoverReport>;

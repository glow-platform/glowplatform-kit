import { isGadgetApp, readGadgetApp } from "../../assess/gadget.js";
import { GadgetInternalSource } from "../../export/gadget.js";
import type { SourceConnection } from "../types.js";
import { GadgetTokenReader } from "./tokens.js";
export declare const gadget: {
    name: string;
    title: string;
    inventory: {
        recognises: typeof isGadgetApp;
        read: typeof readGadgetApp;
    };
    rows: (c: SourceConnection) => GadgetInternalSource;
    tokens: (c: SourceConnection) => GadgetTokenReader;
    quiet: import("../types.js").QuietAndForward;
};
export { GadgetTokenReader, SHOP_MODEL, SHOP_LIST_SELECT, TOKEN_SELECT, type GadgetShopSource } from "./tokens.js";
export { gadgetQuietAndForward, forwardRoute, FORWARD_ROUTE } from "./quiet.js";

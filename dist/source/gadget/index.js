import { isGadgetApp, readGadgetApp } from "../../assess/gadget.js";
import { GadgetInternalSource } from "../../export/gadget.js";
import { gadgetQuietAndForward } from "./quiet.js";
import { GadgetTokenReader } from "./tokens.js";
function internalSource(c) {
    return new GadgetInternalSource({
        app: c.app,
        environment: c.environment,
        key: c.key,
        ...(c.fetch ? { fetch: c.fetch } : {}),
        ...(c.attempts !== undefined ? { attempts: c.attempts } : {}),
        ...(c.backoffMs !== undefined ? { backoffMs: c.backoffMs } : {}),
    });
}
export const gadget = {
    name: "gadget",
    title: "Gadget",
    inventory: { recognises: isGadgetApp, read: readGadgetApp },
    rows: (c) => internalSource(c),
    tokens: (c) => new GadgetTokenReader(internalSource(c)),
    quiet: gadgetQuietAndForward,
};
export { GadgetTokenReader, SHOP_MODEL, SHOP_LIST_SELECT, TOKEN_SELECT } from "./tokens.js";
export { gadgetQuietAndForward, forwardRoute, FORWARD_ROUTE } from "./quiet.js";

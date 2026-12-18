import { fileURLToPath } from "node:url";
import { ownGadgetServerUrl } from "../../runtime/source-loader.js";
export function gadgetServerAlias() {
    return [{ find: /^gadget-server(\/shopify)?$/, replacement: fileURLToPath(ownGadgetServerUrl()) }];
}

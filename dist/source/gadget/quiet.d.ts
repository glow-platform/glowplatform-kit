import type { QuietAndForward } from "../types.js";
/** The route file the forward is written to, in the Gadget App's repository. */
export declare const FORWARD_ROUTE = "api/routes/GET-[...].js";
/** The forwarding route's source. The path is appended to a fixed origin, so a request cannot pick another host. */
export declare function forwardRoute(to: string): string;
export declare const gadgetQuietAndForward: QuietAndForward;

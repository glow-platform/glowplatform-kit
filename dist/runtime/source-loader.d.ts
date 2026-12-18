/** The two names a Gadget App imports its server helpers by. */
export declare const GADGET_SERVER_SPECIFIERS: readonly string[];
/** What both resolve to: the Kit's compat module, by the name the App installed the Kit under. */
export declare const GADGET_SERVER_TARGET: string;
export declare function isGadgetServer(specifier: string): boolean;
/** This Kit's own compat module, for an importer that cannot resolve the Kit by name (it is not installed beside it). */
export declare function ownGadgetServerUrl(): string;
/** Teach Node that `gadget-server` is the Kit's compat module, once per process, before App source is imported. */
export declare function registerGadgetServerResolve(): void;
/**
 * Load the App's tsx, as `--import=tsx` would, unless a loader already did. Resolved from `cwd` (the
 * App's own dependency, as the README asks), so a Kit without tsx in its own dependencies changes
 * nothing; with none installed this does nothing and Node's own type stripping is all there is.
 * Returns what it did, for a test.
 */
export declare function loadTsxForSource(cwd: string, alreadyLoaded: boolean): Promise<"loaded" | "already" | "absent">;

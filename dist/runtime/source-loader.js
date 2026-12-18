import { createRequire, register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { KIT_PACKAGE } from "../kit-package.js";
export const GADGET_SERVER_SPECIFIERS = ["gadget-server", "gadget-server/shopify"];
export const GADGET_SERVER_TARGET = `${KIT_PACKAGE}/compat/gadget-server`;
export function isGadgetServer(specifier) {
    return GADGET_SERVER_SPECIFIERS.includes(specifier);
}
export function ownGadgetServerUrl() {
    const here = fileURLToPath(import.meta.url);
    return pathToFileURL(path.join(path.dirname(here), "..", "compat", "gadget-server", `index${path.extname(here)}`)).href;
}
const HOOK = `
let target, own;
export function initialize(data) { target = data.target; own = data.own; }
const missing = (e) => e && (e.code === "ERR_MODULE_NOT_FOUND" || e.code === "ERR_PACKAGE_PATH_NOT_EXPORTED");
export async function resolve(specifier, context, next) {
  if (specifier !== "gadget-server" && specifier !== "gadget-server/shopify") return next(specifier, context);
  try { return await next(specifier, context); } catch (e) { if (!missing(e)) throw e; }
  try { return await next(target, context); } catch (e) { if (!missing(e)) throw e; }
  return { url: own, shortCircuit: true };
}
`;
let registered = false;
export function registerGadgetServerResolve() {
    if (registered)
        return;
    registered = true;
    register(`data:text/javascript,${encodeURIComponent(HOOK)}`, { data: { target: GADGET_SERVER_TARGET, own: ownGadgetServerUrl() } });
}
export async function loadTsxForSource(cwd, alreadyLoaded) {
    if (alreadyLoaded)
        return "already";
    let entry;
    try {
        entry = createRequire(path.join(cwd, "package.json")).resolve("tsx");
    }
    catch {
        return "absent";
    }
    await import(pathToFileURL(entry).href);
    return "loaded";
}

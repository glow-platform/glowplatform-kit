import type { ModelDefinition } from "../assess/inventory.js";
import type { GadgetModelFile, GadgetModelSchema, SchemaModel } from "./types.js";
/**
 * The JSON value of one plain literal's source text (`{ ... }`, `[ ... ]`), read
 * in the capability-free context described above. Throws when the text is not
 * a literal on its own: it names an import, a variable or anything the context
 * does not hold. `glow-kit assess` reads action `options` and the permissions
 * and settings files through this too, so no repository code runs any other way.
 */
export declare function evaluateLiteral(body: string, file: string): unknown;
export declare function parseGadgetSchema(source: string, file?: string): GadgetModelSchema;
/** Every `<modelsDir>/<model>/schema.gadget.ts`, sorted by model name. */
export declare function loadGadgetModels(modelsDir: string): GadgetModelFile[];
/**
 * A Gadget model schema as the inventory's model definition (glow-platform#3274): the schema file's object
 * without its `type`, which says only which Gadget schema version wrote it. Nothing else is dropped, so
 * `port-schema` reads the same model from the inventory as from the file.
 */
export declare function definitionOf(schema: GadgetModelSchema): ModelDefinition;
/** Gadget's schema front end: `api/models`' files as the inventory's models, which `portSchemaFromInventory` reads. */
export declare function inventoryModelsOf(files: GadgetModelFile[]): SchemaModel[];

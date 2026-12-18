export declare const INVENTORY_FORMAT = "glow-kit.inventory/v1";
/** Where a thing is declared: a repository-relative path and a 1-based line. */
export interface At {
    file: string;
    line: number;
}
export interface Inventory {
    format: typeof INVENTORY_FORMAT;
    /** The command and Kit version that wrote it, e.g. `glow-kit assess 0.18.0`. */
    generatedBy: string;
    source: SourceInfo;
    app: AppInfo;
    models: ModelEntry[];
    /** Every relationship field, flattened, for readers that walk the graph. */
    relations: RelationEntry[];
    actions: ActionEntry[];
    schedules: ScheduleEntry[];
    routes: RouteEntry[];
    roles: RoleEntry[];
    /** Null when the App has no Shopify app config and no Shopify connection. */
    shopify: ShopifyInfo | null;
    /** Services the Source connects the App to by configuration, not code: `shopify`, `sentry`, … */
    connections: string[];
    extensions: ExtensionEntry[];
    admin: AdminInfo;
    /** Every environment variable name the code reads, with where. Names only. */
    env: EnvEntry[];
}
export interface SourceInfo {
    /** `gadget` today. A later Source adds its own name. */
    kind: string;
    /** The Source's own name for the App (Gadget's app slug), when the tree says it. */
    slug: string | null;
    /** The Source's framework version (Gadget's `frameworkVersion`), when declared. */
    frameworkVersion: string | null;
}
export interface AppInfo {
    /** `name` in the root package.json. */
    name: string | null;
    /** From `packageManager` in package.json, else from the lockfile; null when neither says. */
    packageManager: string | null;
    /** Every lockfile in the tree, extensions' included. */
    lockfiles: string[];
    /** `engines.node`, `.nvmrc` or `.tool-versions`, as written. */
    node: string | null;
}
export interface ModelEntry {
    name: string;
    /** `app`: the App's own data. `shopify`: a copy of Shopify data the Source keeps in sync. */
    kind: "app" | "shopify";
    /** Folders between the models root and the model, for a Source that nests models (empty when flat). */
    namespace: string[];
    at: At;
    fields: FieldEntry[];
    /** The model's actions, by name (details in `actions`). */
    actions: string[];
    /**
     * The model's whole definition, what `port-schema` turns into tables (glow-platform#3274): absent when the
     * reader could not read it (an `assess` finding says why). Optional, so an inventory written before it
     * still reads.
     */
    definition?: ModelDefinition;
    source?: Record<string, unknown>;
}
/**
 * A model as `port-schema` reads it, in the Kit's vocabulary, which is Gadget's model schema
 * (`schema.gadget.ts`) without its `type`. A Source with another schema language (Prisma's `schema.prisma`,
 * say) writes its models in this shape, and `port-schema --inventory` writes the same files from it.
 */
export interface ModelDefinition {
    /**
     * The model's storage key. A Shopify model's is `DataModel-Shopify-<Resource>`, which is how `port-schema`
     * knows the Shopify resource it copies; any other is kept in the manifest and used for nothing else.
     */
    storageKey: string;
    comment?: string;
    /** `false` when the model has no search index. */
    searchIndex?: boolean;
    /** Each field by name: `type` from FIELD_TYPES, and the type's settings (`validations`, `default`, `options`, `parent`, …). */
    fields: Record<string, FieldDefinition>;
    /** A Shopify model's fields the Shopify connection fills, by name (`true`, or its options). */
    shopify?: {
        fields?: Record<string, true | Record<string, unknown>>;
    };
}
/** One field's definition: a FIELD_TYPES type and its settings, as a Gadget schema file writes them. */
export interface FieldDefinition {
    type: string;
    [setting: string]: unknown;
}
export interface FieldEntry {
    name: string;
    /** A Kit field type, `shopify` for a field the Shopify connection owns (its type is not in the tree), or `other`. */
    type: string;
    required: boolean;
    unique: boolean;
    /** Enum options, when the field has them. */
    options?: string[];
    /** For a relationship field: its target. */
    relation?: Omit<RelationEntry, "model" | "field">;
    source?: Record<string, unknown>;
}
export interface RelationEntry {
    model: string;
    field: string;
    kind: "belongsTo" | "hasMany" | "hasOne" | "hasManyThrough";
    target: string;
    /** hasMany/hasOne: the child's belongsTo field. hasManyThrough: the join model's field that points back. */
    inverseField?: string;
    /** hasManyThrough: the join model and its field that points at the target. */
    through?: {
        model: string;
        targetField: string;
    };
}
/** An action the App has a file for. A model's default create/update/delete without a file are not listed. */
export interface ActionEntry {
    name: string;
    /** The model it acts on; null for a global action. */
    model: string | null;
    /** Folders between the actions root and the file (a namespaced global action); empty when flat. */
    namespace: string[];
    at: At;
    /** What starts it. */
    triggers: {
        /** Callable through the App's API. */
        api: boolean;
        /** How many schedules start it (details in `schedules`). */
        schedules: number;
        /** Shopify webhook topics that start it. */
        webhooks: string[];
        /** Any other trigger, by the Source's name. */
        other: string[];
    };
    /** The declared time limit in ms, or null for the Source's default. */
    timeoutMs: number | null;
    /** Whether its writes run in one transaction (declared, or the Source's default for its kind). */
    transactional: boolean;
    /** False when its options could not be read as a plain literal; the fields above are then a best effort. */
    optionsRead: boolean;
}
export interface ScheduleEntry {
    /** `<model>.<action>` or the global action's name (with its namespace joined by `/`). */
    action: string;
    /** Five-field cron. */
    cron: string;
    timezone: string;
    at: At;
    source?: Record<string, unknown>;
}
export interface RouteEntry {
    /** `route`: answers requests. `scope`: a plugin that applies to every route under its folder. */
    kind: "route" | "scope";
    methods: string[];
    /** The URL path, `:param` for a parameter, `*` for a splat; the folder for a scope. */
    path: string;
    at: At;
}
export interface RoleEntry {
    name: string;
    /** What the role may do. Refused grants are not listed: a missing grant is a refusal. */
    grants: GrantEntry[];
    /** A grant on everything the role does not name (Gadget's role `default`), when there is one. */
    defaults: {
        read: boolean;
        run: boolean;
    } | null;
    at: At;
}
export interface GrantEntry {
    /** `read` a model, or `run` an action (a model's or a global one). */
    access: "read" | "run";
    model: string | null;
    action: string | null;
    /** Null when unconditional. Otherwise the filter and what it limits rows to. */
    filter: {
        file: string;
        scope: "shop" | "customer" | "other" | "missing";
    } | null;
}
export interface ShopifyInfo {
    /** The Admin API version the App declares (the Source's connection setting, else the config's webhooks version). */
    apiVersion: string | null;
    scopes: string[];
    optionalScopes: string[];
    /** Topics the App receives, with where each is declared. */
    webhookTopics: Array<{
        topic: string;
        from: "config" | "action";
        at: At;
    }>;
    complianceTopics: string[];
    appProxy: {
        url: string;
        subpath: string | null;
        prefix: string | null;
        at: At;
    } | null;
    /**
     * Every Shopify app config (`shopify.app*.toml`) at the tree's root. `clientId` is the Shopify app's
     * public client ID (not a secret): a move keeps the same Shopify app, so the merchants keep it installed.
     */
    configs: Array<{
        file: string;
        name: string | null;
        handle: string | null;
        applicationUrl: string | null;
        clientId: string | null;
        embedded: boolean | null;
    }>;
    /** Customer accounts sign in to the App (Gadget's `customerAuthenticationEnabled`). */
    customerAuthentication: boolean;
}
export interface ExtensionEntry {
    /** The extension's folder. */
    dir: string;
    handle: string | null;
    name: string | null;
    /** The config's `type`: `ui_extension`, `theme`, `function`, … */
    type: string | null;
    targets: string[];
    /** Where it runs, from its type and targets. */
    surface: "admin" | "checkout" | "customer-account" | "theme" | "function" | "pos" | "flow" | "web-pixel" | "other";
    /** Lockfiles inside the extension's folder. */
    lockfiles: string[];
    /** It has a package.json with a build script, or source the platform builds. */
    hasBuild: boolean;
    at: At;
}
export interface AdminInfo {
    /** `react-router` (framework mode), `remix`, `next`, `vite-spa` (a Vite single-page app), `none`, or `unknown`. */
    framework: "react-router" | "remix" | "next" | "vite-spa" | "none" | "unknown";
    /** The folder the admin's source lives in. */
    dir: string | null;
    /** Client-side router package, for a single-page app. */
    router: string | null;
    /** UI kits it imports from package.json (`@shopify/polaris`, …). */
    ui: string[];
    /** The Source's client packages it uses (`@gadgetinc/react`, …), which the port replaces. */
    sourceClients: string[];
}
export interface EnvEntry {
    name: string;
    /**
     * `source`: set by the Source and absent after the move (Gadget's `GADGET_*`).
     * `platform`: one the Platform or the Kit sets (`NODE_ENV`, `SHOPIFY_API_KEY`, …).
     * `secret`: its name says it holds a credential; a person enters it.
     * `setting`: any other value the App needs.
     */
    kind: "source" | "platform" | "secret" | "setting";
    /** `server`, `browser` (bundled into the admin) or `extension`. A name read in more than one place lists each. */
    where: Array<"server" | "browser" | "extension" | "tooling">;
    readBy: At[];
}

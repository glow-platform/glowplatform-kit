export const SHOP_SESSION_ROLE = "shopify-app-users";
export const CUSTOMER_ROLE = "shopify-storefront-customers";
export const VISITOR_ROLE = "unauthenticated";
export function storefrontRole(appProxy) {
    return appProxy.loggedInCustomerId ? CUSTOMER_ROLE : VISITOR_ROLE;
}
function own(obj, key) {
    return obj && typeof obj === "object" && Object.hasOwn(obj, key) ? obj[key] : undefined;
}
export class Grants {
    #role;
    constructor(permissions, role = SHOP_SESSION_ROLE) {
        this.#role = own(permissions?.roles, role);
    }
    #model(model) {
        return own(this.#role?.models, model);
    }
    canRead(model) {
        return granted(own(this.#model(model), "read"));
    }
    canRunModelAction(model, action) {
        return granted(own(own(this.#model(model), "actions"), action));
    }
    canRunGlobalAction(action) {
        return granted(own(this.#role?.actions, action));
    }
    readableGlobals(models) {
        const out = new Set();
        for (const m of models)
            if (m.scope.scope === "global" && own(this.#model(m.name), "read") === true)
                out.add(m.name);
        return out;
    }
    unenforceable(models) {
        const out = [];
        for (const m of models) {
            if (m.scope.scope !== "global")
                continue;
            const g = this.#model(m.name);
            if (!g)
                continue;
            const read = own(g, "read");
            if (granted(read) && read !== true)
                out.push(`${m.name}.read`);
        }
        return out;
    }
}
function granted(grant) {
    return grant === true || (typeof grant === "object" && grant !== null);
}

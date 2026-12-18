export const SHOP_MODEL = "shopifyShop";
export const SHOP_LIST_SELECT = ["id", "myshopifyDomain", "state"];
export const TOKEN_SELECT = ["myshopifyDomain", "state", "accessToken", "refreshToken", "accessTokenExpiresAt", "refreshTokenExpiresAt"];
function tokenSetOf(row) {
    const accessToken = row.accessToken;
    if (typeof accessToken !== "string" || !accessToken)
        return null;
    const text = (v) => (typeof v === "string" && v ? v : null);
    return {
        accessToken,
        refreshToken: text(row.refreshToken),
        accessTokenExpiresAt: text(row.accessTokenExpiresAt),
        refreshTokenExpiresAt: text(row.refreshTokenExpiresAt),
    };
}
export class GadgetTokenReader {
    source;
    constructor(source) {
        this.source = source;
    }
    get label() {
        return this.source.label;
    }
    requests() {
        return this.source.requests();
    }
    setRequestGate(gate) {
        this.source.setRequestGate?.(gate);
    }
    async *listShops() {
        let after = null;
        for (;;) {
            const page = await this.source.listPage(SHOP_MODEL, { first: 250, after, select: [...SHOP_LIST_SELECT] });
            yield page.rows.map((row) => ({ id: String(row.id), domain: row.myshopifyDomain, state: row.state }));
            if (!page.hasNextPage || !page.endCursor)
                return;
            after = page.endCursor;
        }
    }
    async readTokens(shops) {
        const page = await this.source.listPage(SHOP_MODEL, { first: shops.length, after: null, select: [...TOKEN_SELECT], ids: shops.map((s) => s.id) });
        return page.rows.map((row) => ({ domain: row.myshopifyDomain, state: row.state, set: tokenSetOf(row) }));
    }
}

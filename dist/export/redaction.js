import { storedCustomerHashes, hashCustomerValue } from "../gdpr/customer-hash.js";
import { customerOf, SHOP_REQUEST_LOCK } from "../gdpr/redact.js";
import { readInstallState } from "../gdpr/state.js";
import { columnValue, ExportPlanError, planModel, quoteIdent as q } from "./rows.js";
const GADGET_PURGE_MARGIN_MS = 60 * 60_000;
export async function shopRootOf(db, manifest) {
    const rootName = Object.keys(manifest.models).find((m) => manifest.models[m].scope.scope === "root");
    if (!rootName)
        return null;
    const rm = manifest.models[rootName];
    const idColumn = rm.columns.id?.column ?? "id";
    const type = await db.query(`select format_type(a.atttypid, a.atttypmod) as type from pg_attribute a where a.attrelid = to_regclass($1) and a.attname = $2 and not a.attisdropped`, [q(rm.table), idColumn]);
    const state = Object.values(rm.columns).find((c) => c.gadgetType === "recordState")?.column;
    const domain = rm.columns.myshopifyDomain?.column;
    return { table: rm.table, id: idColumn, idType: type.rows[0]?.type ?? "bigint", ...(state ? { state } : {}), ...(domain ? { domain } : {}) };
}
export async function redactionOf(db, manifest, plan, gdpr) {
    const root = await shopRootOf(db, manifest);
    if (!root)
        return null;
    const createdAt = plan.columns.find((c) => c.key === "createdAt");
    const base = { root, also: [], ...(createdAt ? { createdAt } : {}), customer: customerRuleOf(plan, gdpr) };
    if (plan.scope.scope === "root")
        return { ...base, shopRedact: true, self: true };
    const shopColumn = plan.scope.scope === "shop" ? plan.columns.find((c) => c.key === plan.scope.column) : undefined;
    let byKey;
    let alsoKeys = [];
    let shopRedact = true;
    const deleteOrder = manifest.redaction?.deleteOrder;
    if (deleteOrder) {
        const entry = deleteOrder.find((d) => d.model === plan.model);
        if (!entry || !("column" in entry.by))
            shopRedact = false;
        else {
            byKey = entry.by.column;
            alsoKeys = (entry.alsoMatch ?? []).map((a) => a.column);
        }
    }
    else if (plan.scope.scope !== "shop")
        shopRedact = false;
    const by = byKey ? plan.columns.find((c) => c.key === byKey) : shopColumn;
    const also = alsoKeys.map((k) => plan.columns.find((c) => c.key === k)).filter((c) => c !== undefined);
    if (!by && !also.length)
        shopRedact = false;
    if (!shopRedact && !base.customer)
        return null;
    return { ...base, shopRedact, self: false, ...(by ? { by } : {}), also: shopRedact ? also : [] };
}
function customerRuleOf(plan, gdpr) {
    if (!gdpr)
        return null;
    const col = (sql, what) => {
        const c = plan.columns.find((x) => x.column === sql);
        if (!c)
            throw new ExportPlanError(`${plan.model}: the App's gdpr.redaction map matches customers on ${what} (column ${sql}), which the export does not import`);
        return c;
    };
    const rule = { parents: [] };
    const own = gdpr.models.find((m) => m.model === plan.model);
    if (own?.shop) {
        const k = own.customer;
        if (k.id)
            rule.id = col(k.id, "the customer id");
        if (k.orderId)
            rule.orderId = col(k.orderId, "the order id");
        if (k.email)
            rule.email = col(k.email, "the email");
        if (k.phone)
            rule.phone = col(k.phone, "the phone");
    }
    for (const parent of gdpr.models) {
        if (!parent.shop || parent.action !== "delete" || !hasCustomerKeys(parent))
            continue;
        for (const c of parent.cascade) {
            if (c.model !== plan.model)
                continue;
            rule.parents.push({ model: parent.model, column: col(c.column, `its ${parent.model} reference`), byOrder: parent.customer.orderId === parent.idColumn, byCustomer: parent.customer.id === parent.idColumn });
        }
    }
    return rule.id || rule.orderId || rule.email || rule.phone || rule.parents.length ? rule : null;
}
const hasCustomerKeys = (pm) => Boolean(pm.customer.id || pm.customer.orderId || pm.customer.email || pm.customer.phone);
function rawOf(c, row) {
    return row[c.source] !== undefined ? row[c.source] : row[c.key];
}
function textOf(c, row) {
    const v = columnValue(c, rawOf(c, row));
    return v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v);
}
export function shopInstalled(state) {
    return readInstallState(state) === "installed";
}
export async function lockShops(tx, root, ids, domains) {
    const numeric = /^\d+$/;
    const all = [...new Set(ids)];
    const idList = root.idType === "bigint" || root.idType === "integer" ? all.filter((i) => numeric.test(i)) : all;
    const doms = [...new Set(domains)];
    if (!idList.length && !doms.length)
        return [];
    const shops = await tx.query(`select s.${q(root.id)}::text as id, ${root.state ? `s.${q(root.state)}::text` : "null::text"} as state, ${root.domain ? `lower(s.${q(root.domain)})` : "null::text"} as domain
       from ${q(root.table)} s
      where s.${q(root.id)} = any($1::text[]::${root.idType}[])${root.domain ? ` or lower(s.${q(root.domain)}) = any($2::text[])` : ""}
      order by s.${q(root.id)} for no key update of s`, root.domain ? [idList, doms] : [idList]);
    return shops.rows;
}
async function gdprTablePresent(tx) {
    const present = await tx.query(`select to_regclass('kit.gdpr_requests') is not null as present`);
    return present.rows[0]?.present === true;
}
async function shopRequests(tx, shops, ids, domains) {
    const out = { ids: new Set(), domains: new Set(), cutoffById: new Map(), cutoffByDomain: new Map() };
    const requests = await tx.query(`select shop_id::text as shop_id, lower(shop_domain) as domain, extract(epoch from received_at)::float8 * 1000 as received_ms from kit.gdpr_requests
      where topic = 'shop/redact' and status in ('received', 'running', 'done', 'halted')
        and (shop_id::text = any($1::text[]) or lower(shop_domain) = any($2::text[]))`, [[...ids], [...domains]]);
    for (const req of requests.rows) {
        const shop = shops.find((s) => (req.shop_id !== null && s.id === req.shop_id) || (s.domain !== null && s.domain === req.domain));
        if (shop && shopInstalled(shop.state)) {
            const at = Number(req.received_ms);
            out.cutoffById.set(shop.id, Math.max(out.cutoffById.get(shop.id) ?? -Infinity, at));
            if (shop.domain)
                out.cutoffByDomain.set(shop.domain, Math.max(out.cutoffByDomain.get(shop.domain) ?? -Infinity, at));
            continue;
        }
        if (req.shop_id !== null)
            out.ids.add(req.shop_id);
        out.domains.add(req.domain);
        if (shop) {
            out.ids.add(shop.id);
            if (shop.domain)
                out.domains.add(shop.domain);
        }
    }
    return out;
}
export async function redactedRows(tx, ctx, rows) {
    const out = { shop: new Set(), customer: new Set() };
    if (!rows.length || !(await gdprTablePresent(tx)))
        return out;
    if (!ctx.gdpr) {
        const open = await tx.query(`select count(*)::int as n from kit.gdpr_requests where topic = 'customers/redact' and status <> 'refused'`);
        if (open.rows[0].n > 0) {
            throw new ExportPlanError(`kit.gdpr_requests holds ${open.rows[0].n} customers/redact request(s), and the export was not given the App's gdpr.redaction map, so it cannot keep the customers' rows out: pass the App module (--app-module, or ExportOptions.redaction)`);
        }
    }
    const r = ctx.rule;
    if (!r)
        return out;
    const shopOf = (row) => {
        if (r.self)
            return String(row.id);
        return r.by ? textOf(r.by, row) : null;
    };
    const domainsOf = (row) => r.also
        .map((c) => columnValue(c, rawOf(c, row)))
        .filter((v) => typeof v === "string" && v.length > 0)
        .map((v) => v.toLowerCase());
    const ids = new Set();
    const domains = new Set();
    for (const row of rows) {
        const s = shopOf(row);
        if (s !== null)
            ids.add(s);
        for (const d of domainsOf(row))
            domains.add(d);
    }
    const shops = await lockShops(tx, r.root, ids, domains);
    for (const s of shops) {
        ids.add(s.id);
        if (s.domain)
            domains.add(s.domain);
    }
    if (r.customer) {
        const doms = [...new Set(shops.map((s) => s.domain).filter((d) => d !== null))].sort();
        for (const d of doms)
            await tx.query(SHOP_REQUEST_LOCK, [d]);
    }
    if (r.shopRedact && (ids.size || domains.size)) {
        const red = await shopRequests(tx, shops, ids, domains);
        const createdMs = (row) => {
            const v = r.createdAt ? textOf(r.createdAt, row) : null;
            const ms = v === null ? NaN : Date.parse(v);
            return Number.isFinite(ms) ? ms : -Infinity;
        };
        for (const row of rows) {
            const s = shopOf(row);
            const ds = domainsOf(row);
            if ((s !== null && red.ids.has(s)) || ds.some((d) => red.domains.has(d))) {
                out.shop.add(String(row.id));
                continue;
            }
            const cut = Math.max(s !== null ? (red.cutoffById.get(s) ?? -Infinity) : -Infinity, ...ds.map((d) => red.cutoffByDomain.get(d) ?? -Infinity));
            if (cut > -Infinity && createdMs(row) <= cut)
                out.shop.add(String(row.id));
        }
    }
    if (r.customer) {
        const live = rows.filter((row) => !out.shop.has(String(row.id)));
        for (const id of await customerRows(tx, ctx, r, r.customer, shops, live, shopOf))
            out.customer.add(id);
    }
    return out;
}
async function customerRows(tx, ctx, r, rule, shops, rows, shopOf) {
    const out = new Set();
    if (!rows.length)
        return out;
    const shopIds = new Set();
    let unscoped = false;
    for (const row of rows) {
        const s = shopOf(row);
        if (s === null)
            unscoped = true;
        else
            shopIds.add(s);
    }
    const shopDomains = shops.map((s) => s.domain).filter((d) => d !== null);
    const res = await tx.query(`select id::text as id, shop_id::text as shop_id, lower(shop_domain) as domain, payload from kit.gdpr_requests
      where topic = 'customers/redact' and status <> 'refused'
        and ($3 or shop_id::text = any($1::text[]) or lower(shop_domain) = any($2::text[]))
      order by id`, [[...shopIds], shopDomains, unscoped]);
    if (!res.rows.length)
        return out;
    const needsHash = Boolean(rule.email || rule.phone);
    const requests = res.rows.map((q0) => {
        const payload = q0.payload;
        const hashes = storedCustomerHashes(payload?.customer);
        const key = hashes ? (ctx.hashKeys.find((k) => k.kid === hashes.kid) ?? null) : null;
        if (needsHash && !key) {
            throw new ExportPlanError(`${ctx.model}: customers/redact request ${q0.id} keeps no customer hashes the export can test (${hashes ? "made under a SHOPIFY_API_SECRET the export was not given" : "recorded without them"}), and the App's gdpr map matches ${ctx.model} by ${rule.email ? "email" : "phone"}: run the export with the App's SHOPIFY_API_SECRET (and SHOPIFY_API_SECRET_PREVIOUS), or delete the customer's ${ctx.model} rows in Gadget first`);
        }
        return { id: q0.id, shopId: q0.shop_id, domain: q0.domain, who: customerOf(payload, "orders_to_redact"), email: hashes?.email ?? null, phone: hashes?.phone ?? null, key, hashed: hashes !== null };
    });
    const domainOfShop = new Map(shops.map((s) => [s.id, s.domain]));
    const inShop = (req, shop) => shop === null || (req.shopId !== null && req.shopId === shop) || (domainOfShop.get(shop) ?? null) === req.domain;
    const marked = new Set();
    for (const p of rule.parents) {
        const refs = [...new Set(rows.map((row) => textOf(p.column, row)).filter((v) => v !== null))];
        if (!refs.length)
            continue;
        const m = await tx.query(`select record_id as id from kit.export_row where app = $1 and model = $2 and record_id = any($3::text[]) and redacted`, [ctx.app, p.model, refs]);
        for (const x of m.rows)
            marked.add(`${p.model}\u0000${x.id}`);
    }
    for (const row of rows) {
        const shop = shopOf(row);
        const own = (c) => (c ? textOf(c, row) : null);
        const cid = own(rule.id);
        const oid = own(rule.orderId);
        const email = own(rule.email);
        const phone = own(rule.phone);
        let hit = false;
        for (const req of requests) {
            if (!inShop(req, shop))
                continue;
            if (cid !== null && req.who.id !== null && cid === req.who.id)
                hit = true;
            else if (oid !== null && req.who.orders.includes(oid))
                hit = true;
            else if (email && req.key && req.email && hashCustomerValue(req.key.key, "email", email) === req.email)
                hit = true;
            else if (phone && req.key && req.phone && hashCustomerValue(req.key.key, "phone", phone) === req.phone)
                hit = true;
            else {
                for (const p of rule.parents) {
                    const ref = textOf(p.column, row);
                    if (ref === null)
                        continue;
                    if ((p.byOrder && req.who.orders.includes(ref)) || (p.byCustomer && req.who.id === ref)) {
                        hit = true;
                        break;
                    }
                }
            }
            if (hit)
                break;
        }
        if (!hit)
            for (const p of rule.parents)
                if (marked.has(`${p.model}\u0000${textOf(p.column, row) ?? ""}`))
                    hit = true;
        if (hit)
            out.add(String(row.id));
    }
    return out;
}
export async function shopRedactedForFile(tx, root, shopId) {
    if (!(await gdprTablePresent(tx))) {
        await lockShops(tx, root, [shopId], []);
        return false;
    }
    const shops = await lockShops(tx, root, [shopId], []);
    const red = await shopRequests(tx, shops, new Set([shopId, ...shops.map((s) => s.id)]), new Set(shops.map((s) => s.domain).filter((d) => d !== null)));
    return red.ids.has(shopId);
}
export async function redactedShopIds(tx, root, shopIds) {
    if (!shopIds.length || !(await gdprTablePresent(tx)))
        return new Set();
    const numeric = /^\d+$/;
    const idList = root.idType === "bigint" || root.idType === "integer" ? shopIds.filter((i) => numeric.test(i)) : shopIds;
    const shops = await tx.query(`select s.${q(root.id)}::text as id, ${root.state ? `s.${q(root.state)}::text` : "null::text"} as state, ${root.domain ? `lower(s.${q(root.domain)})` : "null::text"} as domain
       from ${q(root.table)} s where s.${q(root.id)} = any($1::text[]::${root.idType}[])`, [idList]);
    const red = await shopRequests(tx, shops.rows, new Set(shopIds), new Set(shops.rows.map((s) => s.domain).filter((d) => d !== null)));
    return new Set(shopIds.filter((s) => red.ids.has(s)));
}
export async function unappliedGadgetRedactions(db, manifest, hashKeys, app) {
    const m = manifest.models.shopifyGdprRequest;
    if (!m || !m.columns.topic || !m.columns.payload)
        return [];
    const present = await db.query(`select to_regclass($1) is not null as gadget, to_regclass('kit.gdpr_requests') is not null as kit,
            coalesce(has_table_privilege(to_regclass('kit.shop_uninstall_stamps'), 'SELECT'), false) as stamps`, [q(m.table)]);
    if (!present.rows[0]?.gadget)
        return [];
    const shopCol = m.scope.scope === "shop" ? m.columns[m.scope.column]?.column : undefined;
    const created = m.columns.createdAt?.column;
    const gadget = await db.query(`select "id"::text as id, ${q(m.columns.topic.column)} as topic, ${q(m.columns.payload.column)} as payload, ${shopCol ? `${q(shopCol)}::text` : "null::text"} as shop_id,
            ${created ? `extract(epoch from ${q(created)})::float8 * 1000` : "null::float8"} as at_ms
       from ${q(m.table)} where ${q(m.columns.topic.column)} in ('shop/redact', 'customers/redact') order by "id"`);
    if (!gadget.rows.length)
        return [];
    const kit = present.rows[0]?.kit
        ? (await db.query(`select webhook_id, topic, shop_id::text as shop_id, lower(shop_domain) as domain, payload,
                  extract(epoch from coalesce(finished_at, received_at))::float8 * 1000 as done_ms
             from kit.gdpr_requests where status = 'done' and topic in ('shop/redact', 'customers/redact')`)).rows
        : [];
    const asObject = (v) => {
        if (typeof v === "string") {
            try {
                return asObject(JSON.parse(v));
            }
            catch {
                return {};
            }
        }
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    };
    const idOf = (v) => (typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" && /^\d+$/.test(v.trim()) ? v.trim() : null);
    const root = await shopRootOf(db, manifest);
    const backSince = async (purges) => {
        if (!present.rows[0]?.stamps)
            return true;
        const ids = purges.map((k) => k.shop_id).filter((id) => id !== null);
        const domains = purges.map((k) => k.domain);
        const again = await db.query(`select 1 from kit.shop_uninstall_stamps where shop_domain = any($1::text[]) and extract(epoch from uninstalled_at)::float8 * 1000 > $2::float8`, [
            domains,
            Math.max(...purges.map((k) => Number(k.done_ms))),
        ]);
        if (again.rows.length)
            return true;
        if (!root?.state)
            return false;
        const shops = await db.query(`select ${q(root.state)}::text as state from ${q(root.table)} where ${q(root.id)}::text = any($1::text[])${root.domain ? ` or lower(${q(root.domain)}) = any($2::text[])` : ""}`, root.domain ? [ids, domains] : [ids]);
        return shops.rows.some((s) => shopInstalled(s.state));
    };
    const firstPassMs = app === undefined ? null : await firstPassStart(db, app);
    const neverHeld = async (atMs, shopId, shopDomain) => {
        if (atMs === null || firstPassMs === null || Number(atMs) > firstPassMs - GADGET_PURGE_MARGIN_MS)
            return false;
        if (!present.rows[0]?.stamps || !root?.state || !root.domain)
            return false;
        const shops = await db.query(`select s.${q(root.state)}::text as state, exists (select 1 from kit.shop_uninstall_stamps u where lower(u.shop_domain) = lower(s.${q(root.domain)})) as stamped
         from ${q(root.table)} s where s.${q(root.id)}::text = $1 or lower(s.${q(root.domain)}) = $2`, [shopId, shopDomain]);
        return shops.rows.length === 1 && shopInstalled(shops.rows[0].state) && !shops.rows[0].stamped;
    };
    const out = [];
    for (const g of gadget.rows) {
        const payload = asObject(g.payload);
        const shopId = g.shop_id ?? idOf(payload.shop_id);
        const shopDomain = typeof payload.shop_domain === "string" && payload.shop_domain ? payload.shop_domain.toLowerCase() : null;
        const sameShop = (k) => (shopId !== null && k.shop_id === shopId) || (shopDomain !== null && k.domain === shopDomain);
        const purges = kit.filter((k) => k.topic === "shop/redact" && sameShop(k));
        let applied = purges.some((k) => g.at_ms !== null && Number(g.at_ms) <= Number(k.done_ms));
        if (!applied && purges.length && g.topic === "customers/redact")
            applied = !(await backSince(purges));
        if (!applied && g.topic === "shop/redact")
            applied = await neverHeld(g.at_ms, shopId, shopDomain);
        if (!applied && g.topic === "customers/redact") {
            const who = customerOf(payload, "orders_to_redact");
            applied = kit.some((k) => {
                if (k.topic !== "customers/redact" || !sameShop(k))
                    return false;
                if (k.webhook_id === `gadget-gdpr-${g.id}`)
                    return true;
                const kp = asObject(k.payload);
                const kw = customerOf(kp, "orders_to_redact");
                if (!who.orders.every((o) => kw.orders.includes(o)))
                    return false;
                if (who.id !== null)
                    return kw.id === who.id;
                const h = storedCustomerHashes(kp.customer);
                const key = h ? hashKeys.find((x) => x.kid === h.kid) : undefined;
                return Boolean(who.email && h?.email && key && hashCustomerValue(key.key, "email", who.email) === h.email);
            });
        }
        if (!applied)
            out.push({ id: g.id, topic: g.topic, shopId, shopDomain });
    }
    return out;
}
async function firstPassStart(db, app) {
    const r = await db.query(`select case when bool_and(first_started_at is not null) then extract(epoch from min(first_started_at))::float8 * 1000 end as ms from kit.export_progress where app = $1`, [app]);
    const ms = r.rows[0]?.ms ?? null;
    return ms === null ? null : Number(ms);
}
export async function redactedInstalledShops(db, source, manifest, root, pageSize) {
    const name = Object.keys(manifest.models).find((m) => manifest.models[m].scope.scope === "root");
    if (!name || !root || !(await gdprTablePresent(db)))
        return [];
    const done = await db.query(`select distinct shop_id::text as shop_id, lower(shop_domain) as domain from kit.gdpr_requests where topic = 'shop/redact' and status = 'done'`);
    if (!done.rows.length)
        return [];
    const plan = planModel(manifest, name);
    const state = plan.columns.find((c) => c.column === root.state);
    const domain = plan.columns.find((c) => c.column === root.domain);
    if (!state)
        return [];
    const ids = new Set(done.rows.map((r) => r.shop_id));
    const domains = new Set(done.rows.map((r) => r.domain));
    const found = [];
    let after = null;
    for (;;) {
        const page = await source.listPage(name, { first: pageSize, after, select: ["id", state.source, ...(domain ? [domain.source] : [])] });
        for (const row of page.rows) {
            const d = domain ? (textOf(domain, row)?.toLowerCase() ?? null) : null;
            if ((ids.has(String(row.id)) || (d !== null && domains.has(d))) && shopInstalled(textOf(state, row)))
                found.push({ id: String(row.id), domain: d });
        }
        if (!page.hasNextPage || !page.endCursor)
            break;
        after = page.endCursor;
    }
    if (!found.length)
        return found;
    const numeric = /^\d+$/;
    const idList = found.map((s) => s.id).filter((i) => !(root.idType === "bigint" || root.idType === "integer") || numeric.test(i));
    const kit = await db.query(`select s.${q(root.id)}::text as id, ${root.state ? `s.${q(root.state)}::text` : "null::text"} as state, ${root.domain ? `lower(s.${q(root.domain)})` : "null::text"} as domain
       from ${q(root.table)} s where s.${q(root.id)} = any($1::text[]::${root.idType}[])${root.domain ? ` or lower(s.${q(root.domain)}) = any($2::text[])` : ""}`, root.domain ? [idList, found.map((s) => s.domain).filter((d) => d !== null)] : [idList]);
    const back = kit.rows.filter((k) => shopInstalled(k.state));
    return found.filter((s) => !back.some((k) => k.id === s.id || (s.domain !== null && k.domain === s.domain)));
}

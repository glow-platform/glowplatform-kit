import { digestColumns, ledgerDigestOf, planModel, quoteIdent, rowDigest } from "../export/rows.js";
export const BUCKETS = ["redacted", "orphaned", "kit_created", "kit_changed", "gadget_changed", "conflict", "kept_newer", "different"];
export const UNEXPLAINED = new Set(["kept_newer", "different"]);
export const EXPLAINED = new Set(BUCKETS.filter((b) => !UNEXPLAINED.has(b)));
export function classify(row, ledger) {
    const redactedAt = row.shopId === null ? undefined : ledger.redactedShops.get(row.shopId);
    if (redactedAt !== undefined && !row.onPlatform && row.gadgetCreatedAt !== null && row.gadgetCreatedAt <= redactedAt)
        return "redacted";
    const rows = ledger.rows ?? ledger.available;
    if (rows && row.parentGone && row.onGadget && !row.onPlatform && !row.ledger?.digest)
        return "orphaned";
    if (rows && row.onPlatform && !row.onGadget && row.ledger === null)
        return "kit_created";
    if (rows &&
        row.onPlatform &&
        row.onGadget &&
        row.ledger !== null &&
        row.ledger.digest === null &&
        row.platformShopifyUpdatedAt != null &&
        row.gadgetShopifyUpdatedAt != null &&
        row.platformShopifyUpdatedAt > row.gadgetShopifyUpdatedAt)
        return "kept_newer";
    if (!ledger.available) {
        if (!ledger.unchecked || !row.onPlatform || !row.onGadget || !row.ledger?.digest || ledger.importedAt === null)
            return "different";
        if (row.platformUpdatedAt != null && row.platformUpdatedAt > ledger.importedAt)
            return "kit_changed";
        if (row.gadgetUpdatedAt !== null && row.gadgetUpdatedAt > ledger.importedAt)
            return "gadget_changed";
        return "different";
    }
    if (row.onPlatform && row.ledger?.digest && row.platformDigest !== null && row.platformDigest !== row.ledger.digest)
        return "kit_changed";
    const gadgetMoved = row.onPlatform ? row.gadgetUpdatedAt : row.gadgetCreatedAt;
    if (row.onGadget && gadgetMoved !== null && ledger.importedAt !== null && gadgetMoved > ledger.importedAt)
        return "gadget_changed";
    if (row.conflict)
        return "conflict";
    return "different";
}
const exists = async (db, table) => (await db.query(`select to_regclass($1)::text as t`, [table])).rows[0]?.t != null;
export async function loadLedger(db, app) {
    const redactedShops = new Map();
    const importedAt = new Map();
    try {
        if (await exists(db, "kit.gdpr_requests")) {
            const r = await db.query(`select shop_id::text as shop_id, extract(epoch from max(received_at))::float8 * 1000 as ms from kit.gdpr_requests where topic = 'shop/redact' and status = 'done' and shop_id is not null group by shop_id`);
            for (const x of r.rows)
                redactedShops.set(x.shop_id, Number(x.ms));
        }
        if (!(await exists(db, "kit.export_progress")) || !(await exists(db, "kit.export_row")))
            return { redactedShops, importedAt, available: false, reason: "no export ledger (kit.export_progress / kit.export_row) on this database" };
        const p = await db.query(`select model, (extract(epoch from coalesce(finished_at, updated_at)) * 1000)::bigint::text as ms from kit.export_progress where app = $1`, [app]);
        for (const x of p.rows)
            importedAt.set(x.model, Number(x.ms));
        if (!importedAt.size)
            return { redactedShops, importedAt, available: false, reason: `kit.export_progress has no rows for the App ${JSON.stringify(app)} (is --kit-app right?)` };
        return { redactedShops, importedAt, available: true };
    }
    catch (error) {
        return { redactedShops, importedAt, available: false, reason: `the login cannot read the export ledger (${error.code ?? "error"})` };
    }
}
export async function rowLedger(db, manifest, app, model, ids) {
    const out = new Map();
    for (const id of ids)
        out.set(id, { ledger: null, platformDigest: null, conflict: null, orphan: [] });
    if (!ids.length)
        return out;
    const plan = planModel(manifest, model);
    await db.transaction(async (tx) => {
        await tx.query(`set local timezone = 'UTC'; set local datestyle = 'ISO, YMD'; set local intervalstyle = 'postgres'; set local extra_float_digits = 1`);
        const hasConflicts = (await tx.query(`select to_regclass('kit.export_conflict') is not null as p`)).rows[0]?.p === true;
        const hasOrphans = (await tx.query(`select to_regclass('kit.export_orphan') is not null as p`)).rows[0]?.p === true;
        const hasCols = (await tx.query(`select exists (select 1 from pg_attribute where attrelid = 'kit.export_row'::regclass and attname = 'digest_columns' and not attisdropped) as p`)).rows[0]?.p === true;
        const nowCols = digestColumns(plan);
        const older = hasCols
            ? (await tx.query(`select distinct digest_columns as cols from kit.export_row where app = $1 and model = $2 and digest_columns is not null and digest_columns is distinct from $3::text[]`, [app, model, nowCols])).rows
                .map((r) => r.cols)
                .filter((cols) => cols.length && cols.every((col) => nowCols.includes(col)))
            : [];
        for (let i = 0; i < ids.length; i += 5000) {
            const chunk = ids.slice(i, i + 5000);
            const l = await tx.query(`select record_id, digest from kit.export_row where app = $1 and model = $2 and record_id = any($3::text[])`, [app, model, chunk]);
            for (const r of l.rows)
                out.get(r.record_id).ledger = { digest: r.digest };
            if (hasConflicts) {
                const c = await tx.query(`select record_id, reason from kit.export_conflict where app = $1 and model = $2 and record_id = any($3::text[])`, [app, model, chunk]);
                for (const r of c.rows)
                    out.get(r.record_id).conflict = r.reason;
            }
            if (hasOrphans) {
                const o = await tx.query(`select o.record_id, o.field, o.parent_model, o.parent_id from kit.export_orphan o join kit.export_progress p on p.app = o.app and p.model = o.model
            where o.app = $1 and o.model = $2 and o.record_id = any($3::text[]) and o.seen_at >= p.started_at`, [app, model, chunk]);
                for (const r of o.rows)
                    out.get(r.record_id).orphan.push({ field: r.field, parentModel: r.parent_model, parentId: r.parent_id });
            }
            const d = hasCols
                ? await tx.query(`select t."id"::text as id, coalesce(${ledgerDigestOf(plan, "t", older)}, 'not recomputable: a column it covered was dropped') as digest from ${quoteIdent(plan.table)} t left join kit.export_row l on l.app = $2 and l.model = $3 and l.record_id = t."id"::text where t."id"::text = any($1::text[])`, [chunk, app, model])
                : await tx.query(`select t."id"::text as id, ${rowDigest(plan, "t")} as digest from ${quoteIdent(plan.table)} t where t."id"::text = any($1::text[])`, [chunk]);
            for (const r of d.rows)
                out.get(r.id).platformDigest = r.digest;
        }
    });
    return out;
}
export async function verifyLedger(db, manifest, app, model, sameIds) {
    if (!sameIds.length) {
        return {
            ok: false,
            unchecked: true,
            reason: "no row compared the same, so the digests could not be checked (rows on the Platform only, with no export_row, are still kit_created; a row the export wrote that either side updated after the import is still explained)",
            checked: 0,
        };
    }
    const facts = await rowLedger(db, manifest, app, model, sameIds);
    let checked = 0;
    for (const [, f] of facts) {
        if (!f.ledger?.digest || f.platformDigest === null)
            continue;
        checked++;
        if (f.ledger.digest !== f.platformDigest) {
            return { ok: false, reason: "the ledger's digests do not match the Platform's rows that compare the same (a manifest that drifted from the export's, or the wrong --kit-app)", checked };
        }
    }
    if (!checked)
        return { ok: false, reason: "no row that compared the same has a ledger digest (the export did not write this model for this App)", checked };
    return { ok: true, checked };
}

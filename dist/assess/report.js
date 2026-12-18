import { RULES } from "./findings.js";
export const REPORT_FORMAT = "glow-kit.assess-report/v1";
const ORDER = ["unsupported", "differs", "agent", "script"];
export function buildReport(inv, findings, protectedData) {
    const sorted = [...findings].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) ||
        codeIndex(a.code) - codeIndex(b.code) ||
        cmp(a.at[0]?.file ?? "", b.at[0]?.file ?? "") ||
        (a.at[0]?.line ?? 0) - (b.at[0]?.line ?? 0) ||
        cmp(a.detail, b.detail));
    const verdict = sorted.some((f) => f.category === "unsupported") ? "unsupported" : sorted.some((f) => f.category === "agent" || f.category === "differs") ? "agent" : "script";
    return { format: REPORT_FORMAT, source: inv.source, verdict, size: sizeOf(inv), findings: sorted, steps: stepsFor(inv, protectedData) };
}
export function sizeOf(inv) {
    return {
        models: { app: inv.models.filter((m) => m.kind === "app").length, shopify: inv.models.filter((m) => m.kind === "shopify").length },
        actions: { model: inv.actions.filter((a) => a.model).length, global: inv.actions.filter((a) => !a.model).length },
        schedules: inv.schedules.length,
        extensions: inv.extensions.length,
        routes: inv.routes.filter((r) => r.kind === "route").length,
    };
}
function stepsFor(inv, protectedData) {
    const steps = [];
    if (inv.source.kind === "gadget") {
        steps.push({
            kind: "source-key",
            name: "Gadget API key",
            why: "The data export reads every model through the Gadget App's API: an API key for its production environment, made in Gadget's settings (Gadget has no API to make one).",
        });
    }
    if (protectedData.length) {
        steps.push({
            kind: "protected-customer-data",
            name: "Protected customer data access",
            why: `The App receives or keeps customer data (${protectedData.join(", ")}): the Shopify app's owner confirms its protected customer data access in the Partner Dashboard before the Platform's webhooks are registered.`,
        });
    }
    if (inv.shopify) {
        steps.push({
            kind: "deploy-token",
            name: "Shopify CLI deploy token",
            why: `The Platform releases the Shopify app's config${inv.extensions.length ? ` and its ${inv.extensions.length} extension${inv.extensions.length === 1 ? "" : "s"}` : ""} with \`shopify app deploy\`: a CLI token from the Partner Dashboard, stored as the App's secret.`,
        });
    }
    for (const e of inv.env) {
        if (e.kind === "secret")
            steps.push({ kind: "secret", name: e.name, why: `Read by ${places(e.readBy)}: its value, set as the App's secret.` });
    }
    for (const e of inv.env) {
        if (e.kind === "setting")
            steps.push({ kind: "setting", name: e.name, why: `Read by ${places(e.readBy)}: its value per environment, or a sign that the code can drop it.` });
    }
    return steps;
}
function places(at) {
    const files = [...new Set(at.map((a) => a.file))];
    return files.length <= 2 ? files.map((f) => `\`${f}\``).join(" and ") : `\`${files[0]}\` and ${files.length - 1} other files`;
}
const HEADINGS = {
    unsupported: "Not supported by the Kit",
    differs: "Works differently on the Kit",
    agent: "Needs an agent",
    script: "Moved by script",
};
const VERDICT_TEXT = {
    script: "moves by script",
    agent: "moves, with agent work at the places above and the differences in behaviour listed",
    unsupported: "does something the Kit does not support yet",
};
export function renderReport(r, opts = {}) {
    const maxAt = opts.maxAt ?? 12;
    const lines = [];
    const name = r.source.slug ?? "the App";
    lines.push(`# How ${name} will move`, "");
    lines.push(`Read from a ${r.source.kind} App${r.source.frameworkVersion ? ` (framework ${r.source.frameworkVersion})` : ""}. Locations are \`file:line\` in the repository.`, "");
    for (const cat of ORDER) {
        const group = r.findings.filter((f) => f.category === cat);
        lines.push(`## ${HEADINGS[cat]} (${count(group)})`, "");
        if (!group.length) {
            lines.push("Nothing.", "");
            continue;
        }
        for (const [code, items] of byCode(group)) {
            const rule = RULES[code];
            lines.push(`### ${rule.title}${rule.trap ? " (trap)" : ""}`, "");
            for (const f of items) {
                const at = f.at.slice(0, maxAt).map(fmtAt);
                const more = f.at.length > maxAt ? `, and ${f.at.length - maxAt} more` : "";
                lines.push(`- ${f.detail}${at.length ? `: ${at.join(", ")}${more}` : ""}`);
            }
            lines.push("", `Fix: ${rule.fix}`, "");
        }
    }
    const traps = r.findings.filter((f) => f.trap);
    lines.push(`## Traps (${count(traps)})`, "");
    if (!traps.length)
        lines.push("None found.", "");
    else {
        for (const [code, items] of byCode(traps))
            lines.push(`- ${RULES[code].title}: ${items.length} (${HEADINGS[RULES[code].category].toLowerCase()}, above)`);
        lines.push("");
    }
    lines.push(`## Steps a person will be asked for (${r.steps.length})`, "");
    if (!r.steps.length)
        lines.push("None.", "");
    else {
        for (const s of r.steps)
            lines.push(`- **${s.name}**: ${s.why}`);
        lines.push("");
    }
    const s = r.size;
    lines.push("## Verdict", "");
    lines.push(`**${r.verdict}**: ${name} ${VERDICT_TEXT[r.verdict]}.`, "");
    const blockers = byCode(r.findings.filter((f) => f.category === "unsupported"));
    if (blockers.length)
        lines.push(`Not supported, and so the verdict: ${blockers.map(([code, items]) => `\`${code}\` (${items.length})`).join(", ")}.`, "");
    const differs = byCode(r.findings.filter((f) => f.category === "differs"));
    if (differs.length)
        lines.push(`Works differently, for a person to know: ${differs.map(([code, items]) => `\`${code}\` (${items.length})`).join(", ")}.`, "");
    lines.push(`Size: ${s.models.app + s.models.shopify} models (${s.models.app} the App's own, ${s.models.shopify} Shopify), ${s.actions.model + s.actions.global} actions (${s.actions.model} model, ${s.actions.global} global), ${s.schedules} schedules, ${s.extensions} extensions, ${s.routes} routes.`);
    return lines.join("\n") + "\n";
}
function count(fs) {
    return fs.length;
}
function byCode(fs) {
    const m = new Map();
    for (const f of fs)
        m.set(f.code, [...(m.get(f.code) ?? []), f]);
    return [...m];
}
function fmtAt(a) {
    return `\`${a.file}:${a.line}\``;
}
const CODES = Object.keys(RULES);
function codeIndex(c) {
    return CODES.indexOf(c);
}
function cmp(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}

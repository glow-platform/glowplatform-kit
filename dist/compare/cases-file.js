import { parse } from "@babel/parser";
import { RECORD_OF_SHOP } from "./cases.js";
export const HAND_BEGIN = "// <glow-kit compare cases: hand-written>";
export const HAND_END = "// </glow-kit compare cases: hand-written>";
export const GENERATED_MARK = "// Written by `glow-kit compare cases`";
const EMPTY_HAND = [
    "// Cases and skipped calls written by a person. Running `glow-kit compare cases` again keeps this block as it is.",
    "// A hand case with the same site as a scanned call replaces the scanned one.",
    "export const handCases: CompareCase[] = [];",
    "export const handSkipped: SkippedCall[] = [];",
].join("\n");
export class CasesFileError extends Error {
    name = "CasesFileError";
}
export function readHandBlock(existing) {
    const begin = existing.indexOf(HAND_BEGIN);
    const end = existing.indexOf(HAND_END);
    if (!existing.includes(GENERATED_MARK) || begin < 0 || end < begin) {
        throw new CasesFileError("it was not written by `glow-kit compare cases` (no hand-written block markers), so it is not replaced: move it, or pass another --out");
    }
    const text = existing.slice(begin + HAND_BEGIN.length, end).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
    let program;
    try {
        program = parse(text, { sourceType: "module", plugins: ["typescript"] }).program;
    }
    catch (error) {
        throw new CasesFileError(`its hand-written block does not parse (${error.message}); fix it, then run again`);
    }
    const sitesOf = (name) => {
        for (let s of program.body) {
            if (s.type === "ExportNamedDeclaration" && s.declaration)
                s = s.declaration;
            if (s.type !== "VariableDeclaration")
                continue;
            for (const d of s.declarations) {
                if (d.id?.name !== name)
                    continue;
                let init = d.init;
                while (init && /^TS(As|Satisfies)Expression$/.test(init.type))
                    init = init.expression;
                if (init?.type !== "ArrayExpression")
                    throw new CasesFileError(`its hand-written ${name} is not an array literal`);
                return init.elements.flatMap((e) => {
                    const site = e?.type === "ObjectExpression" ? e.properties.find((p) => p.type === "ObjectProperty" && (p.key.name ?? p.key.value) === "site") : undefined;
                    if (site?.value?.type !== "StringLiteral")
                        throw new CasesFileError(`every entry of the hand-written ${name} is an object with a literal site`);
                    return [site.value.value];
                });
            }
        }
        throw new CasesFileError(`its hand-written block has no ${name}: keep \`export const ${name} = [...]\` in it, empty if need be`);
    };
    return { text, caseSites: sitesOf("handCases"), skippedSites: sitesOf("handSkipped") };
}
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const key = (k) => (IDENT.test(k) ? k : JSON.stringify(k));
function inline(v) {
    if (Array.isArray(v))
        return `[${v.map(inline).join(", ")}]`;
    if (v && typeof v === "object") {
        const entries = Object.entries(v);
        return entries.length ? `{ ${entries.map(([k, x]) => `${key(k)}: ${inline(x)}`).join(", ")} }` : "{}";
    }
    return JSON.stringify(v);
}
export function printLiteral(v, indent = "", width = 120) {
    const flat = inline(v);
    if (indent.length + flat.length <= width || v === null || typeof v !== "object")
        return flat;
    const inner = `${indent}  `;
    if (Array.isArray(v))
        return `[\n${v.map((x) => `${inner}${printLiteral(x, inner, width)},`).join("\n")}\n${indent}]`;
    return `{\n${Object.entries(v)
        .map(([k, x]) => `${inner}${key(k)}: ${printLiteral(x, inner, width)},`)
        .join("\n")}\n${indent}}`;
}
export function renderCasesFile(scan, opts) {
    const hand = opts.hand ?? { text: EMPTY_HAND, caseSites: [], skippedSites: [] };
    const handCaseSites = new Set(hand.caseSites);
    const handSkippedSites = new Set(hand.skippedSites);
    const cases = scan.cases.filter((c) => !handCaseSites.has(c.site));
    const skipped = scan.skipped.filter((s) => !handSkippedSites.has(s.site));
    const replaced = [...scan.cases.filter((c) => handCaseSites.has(c.site)), ...scan.skipped.filter((s) => handSkippedSites.has(s.site))].map((x) => x.site);
    const found = new Set([...scan.cases, ...scan.skipped, ...scan.couldNotRead].map((x) => x.site));
    const orphaned = [...hand.caseSites, ...hand.skippedSites].filter((s) => !found.has(s));
    const list = (items) => (items.length ? `[\n${items.map((x) => `  ${printLiteral(x, "  ")},`).join("\n")}\n]` : "[]");
    const caseEntries = cases;
    const text = [
        `${GENERATED_MARK}, from the admin's source:`,
        `//   ${opts.command}`,
        "// Run it again after the admin changes. It writes this whole file again except the hand-written block below,",
        "// which it keeps as it is. Plain data, with no import from the Kit, for `glow-kit compare --cases <this file>`",
        '// (Kit README, "Generate the cases file").',
        "//",
        "//   - `cases`: every useFind* hook and api.<model>.find* call whose model and select are written as literals.",
        "//     An option built at run time is left out of `args` and named in `computed`; a findOne's id that is not a",
        `//     literal number is "${RECORD_OF_SHOP}" (the Shop's lowest id of that model).`,
        "//   - `skipped`: every action, Shopify call and hand-off of `api`, with why compare does not run it.",
        "//   - `couldNotRead`: calls the scan found and could not turn into a case, with file, line and reason, and cases",
        "//     written without what is built at run time. compare does not read this list: a person does.",
        "",
        "export interface CompareCase {",
        "  site: string;",
        "  model: string;",
        '  method: "findMany" | "findFirst" | "findOne" | "maybeFindFirst" | "maybeFindOne";',
        "  args: unknown[];",
        "  /** Options built at run time, left out of `args`. */",
        "  computed?: string[];",
        "}",
        "",
        "export interface SkippedCall {",
        "  site: string;",
        "  call: string;",
        "  reason: string;",
        "}",
        "",
        "export interface UnreadCall {",
        "  site: string;",
        "  call: string;",
        "  reason: string;",
        "}",
        "",
        HAND_BEGIN,
        hand.text,
        HAND_END,
        "",
        `const scannedCases: CompareCase[] = ${list(caseEntries)};`,
        "",
        `const scannedSkipped: SkippedCall[] = ${list(skipped)};`,
        "",
        "export const cases: CompareCase[] = [...handCases, ...scannedCases];",
        "export const skipped: SkippedCall[] = [...handSkipped, ...scannedSkipped];",
        "",
        `export const couldNotRead: UnreadCall[] = ${list(scan.couldNotRead)};`,
        "",
    ].join("\n");
    return { text, replaced, orphaned };
}

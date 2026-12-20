import { PLAYBOOK } from "./porting-md.js";
export const AGENTS_FILE = "AGENTS.md";
export const AGENTS_START = "<!-- glow-kit port: porting playbook -->";
export const AGENTS_END = "<!-- /glow-kit port -->";
export function agentsFile(files) {
    if (files.includes(AGENTS_FILE))
        return AGENTS_FILE;
    return [...files].sort().find((f) => f.toLowerCase() === AGENTS_FILE.toLowerCase()) ?? AGENTS_FILE;
}
export const playbookPath = (kit) => `node_modules/${kit}/docs/porting-playbook.md`;
export function agentsSection(kit) {
    return [
        AGENTS_START,
        "## Finishing the move from Gadget",
        "",
        "This App is moving from Gadget to the Glow Kit. `glow-kit port` made the mechanical edits; `PORTING.md` lists",
        "what is left, one checkbox each, and every checkbox links to the section of the porting playbook that says how",
        "to find the case, what Gadget did, what the Kit does, the fix and what to check. Read the playbook's first",
        "sections (the order of work, when a port is done, what an agent must not do) before the first checkbox.",
        "",
        `- In this checkout, after \`npm install\`: \`${playbookPath(kit)}\``,
        `- Online: ${PLAYBOOK}`,
        "",
        "In a port, never run `ggt`, deploy to Gadget, or read or print a secret (`.env*`, `.npmrc`, tokens, keys). Never",
        "change the App's Shopify scopes, drop a model or take a grant away without a person's yes.",
        AGENTS_END,
    ].join("\n");
}
export function withAgentsSection(current, kit) {
    if (current !== null && current.includes(AGENTS_START))
        return current;
    const section = agentsSection(kit);
    if (current === null || current.trim() === "")
        return `# Agent notes\n\n${section}\n`;
    return `${current.replace(/\s*$/, "")}\n\n${section}\n`;
}

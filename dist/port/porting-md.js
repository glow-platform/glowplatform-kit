export const PLAYBOOK = "https://github.com/glow-platform/glowplatform-kit/blob/main/docs/porting-playbook.md";
const loc = (file, line) => (file ? `\`${file}${line ? `:${line}` : ""}\`` : "the App");
const SECTIONS = [
    { category: "unsupported", heading: "Not supported by the Kit", intro: "The Kit has no answer for these yet: each needs a decision before the move, or work in the Kit." },
    { category: "agent", heading: "Needs an agent", intro: "Each has a known answer that depends on the App's code." },
    { category: "differs", heading: "Works differently on the Kit", intro: "The Kit runs these, differently: check each still does what the App needs." },
];
export function renderPorting(input) {
    const out = [
        `# Porting ${input.name} to the Glow Kit`,
        "",
        `Written by \`${input.generatedBy}\`. It made the edits that have one right answer and lists the rest as`,
        "checkboxes, each with its file and line and the playbook section that says how. Tick a box when its",
        "work is done. Running `glow-kit port` again changes nothing it already did, and leaves this file alone",
        "once it has been edited.",
        "",
    ];
    const todo = (file, line, title, detail, code, ticked = false) => `- [${ticked ? "x" : " "}] ${loc(file, line)}: **${title}**. ${detail.replace(/\.$/, "")}. ([playbook](${PLAYBOOK}#${code}))`;
    for (const section of SECTIONS) {
        const items = input.findings.map((f, i) => ({ f, i })).filter(({ f }) => f.category === section.category);
        if (!items.length)
            continue;
        out.push(`## ${section.heading}`, "", section.intro, "");
        for (const { f, i } of items) {
            const ticked = input.resolved.has(i);
            const at = f.at.length ? f.at : [{ file: "", line: 0 }];
            out.push(todo(at[0].file, at[0].line, f.title, `${f.detail}${ticked ? " (done by the port)" : `. ${f.fix}`}`, f.code, ticked));
            for (const more of at.slice(1))
                out.push(`  - also ${loc(more.file, more.line)}`);
        }
        out.push("");
    }
    if (input.todos.length) {
        out.push("## Left by the port", "", "Edits the port did not make, because they have more than one right answer or need what it cannot reach (the network, an account, a decision).", "");
        for (const t of input.todos)
            out.push(todo(t.file, t.line, t.title, t.detail, t.code));
        out.push("");
    }
    out.push("## Done by the port", "");
    for (const d of input.done)
        out.push(`- \`${d.file}\` ${d.kind === "remove" ? "removed" : d.kind === "create" ? "written" : "rewritten"}: ${d.why.join("; ")}`);
    out.push("");
    return out.join("\n");
}

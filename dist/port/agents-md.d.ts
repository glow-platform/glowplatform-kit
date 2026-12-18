export declare const AGENTS_FILE = "AGENTS.md";
export declare const AGENTS_START = "<!-- glow-kit port: porting playbook -->";
export declare const AGENTS_END = "<!-- /glow-kit port -->";
/** The playbook inside the App's checkout, once the Kit is installed. */
export declare const playbookPath: (kit: string) => string;
export declare function agentsSection(kit: string): string;
/**
 * AGENTS.md with the section in it: the file as it is when the section is already there (whatever a person
 * has written around it, or in it), else the file with the section added at the end, else a new file.
 */
export declare function withAgentsSection(current: string | null, kit: string): string;

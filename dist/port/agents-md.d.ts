export declare const AGENTS_FILE = "AGENTS.md";
export declare const AGENTS_START = "<!-- glow-kit port: porting playbook -->";
export declare const AGENTS_END = "<!-- /glow-kit port -->";
/**
 * The App's agent-notes file: the one at its root named AGENTS.md in any case (JourneyGlow's is `agents.md`, #412),
 * AGENTS.md itself first when a case-sensitive checkout has more than one, else AGENTS.md to create. The port keeps the
 * App's own name: writing AGENTS.md beside `agents.md` would land on it on a case-insensitive disk, and give Git two
 * files differing only in case on a case-sensitive one.
 */
export declare function agentsFile(files: readonly string[]): string;
/** The playbook inside the App's checkout, once the Kit is installed. */
export declare const playbookPath: (kit: string) => string;
export declare function agentsSection(kit: string): string;
/**
 * AGENTS.md with the section in it: the file as it is when the section is already there (whatever a person
 * has written around it, or in it), else the file with the section added at the end, else a new file.
 */
export declare function withAgentsSection(current: string | null, kit: string): string;

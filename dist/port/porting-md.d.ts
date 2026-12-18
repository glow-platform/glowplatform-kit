import type { Finding } from "../assess/index.js";
import type { Todo } from "./types.js";
/**
 * The porting playbook (glow-platform#3277), one section per finding code: `<PLAYBOOK>#<code>`. It is
 * `docs/porting-playbook.md` here, ships in the package, and is linked on the public mirror, the one copy
 * a Client's agent can open (this repository is private, and the public scan refuses its address).
 */
export declare const PLAYBOOK = "https://github.com/glow-platform/glowplatform-kit/blob/main/docs/porting-playbook.md";
export interface PortingInput {
    name: string;
    generatedBy: string;
    /** What the port changed, by file. */
    done: Array<{
        file: string;
        kind: string;
        why: string[];
    }>;
    findings: Finding[];
    /** Findings the port resolved, by index into `findings`. */
    resolved: ReadonlySet<number>;
    todos: Todo[];
}
export declare function renderPorting(input: PortingInput): string;

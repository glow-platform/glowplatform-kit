import type { Todo } from "./types.js";
export interface Link {
    path: string;
    target: string;
    /** The target, repository-relative, when it is inside the tree. */
    inside: string | null;
    kind: "file" | "dir" | "missing";
}
/** Every symlink in the tree, notes folders included (assess's reader skips those), never followed. */
export declare function listSymlinks(root: string): Link[];
/** Every regular file under `dir` (repository-relative), for removing a folder. */
export declare function filesUnder(root: string, dir: string): string[];
/** Agent notes about Gadget (`.claude/skills/gadget-*`, `.agents/skills/gadget-*`, `.cursor/rules/gadget*`): wrong advice once the App runs on the Kit. */
export declare function gadgetNotesDirs(root: string): string[];
export interface LinkPlan {
    remove: Array<{
        path: string;
        why: string;
    }>;
    /** A file symlink inside the tree: replaced by a copy of what it points at. */
    copy: Array<{
        path: string;
        content: string;
        why: string;
    }>;
    todos: Todo[];
}
/**
 * A Gadget-only symlink (its path or target names Gadget) comes out. A link to a file in
 * the tree becomes that file. Anything else (a folder, outside the tree, broken) is the
 * App's to decide.
 */
export declare function planSymlinks(root: string, links: Link[]): LinkPlan;
/** A workflow that runs Gadget's CLI (`ggt push`, `ggt deploy`): it would push the Kit's code to Gadget. */
export declare function isGadgetWorkflow(text: string): boolean;
/**
 * `.github/workflows/kit-ci.yml`: the template's App CI, the App's tests against a Postgres service, and a check that
 * the committed Shopify configs match app.ts. It passes on the port's own pull request (glow-platform#3350): a missing
 * package-lock.json fails first with how to make one, and an environment app.ts gives no delivery yet (its Pub/Sub topic
 * comes with `provision`, after the merge) skips that config's check with a notice. Once app.ts names the topic, the
 * check holds the config to it.
 */
export declare function kitCiWorkflow(dev: boolean): string;
/** One checkbox per yarn or pnpm lockfile: the Platform builds with npm, from a committed package-lock.json. */
export declare function lockfileTodos(lockfiles: string[]): Todo[];

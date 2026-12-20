import fs from "node:fs";
import path from "node:path";
import { isSecretFile } from "../assess/tree.js";
import { kitRef, PUBLIC_KIT_PACKAGE } from "../kit-package.js";
import { ciWorkflow } from "../template/index.js";
const SKIP = new Set(["node_modules", ".git", ".gadget", ".glow-kit"]);
export function listSymlinks(root) {
    const out = [];
    const walk = (dir, rel) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            if (SKIP.has(e.name))
                continue;
            const r = rel ? `${rel}/${e.name}` : e.name;
            const full = path.join(dir, e.name);
            if (e.isSymbolicLink()) {
                const target = fs.readlinkSync(full);
                const abs = path.resolve(dir, target);
                const relTarget = path.relative(root, abs);
                const inside = relTarget && !relTarget.startsWith("..") && !path.isAbsolute(relTarget) ? relTarget.split(path.sep).join("/") : null;
                let kind = "missing";
                try {
                    kind = fs.statSync(full).isDirectory() ? "dir" : "file";
                }
                catch {
                    kind = "missing";
                }
                out.push({ path: r, target, inside, kind });
            }
            else if (e.isDirectory())
                walk(full, r);
        }
    };
    walk(root, "");
    return out;
}
export function filesUnder(root, dir) {
    const out = [];
    const walk = (abs, rel) => {
        for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
            const r = `${rel}/${e.name}`;
            if (e.isDirectory())
                walk(path.join(abs, e.name), r);
            else
                out.push(r);
        }
    };
    if (fs.existsSync(path.join(root, dir)) && fs.lstatSync(path.join(root, dir)).isDirectory())
        walk(path.join(root, dir), dir);
    return out.sort();
}
const gadgetNamed = (p) => /(^|[/._-])gadget([/._-]|$)/i.test(p);
export function gadgetNotesDirs(root) {
    const out = [];
    for (const parent of [".claude/skills", ".agents/skills", ".cursor/rules", ".cursor/skills"]) {
        const abs = path.join(root, parent);
        if (!fs.existsSync(abs) || !fs.lstatSync(abs).isDirectory())
            continue;
        for (const e of fs.readdirSync(abs, { withFileTypes: true }))
            if (e.isDirectory() && /^gadget/i.test(e.name))
                out.push(`${parent}/${e.name}`);
    }
    return out.sort();
}
export function planSymlinks(root, links) {
    const plan = { remove: [], copy: [], todos: [] };
    for (const l of links) {
        if (gadgetNamed(l.path) || gadgetNamed(l.target)) {
            plan.remove.push({ path: l.path, why: `a symlink to Gadget's ${l.target} (Gadget-only)` });
        }
        else if (l.kind === "file" && l.inside && !isSecretFile(l.inside) && !links.some((o) => o.path === l.inside)) {
            plan.copy.push({ path: l.path, content: fs.readFileSync(path.join(root, l.inside), "utf8"), why: `the symlink to ${l.inside} becomes the file (a build from a copy of the repository may not keep a link)` });
        }
        else {
            plan.todos.push({
                file: l.path, line: 0, code: "symlink", title: "A symlink the port left",
                detail: l.kind === "missing" ? `\`${l.path}\` → \`${l.target}\` points at nothing: delete it` : l.inside ? `\`${l.path}\` → a folder in the repository: replace it with the folder, or point the code at it` : `\`${l.path}\` → outside the repository: commit what it points at, or delete it`,
            });
        }
    }
    return plan;
}
export function isGadgetWorkflow(text) {
    return /(^|[\s"'`;&|(])(npx\s+|yarn\s+)?ggt\s+(push|deploy|sync|dev|pull)\b|@gadgetinc\/ggt/m.test(text);
}
export function kitCiWorkflow(dev) {
    const base = ciWorkflow(true, kitRef(PUBLIC_KIT_PACKAGE)).replace(/^name: CI\n/, "name: Kit CI\n");
    const job = base
        .replace("    timeout-minutes: 10\n    steps:\n", `    timeout-minutes: 20
    services:
      postgres:
        # The official image, from its mirror on Amazon ECR Public: Docker Hub refused the hosted runners with 429.
        image: public.ecr.aws/docker/library/postgres:18
        env:
          POSTGRES_HOST_AUTH_METHOD: trust
        ports:
          - 5418:5432
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 2s
          --health-timeout 5s
          --health-retries 30
    env:
      KIT_TEST_DATABASE_URL: postgres://postgres@127.0.0.1:5418/postgres
    steps:
`)
        .replace("      - run: npm ci\n", `      # A repository without a Yarn lock can still be missing npm's lockfile.
      - name: package-lock.json is committed
        run: |
          if [ ! -f package-lock.json ]; then
            echo "::error file=package.json::No package-lock.json, and CI installs with npm ci. In the App: npm install, commit package-lock.json, git rm the yarn or pnpm lockfile, and push (PORTING.md, port-lockfile)"
            exit 1
          fi
      - run: npm ci
`);
    if (job === base || !job.includes("package-lock.json is committed"))
        throw new Error("kitCiWorkflow: the App template's CI changed shape");
    const check = (env) => `NODE_OPTIONS=--import=tsx npx glow-kit webhooks toml --env ${env} --check --if-delivered app.ts`;
    return `# The App's CI on the Glow Kit: written by \`glow-kit port\` from the Kit's App template. It replaces
# Gadget's workflows, which ran \`ggt\` against Gadget. Tests only: the Platform's release deploys.
${job}      # The committed Shopify configs carry the webhook subscriptions app.ts declares. Until app.ts names an
      # environment's Pub/Sub topic (the Platform makes it at provision), that environment's check is skipped.
      - name: Shopify webhook config matches app.ts
        run: |
          ${check("production")}${dev ? `\n          ${check("dev")}` : ""}
      - name: Test
        run: npm test --if-present
`;
}
export function lockfileTodos(lockfiles) {
    return lockfiles
        .filter((f) => /(^|\/)(yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$/.test(f))
        .map((f) => {
        const dir = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : ".";
        return {
            file: f, line: 0, code: "port-lockfile", title: "Replace the lockfile with npm's",
            detail: `in \`${dir}\`: \`npm install\` (it reads ${f.split("/").at(-1)}'s pins), commit package-lock.json, then \`git rm ${f}\`. The port converts Yarn locks only at the root and in extensions. npm refuses peer conflicts that yarn ignored (an ERESOLVE): settle each with an \`overrides\` entry in package.json rather than \`--legacy-peer-deps\``,
        };
    });
}

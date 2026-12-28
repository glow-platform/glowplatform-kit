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
    env:
      KIT_TEST_DATABASE_URL: postgres://postgres@127.0.0.1:5418/postgres
    steps:
      # A \`services:\` container has one address and cannot fall back, and a public registry can refuse a hosted runner
      # for downloads that other people made from the same address. The tag, not a digest, so the App gets Postgres
      # 18's updates without anyone editing this file.
      - name: Start Postgres 18
        run: |
          set -euo pipefail
          image=""
          refusals=""
          for source in mirror.gcr.io/library/postgres public.ecr.aws/docker/library/postgres docker.io/library/postgres; do
            if out=$(timeout 120 docker pull --quiet "$source:18" 2>&1); then
              image="$source:18"
              break
            fi
            why=$(tail -n 1 <<<"$out")
            echo "::warning::$source did not give the Postgres image: \${why:-no answer in 120 seconds}"
            refusals="$refusals $source: \${why:-no answer in 120 seconds}."
          done
          if [ -z "$image" ]; then
            echo "::error::No test ran: all three sources refused the Postgres image. The code is not the cause; run the job again.$refusals"
            exit 1
          fi
          docker run --detach --pull never --name postgres --env POSTGRES_HOST_AUTH_METHOD=trust --publish 127.0.0.1:5418:5432 "$image"
          # Over TCP: the image's setup server answers on the socket only, and stops again before the real one starts.
          for _ in {1..60}; do
            if docker exec postgres pg_isready --host 127.0.0.1 --username postgres; then
              echo "Postgres 18 is ready, from $image"
              exit 0
            fi
            sleep 1
          done
          docker logs postgres
          echo "::error::Postgres started but was not ready in 60 seconds. Its log is above."
          exit 1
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
${job}      # A grant filter the Kit cannot honour stops the App's start, and a release migrates the database before that
      # start. So it fails here first, with the role, the model and the file named. It comes after the build, because a
      # compiled App's filter files are looked for in its output folder.
      - name: Portability rules and grant filters
        run: npx glow-kit check-portability .
      # The committed Shopify configs carry the webhook subscriptions app.ts declares. Until app.ts names an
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

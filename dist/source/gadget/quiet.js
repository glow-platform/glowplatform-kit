export const FORWARD_ROUTE = "api/routes/GET-[...].js";
function originOf(url) {
    let u;
    try {
        u = new URL(url);
    }
    catch {
        throw new Error(`forwardTo ${JSON.stringify(url.slice(0, 80))} is not a URL`);
    }
    if (u.protocol !== "https:" || u.username || u.password || (u.pathname !== "/" && u.pathname !== "") || u.search || u.hash) {
        throw new Error(`forwardTo ${JSON.stringify(url.slice(0, 80))}: the Platform's address is https://<host>, with no path`);
    }
    return u.origin;
}
export function forwardRoute(to) {
    return [
        `// Written by glow-kit (the Gadget Source's quiet-and-forward): this App has moved to`,
        `// the Glow Platform. Every GET is sent on to the same path and query there. Delete this file to stop.`,
        `const TO = ${JSON.stringify(originOf(to))};`,
        ``,
        `export default async function route({ request, reply }) {`,
        `  const path = typeof request.url === "string" && request.url.startsWith("/") && !request.url.startsWith("//") ? request.url : "/";`,
        `  await reply.code(302).header("location", TO + path).header("cache-control", "no-store").send();`,
        `}`,
        ``,
    ].join("\n");
}
function scheduleStep(s) {
    return {
        kind: "quiet",
        by: "person",
        text: `remove the \`scheduler\` trigger (${s.cron} ${s.timezone}) from \`${s.action}\`'s options in ${s.at.file}, so Gadget's production stops running it`,
        at: s.at,
    };
}
export const gadgetQuietAndForward = {
    plan(request) {
        const to = originOf(request.forwardTo);
        const inv = request.inventory;
        const slug = inv.source.slug;
        const from = slug ? `https://${slug}.gadget.app` : null;
        const steps = [];
        const changes = [];
        const schedules = [...inv.schedules];
        steps.push(...schedules.map(scheduleStep));
        const taken = inv.routes.find((r) => r.kind === "route" && r.path === "/*" && r.methods.includes("GET"));
        if (taken) {
            steps.push({ kind: "forward", by: "person", text: `the App already answers every GET in ${taken.at.file}: make that route send each request to ${to} with the same path and query (a 302), instead of the generated ${FORWARD_ROUTE}`, at: taken.at });
        }
        else {
            changes.push({ file: FORWARD_ROUTE, content: forwardRoute(to), why: `send every GET to ${from ?? "the Gadget App"} on to ${to}, same path and query` });
            steps.push({ kind: "forward", by: "change", text: `add ${FORWARD_ROUTE} (in \`changes\`) to the Gadget App's repository` });
        }
        if (schedules.length || changes.length || taken) {
            steps.push({
                kind: "quiet",
                by: "person",
                text: "push the edits to the Gadget App's development environment (`ggt push`) holding exactly production's code plus these edits, then deploy it to production (`ggt deploy`)",
            });
        }
        if (schedules.length)
            steps.push({ kind: "check", by: "person", text: `after the deploy, Gadget's production logs show none of the ${schedules.length} scheduled action(s) starting at its next due time, and the Platform's /health shows the schedules fresh` });
        if (from)
            steps.push({ kind: "check", by: "person", text: `a GET to ${from}/<a path the App served> answers 302 with location ${to}/<the same path>` });
        else
            steps.push({ kind: "check", by: "person", text: "the inventory names no Gadget slug: find the App's production address, and check a GET there answers 302 to the Platform" });
        const undo = [
            ...(schedules.length ? [`restore the \`scheduler\` triggers of ${schedules.map((s) => `\`${s.action}\``).join(", ")} in the Gadget App`] : []),
            `delete ${taken ? `the forwarding added to ${taken.at.file}` : FORWARD_ROUTE}`,
            "push and deploy the Gadget App again (`ggt push`, then `ggt deploy`), and stop the Platform's schedules so only one copy runs",
        ];
        return { source: "gadget", from, to, schedules, steps, changes, undo };
    },
};

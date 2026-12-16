import { Kind, parse, valueFromASTUntyped } from "graphql";
import { AppProxyError, verifyAppProxyRequest } from "../auth/app-proxy.js";
import { capture, reportingOn } from "../report/reporter.js";
import { asBrowserError, errors } from "./errors.js";
import { storefrontRole } from "./permissions.js";
import { MAX_BODY_DEPTH, tooDeep } from "./rpc.js";
export const APP_PROXY_PATH = "/_kit/app-proxy";
export const APP_PROXY_BODY_LIMIT = 64 * 1024;
const MAX_TOKENS = 500;
const ENVELOPE = new Set(["success", "errors", "result"]);
const ERROR_FIELDS = new Set(["message", "code"]);
const keyOf = (field) => field.alias?.value ?? field.name.value;
function refuse(message) {
    throw errors.badRequest(`app proxy: ${message}`);
}
function fieldsOf(node, what) {
    const selections = node.selectionSet?.selections ?? [];
    if (!selections.length)
        refuse(`${what} selects nothing`);
    return selections.map((s) => {
        if (s.kind !== Kind.FIELD)
            refuse("fragments are not supported");
        if (s.directives?.length)
            refuse("directives are not supported");
        return s;
    });
}
export function parseAppProxyCall(body) {
    if (!body || typeof body !== "object" || Array.isArray(body))
        refuse("the body must be a JSON object");
    if (tooDeep(body, MAX_BODY_DEPTH))
        refuse(`the request nests more than ${MAX_BODY_DEPTH} levels deep`);
    const { query, variables } = body;
    if (typeof query !== "string")
        refuse('the body needs a string "query"');
    if (variables !== undefined && variables !== null && (typeof variables !== "object" || Array.isArray(variables)))
        refuse('"variables" must be an object');
    let document;
    try {
        document = parse(query, { noLocation: true, maxTokens: MAX_TOKENS });
    }
    catch {
        refuse("the query does not parse");
    }
    const [operation, ...others] = document.definitions;
    if (!operation || others.length || operation.kind !== Kind.OPERATION_DEFINITION || operation.operation !== "mutation")
        refuse("send one mutation");
    const roots = fieldsOf(operation, "the mutation");
    if (roots.length !== 1)
        refuse("run one action per request");
    const root = roots[0];
    const given = Object.assign(Object.create(null), variables);
    for (const { variable, defaultValue } of operation.variableDefinitions ?? []) {
        const name = variable.name.value;
        if (!(name in given) && defaultValue)
            given[name] = valueFromASTUntyped(defaultValue);
    }
    const params = Object.create(null);
    for (const argument of root.arguments ?? []) {
        const value = valueFromASTUntyped(argument.value, given);
        if (value !== undefined)
            params[argument.name.value] = value;
    }
    const envelope = fieldsOf(root, root.name.value).map((field) => {
        const name = field.name.value;
        if (!ENVELOPE.has(name))
            refuse(`an action answers success, errors and result, not ${name}`);
        if (name !== "errors") {
            if (field.selectionSet)
                refuse(`${name} has no fields to select`);
            return { key: keyOf(field), name, of: [] };
        }
        const of = fieldsOf(field, "errors");
        for (const f of of)
            if (!ERROR_FIELDS.has(f.name.value))
                refuse(`an error has message and code, not ${f.name.value}`);
        return { key: keyOf(field), name, of };
    });
    return {
        action: root.name.value,
        params: { ...params },
        answer(outcome) {
            const failed = "errors" in outcome ? outcome.errors : null;
            const value = ({ name, of }) => {
                if (name === "success")
                    return !failed;
                if (name === "result")
                    return "result" in outcome ? outcome.result : null;
                return failed?.map((e) => Object.fromEntries(of.map((f) => [keyOf(f), f.name.value === "code" ? (e.extensions.code ?? null) : e.message]))) ?? null;
            };
            return { data: { [keyOf(root)]: Object.fromEntries(envelope.map((field) => [field.key, value(field)])) } };
        },
    };
}
const isUnexpected = (error) => !error.extensions.code || error.extensions.code === "GGT_UNKNOWN";
function publicErrors(e) {
    return e.body.errors.map((error) => (isUnexpected(error) ? { ...error, message: "GGT_UNKNOWN: the action could not be completed" } : error));
}
export function mountAppProxy(fastify, engine, options) {
    const verified = new WeakMap();
    for (const path of [APP_PROXY_PATH, `${APP_PROXY_PATH}/`]) {
        fastify.post(path, {
            bodyLimit: APP_PROXY_BODY_LIMIT,
            onRequest: async (request, reply) => {
                try {
                    verified.set(request, verifyAppProxyRequest(request.raw.url ?? "", { apiSecret: options.apiSecret }));
                }
                catch (error) {
                    if (!(error instanceof AppProxyError))
                        throw error;
                    request.log.info({ reason: error.reason }, "app proxy: request refused");
                    await reply.code(401).header("cache-control", "no-store").send({ errors: [{ message: "this request was not signed by Shopify" }] });
                }
            },
        }, async (request, reply) => {
            reply.header("cache-control", "no-store");
            let call;
            let shopId = null;
            try {
                const appProxy = verified.get(request);
                if (!appProxy)
                    throw new Error("app proxy: the request was not verified");
                call = parseAppProxyCall(request.body);
                shopId = await options.shops.idOf(appProxy.shop);
                if (!shopId || (options.installed && !(await options.installed(shopId))))
                    throw errors.permissionDeniedGlobalAction(storefrontRole(appProxy), call.action);
                const { data } = await engine.handle({ op: "globalAction", action: call.action, params: call.params }, { kind: "shop", shopId, appProxy });
                return call.answer({ result: data });
            }
            catch (error) {
                const e = asBrowserError(error);
                if (e.status >= 500 || e.body.errors.some(isUnexpected)) {
                    request.log.error({ err: error }, "app proxy: the action failed");
                    if (reportingOn())
                        capture(error, { kind: "rpc", name: call ? `appProxy ${call.action}` : "appProxy", shop: { id: shopId ?? undefined } });
                }
                const told = publicErrors(e);
                if (call && e.body.kind !== "graphql")
                    return call.answer({ errors: told });
                return reply.code(e.status).send({ errors: told });
            }
        });
    }
}

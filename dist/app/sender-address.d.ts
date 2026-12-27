import type { IncomingHttpHeaders } from "node:http";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { GlowEnv } from "../config/env.js";
/**
 * Who sent a request: `request.ip`, for a limit or a log. It says where a request came from, never who may do what.
 *
 * X-Forwarded-For starts with whatever the sender wrote. Only the entries at its right-hand end were added on the way in:
 *
 *   production  the Platform's balancer adds two, the sender and itself:       ..., SENDER, balancer
 *               behind Cloudflare the sender is one further left:   ..., SENDER, Cloudflare, balancer
 *   elsewhere   Google's front end (or a developer's tunnel) adds one:         ..., SENDER
 *
 * Cloudflare is stepped over only when the balancer saw one of its addresses, on the App's own glowplatform.app host (a
 * Client's own domain never passes it), and not for a request made by a Worker or Cloudflare's hosted browser. Anybody
 * can run those, and they send from Cloudflare's addresses with an X-Forwarded-For of their own making, but nobody can
 * take off the header that Cloudflare adds to them.
 * Whatever is not recognised gives the address our own side added, or the socket's: never one further left.
 */
export declare function senderAddress(req: {
    headers: IncomingHttpHeaders;
    socketIp?: string | undefined;
}, env: GlowEnv | undefined): string;
/** The entries of X-Forwarded-For, left to right. */
export declare function forwardedEntries(headers: IncomingHttpHeaders): string[];
/**
 * Sets `request.ip` on every request. Fastify's own is the leftmost entry under `trustProxy: true`, which stays on for
 * the host and the protocol. Fastify's trust function is given an address and not the request, so it can't decide this.
 * Call before any other hook. In dev the first forwarded request also logs how many entries it had, never an address.
 */
export declare function installSenderAddress(fastify: FastifyInstance, env: GlowEnv | undefined): void;
/** The same for the request log, whose first line is written before any hook runs. */
export declare const senderOf: (request: FastifyRequest, env: GlowEnv | undefined) => string;

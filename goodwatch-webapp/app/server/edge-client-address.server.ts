// Puts the visitor's address back into X-Real-Ip and X-Forwarded-For when a request came through GoodWatch's own
// Cloudflare zone, before any part of the app reads them (docs/cloudflare-proxy-cutover.md).
//
// Why: abio's proxy overwrites both headers with the address that connected to it, and it doesn't trust Cloudflare for
// forwarded headers. Once goodwatch.app is proxied, that address is a Cloudflare edge, so every limit that counts by
// address (search, person pages, the auth endpoints, poster impressions, hot cards, feedback) would put thousands of
// visitors on a handful of edge addresses. Cloudflare sends the visitor's address in CF-Connecting-IP.
//
// A request counts as coming through GoodWatch's zone when both hold:
// - The connecting address, X-Real-Ip as abio's proxy wrote it, is in Cloudflare's published ranges. abio's proxy
//   must keep overwriting that header: don't add Cloudflare's ranges to its forwardedHeaders.trustedIPs (for a trusted
//   peer Traefik keeps an X-Real-Ip that arrived with the request). vector1's proxy trusts abio and keeps the header,
//   so the instance and search roles there see the same.
// - GW-Edge-Key carries one of the keys in EDGE_ORIGIN_KEYS. A request header transform rule in the zone sets it on
//   every proxied request, overwriting anything the visitor sent. The ranges alone aren't enough: someone else's
//   Worker reaches the origin from the same ranges, and can choose CF-Connecting-IP.
// Then X-Real-Ip and X-Forwarded-For become the validated visitor address. The app always receives headers without
// GW-Edge-Key, GW-Verified-Search, GW-Verified-Bot, CF-Connecting-IP, True-Client-IP or X-Client-IP, and CF-IPCountry
// only from keyed requests. GW-Verified-Bot is read first: on a request through the zone it marks a verified crawler
// for the overload shedder (verified-crawler.server.ts).
//
// Without EDGE_ORIGIN_KEYS nothing is restored: behind Cloudflare, the limits would count edges. Set it before the
// flip. Keys are comma-separated (two during a rotation), at least 32 characters each.
//
// The ranges are Cloudflare's published lists (https://www.cloudflare.com/ips-v4 and /ips-v6), read on November 13,
// 2026. Cloudflare announces changes ahead; the cut-over doc says what else to update with them.
//
// Settings: EDGE_ORIGIN_KEYS (see above); EDGE_CLIENT_ADDRESS=off stops the address rewriting. The metric
// goodwatch_edge_client_address_total counts the outcomes.
import { BROWSE_EDGE_HEADER, BROWSE_EDGE_PATH, BROWSE_EDGE_PROOF } from "../utils/browse-edge.ts"
import { browseProofs, canonicalBrowseTarget, trustedBrowseProof } from "./browse-edge.server.ts"
import { createHash, timingSafeEqual } from "node:crypto"
import { subscribe } from "node:diagnostics_channel"
import type { IncomingHttpHeaders, IncomingMessage } from "node:http"
import { BlockList, isIPv4 } from "node:net"
import { counter } from "./metrics/registry.server.ts"
import { canonicalAddress } from "./search-bot-verification.server.ts"
import { isHealthPath } from "./lifecycle.server.ts"
import {
	VERIFIED_BOT_HEADER,
	crawlerCategoryOf,
	markVerifiedCrawler,
} from "./verified-crawler.server.ts"

export const CLOUDFLARE_RANGES = [
	"173.245.48.0/20",
	"103.21.244.0/22",
	"103.22.200.0/22",
	"103.31.4.0/22",
	"141.101.64.0/18",
	"108.162.192.0/18",
	"190.93.240.0/20",
	"188.114.96.0/20",
	"197.234.240.0/22",
	"198.41.128.0/17",
	"162.158.0.0/15",
	"104.16.0.0/13",
	"104.24.0.0/14",
	"172.64.0.0/13",
	"131.0.72.0/22",
	"2400:cb00::/32",
	"2606:4700::/32",
	"2803:f800::/32",
	"2405:b500::/32",
	"2405:8100::/32",
	"2a06:98c0::/29",
	"2c0f:f248::/32",
] as const

const cloudflare = new BlockList()
for (const range of CLOUDFLARE_RANGES) {
	const [network, prefix] = range.split("/")
	cloudflare.addSubnet(network, Number(prefix), isIPv4(network) ? "ipv4" : "ipv6")
}

export const EDGE_KEY_HEADER = "gw-edge-key"
// Headers that name a client or its place. Only Cloudflare may set them; X-Client-IP is one more that address
// helpers (remix-utils' getClientIPAddress) read first, so it never reaches the app either.
// This proxy-only credential never grants application admission or enters cache identity.
const EDGE_HEADERS = [
	EDGE_KEY_HEADER,
	"gw-verified-search",
	VERIFIED_BOT_HEADER,
	"cf-connecting-ip",
	"true-client-ip",
	"x-client-ip",
] as const
/** Cloudflare's country of the visitor: kept only on requests that came through the zone with its key. */
const EDGE_COUNTRY = "cf-ipcountry"
const MIN_KEY_LENGTH = 32

const single = (value: string | string[] | undefined) =>
	typeof value === "string" ? canonicalAddress(value.trim()) : null

const digest = (value: string) => createHash("sha256").update(value).digest()

/** Whether an address belongs to Cloudflare's published ranges. */
export function isCloudflareAddress(raw: string): boolean {
	const address = canonicalAddress(raw.trim())
	if (!address) return false
	return cloudflare.check(address, isIPv4(address) ? "ipv4" : "ipv6")
}

/** The usable keys of an EDGE_ORIGIN_KEYS value, as digests. Shorter keys are ignored. */
export function edgeKeys(setting: string | undefined): Buffer[] {
	return (setting ?? "")
		.split(",")
		.map((key) => key.trim())
		.filter((key) => key.length >= MIN_KEY_LENGTH)
		.map(digest)
}

const keyMatches = (value: string | string[] | undefined, keys: Buffer[]) => {
	if (typeof value !== "string" || !keys.length) return false
	const given = digest(value)
	let match = false
	for (const key of keys) match = timingSafeEqual(given, key) || match
	return match
}

export type EdgeOutcome = "cloudflare" | "unkeyed" | "invalid" | "direct" | "unknown"

/**
 * Strips edge headers from the supplied header map. Only a verified Cloudflare visitor address replaces X-Real-Ip
 * and X-Forwarded-For.
 */
export function restoreClientAddress(headers: IncomingHttpHeaders, keys: Buffer[]): EdgeOutcome {
	const peer = single(headers["x-real-ip"])
	const fromCloudflare = peer !== null && cloudflare.check(peer, isIPv4(peer) ? "ipv4" : "ipv6")
	const keyed = fromCloudflare && keyMatches(headers[EDGE_KEY_HEADER], keys)
	const visitor = keyed ? single(headers["cf-connecting-ip"]) : null
	for (const name of EDGE_HEADERS) delete headers[name]
	if (!keyed) delete headers[EDGE_COUNTRY]
	if (!visitor) {
		if (!peer) return "unknown"
		if (!fromCloudflare) return "direct"
		return keyed ? "invalid" : "unkeyed"
	}
	headers["x-real-ip"] = visitor
	headers["x-forwarded-for"] = visitor
	return "cloudflare"
}

const outcomes = counter(
	"goodwatch_edge_client_address_total",
	"Requests by how their client address was found: restored from Cloudflare (cloudflare), Cloudflare without the zone key (unkeyed), keyed without a valid visitor address (invalid), direct, or unknown.",
	["outcome"],
	6,
)
const verdicts = counter(
	"goodwatch_verified_bot_verdict_total",
	"Requests through the zone by Cloudflare's verified-bot verdict (verified-crawler.server.ts): crawler, other, or missing.",
	["verdict"],
	3,
)
const unknownKinds = counter(
	"goodwatch_edge_client_address_unknown_total",
	"Requests without a usable proxy address header, by bounded request kind.",
	["kind"],
	6,
)
export function unknownAddressKind(request: Pick<IncomingMessage, "url" | "headers" | "socket">) {
	if (isHealthPath(request.url)) return "health"
	const path = (request.url ?? "").split("?", 1)[0]
	if (path === "/metrics" && request.socket.localPort === Number(process.env.METRICS_PORT ?? 9464))
		return "metrics"
	if (path.startsWith("/assets/")) return "static"
	if (new URLSearchParams((request.url ?? "").split("?", 2)[1]).has("_data")) return "data"
	if (typeof request.headers.accept === "string" && request.headers.accept.includes("text/html"))
		return "document"
	return "other"
}

/** Publish a sanitized header map for the webapp and the Express and Vite Remix adapters. */
export function sanitizeRequest(
	request: Pick<IncomingMessage, "headers">,
	keys: Buffer[],
	restore: boolean,
): EdgeOutcome | null {
	// Node still scans rawHeaders using its original count after the diagnostics callback.
	// App code should use headers, which both Remix adapters use to build the Fetch Request.
	const headers = { ...request.headers }
	const outcome = restore ? restoreClientAddress(headers, keys) : null
	if (!restore) for (const name of [...EDGE_HEADERS, EDGE_COUNTRY]) delete headers[name]
	request.headers = headers
	return outcome
}

let started = false

/**
 * Before the server's request listeners run, once per process: strips edge headers from the app's header map, and
 * rewrites the address headers unless EDGE_CLIENT_ADDRESS is off.
 */
export function startEdgeClientAddress(): void {
	if (started) return
	started = true
	const restore = process.env.EDGE_CLIENT_ADDRESS !== "off"
	const keys = edgeKeys(process.env.EDGE_ORIGIN_KEYS)
	const proofKeys = browseProofs(process.env.EDGE_ORIGIN_KEYS)
	if (restore && !keys.length)
		console.warn(
			`EDGE_ORIGIN_KEYS has no key of at least ${MIN_KEY_LENGTH} characters: visitor addresses behind Cloudflare are not restored`,
		)
	// Node publishes this before it emits "request", so the shedder, page cache, browser gate and Remix all see the
	// rewritten headers.
	subscribe("http.server.request.start", (message) => {
		const request = (message as { request: IncomingMessage }).request
		// Read before the edge headers are stripped; it counts only when the request came through the zone with its key.
		const verifiedBot = request.headers[VERIFIED_BOT_HEADER]
		const outcome = sanitizeRequest(request, keys, restore)
		if (outcome === "cloudflare") {
			const crawler = crawlerCategoryOf(verifiedBot) !== null
			if (crawler) markVerifiedCrawler(request)
			// A zone request without the verdict means the transform rule is missing or broken.
			verdicts.inc([crawler ? "crawler" : verifiedBot === undefined ? "missing" : "other"])
		}
		const { headers } = request
		const proof = headers[BROWSE_EDGE_PROOF]
		delete headers[BROWSE_EDGE_PROOF]
		const variant = headers[BROWSE_EDGE_HEADER]
		if (variant !== undefined) {
			if (
				request.method === "GET" &&
				canonicalBrowseTarget(
					request.url,
					variant,
					outcome === "cloudflare" && trustedBrowseProof(proof, proofKeys),
				)
			) {
				request.url = BROWSE_EDGE_PATH
			} else {
				delete headers[BROWSE_EDGE_HEADER]
			}
		}
		if (request.url === BROWSE_EDGE_PATH || variant !== undefined)
			delete headers["gw-cache-identity"]
		if (outcome) outcomes.inc([outcome])
		if (outcome === "unknown") unknownKinds.inc([unknownAddressKind(request)])
	})
}

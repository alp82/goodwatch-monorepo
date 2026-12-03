import type { IncomingHttpHeaders } from "node:http"
import { hasAuthCookie } from "../utils/auth-cookie.ts"
import { BROWSER_COOKIE } from "../utils/browser-cookie.ts"
import {
	canonicalAddress,
	verifySearchBot,
	type SearchBot,
} from "./search-bot-verification.server.ts"
import { counter } from "./metrics/registry.server.ts"

type Head = { method?: string; url?: string; headers: IncomingHttpHeaders }
export type FilterFloodAnswer = {
	kind: "limited"
	status: number
	headers: Record<string, string>
	body: string
}
const browser = new RegExp(`(?:^|;\\s*)${BROWSER_COOKIE}=1(?:;|$)`)
const candidates = /Googlebot|Google-InspectionTool|Storebot-Google|bingbot/i
const outcomes = counter(
	"goodwatch_filter_flood_total",
	"Early filter flood policy outcomes.",
	["outcome"],
	4,
)
const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GoodWatch</title>
<script>(function(){var c="${BROWSER_COOKIE}=1",had=document.cookie.indexOf(c)>=0;document.cookie=c+"; Path=/; Max-Age=31536000; SameSite=Lax";if(!had&&document.cookie.indexOf(c)>=0)location.reload();else location.replace(location.pathname)})()</script></head><body><p>Loading GoodWatch…</p><noscript><a href="?">Continue to GoodWatch</a></noscript></body></html>`
const limited: FilterFloodAnswer = {
	kind: "limited",
	status: 429,
	headers: {
		"Content-Type": "text/html; charset=utf-8",
		"Content-Length": String(Buffer.byteLength(body)),
		"Cache-Control": "private, no-store",
		"Retry-After": "30",
		"X-Robots-Tag": "noindex",
		"GW-Filter-Flood": "check",
		Vary: "Cookie",
	},
	body,
}

/** Only filtered documents: never APIs, Remix data fetches, canonical pages or tracking-only browse URLs. */
function filtered(request: Head): boolean {
	if (request.method !== "GET" && request.method !== "HEAD") return false
	const [path, query] = (request.url ?? "").split("?", 2)
	if (!query) return false
	const params = new URLSearchParams(query)
	if (params.has("_data")) return false
	if (/^\/person\/[^/]+\/?$/.test(path)) return true
	return (
		/^\/(?:shows|movies|all)(?:\/|$)/.test(path) &&
		[...params.keys()].some((key) =>
			["with", "without", "year", "age", "love", "tone", "k", "at"].includes(key),
		)
	)
}

/** Reject the rotating-address filter sweep before DNS budgets, cache misses and rendering.
 * The cookie is a cheap script-capability hint, not authentication. Cloudflare challenges are the stronger defense.
 * DNS is reserved for search-crawler claims: browser impersonators must never fill the verifier's pending queue.
 */
export function createFilterFloodPolicy(
	options: {
		env?: Record<string, string | undefined>
		verify?: (address: string) => Promise<SearchBot>
	} = {},
) {
	return async (request: Head): Promise<FilterFloodAnswer | "crawler" | null> => {
		if (
			!filtered(request) ||
			browser.test(request.headers.cookie ?? "") ||
			hasAuthCookie(request.headers.cookie)
		)
			return null
		if (candidates.test(request.headers["user-agent"] ?? "")) {
			const env = options.env ?? process.env
			const header = (env.PERSON_TRUSTED_IP_HEADER || env.SEARCH_TRUSTED_IP_HEADER)?.toLowerCase()
			const raw = header ? request.headers[header] : undefined
			const address = typeof raw === "string" ? canonicalAddress(raw.trim()) : null
			// Fail open for crawler claims when ingress or DNS cannot establish an answer.
			const bot = address
				? await (options.verify ?? verifySearchBot)(address).catch(() => "unknown" as const)
				: "unknown"
			if (bot !== "unverified") {
				outcomes.inc([bot === "unknown" ? "dns-unavailable" : "verified-bot"])
				return "crawler"
			}
		}
		outcomes.inc(["limited"])
		return limited
	}
}
export const checkFilterFlood = createFilterFloodPolicy()

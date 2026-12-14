// Which requests come from a crawler that Cloudflare verified, for the overload shedder's crawler rule
// (overload-shed.server.ts). A user agent never decides it.
//
// A request header transform rule in the zone sets GW-Verified-Bot on every request to goodwatch.app, overwriting
// whatever the visitor sent: `v1;<cf.client.bot>;<cf.verified_bot_category>`, for example
// `v1;true;Search Engine Crawler` or `v1;false;`. The value counts only on a request that came through GoodWatch's zone
// with its key (edge-client-address.server.ts); a request that reached the origin another way may carry anything.
// The header itself never reaches the app: the edge module strips it with the other edge headers, and the verdict
// travels on the request object.
//
// The crawler categories are the ones whose fetches are search, AI search, a person's own AI assistant fetching a
// page for them, or a link preview: Googlebot, Bingbot, OAI-SearchBot and ExaSearchBot are "Search Engine Crawler";
// Applebot and Claude-SearchBot "AI Search"; ChatGPT-User "AI Assistant"; Facebook, X and Discord previews "Page
// Preview". SEO tools, AI training crawlers, monitors and the rest are treated like any anonymous request.
import type { IncomingMessage } from "node:http"

export const VERIFIED_BOT_HEADER = "gw-verified-bot"

const CRAWLER_CATEGORIES = new Set([
	"Search Engine Crawler",
	"AI Search",
	"AI Assistant",
	"Page Preview",
])

/** The crawler category in a GW-Verified-Bot value, or null when the value doesn't name a verified crawler. */
export function crawlerCategoryOf(value: string | string[] | undefined): string | null {
	if (typeof value !== "string") return null
	const [version, bot, category, ...rest] = value.split(";")
	if (version !== "v1" || bot !== "true" || rest.length) return null
	return CRAWLER_CATEGORIES.has(category) ? category : null
}

const verified = new WeakSet<object>()

/**
 * Notes that this request came from a verified crawler. Only the edge module calls it, and only for a request it
 * proved came through the zone (a Cloudflare address, the zone's key and a valid visitor address).
 */
export function markVerifiedCrawler(request: IncomingMessage): void {
	verified.add(request)
}

/** Whether the edge module found this request to come from a verified crawler. */
export function isVerifiedCrawler(request: object): boolean {
	return verified.has(request)
}

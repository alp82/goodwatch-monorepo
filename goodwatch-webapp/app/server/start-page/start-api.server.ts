// What the start page's own reads (routes/api.start.*.ts) share: they are GET only, read only, and answer JSON.
// (The one member read, api.start.member-list.ts, also asks for a signed-in member; it answers only their own lists.)
//
// - A browser on another site is refused. Browsers send no Origin header on a same-origin GET, so the POST helpers of
//   server/site-origin.server.ts can't tell here; Sec-Fetch-Site can, and pages can't change it. A request without it
//   (a script, an old browser) goes on: these reads are catalog data, and what a script costs is bounded below.
// - Each read has a limit per client address, counted in Valkey for every process together
//   (server/rate-limit.server.ts), keyed by a hash of the address the ingress states.
//
// Framework-free with the limiter passed in, so start-api.test.ts runs it as it is.
import { createHash } from "node:crypto"
import type { DealtList } from "~/ui/start/member/member-data"

type Window = { limit: number; seconds: number }
type Verdict = { allowed: true } | { allowed: false; retryAfterSeconds: number }
export interface StartLimiter {
	take(name: string, client: string, windows: Window[]): Promise<Verdict>
}

/**
 * Requests a client may send per read. One visit asks for a deal about every eight rolls, reads each coming roll
 * ahead, opens a tag's menu now and then and searches it per keystroke, and asks for a loved title's facts and
 * recommendations once (and for a poster the pointer rests on, ahead of the tap). The limits leave a busy visitor
 * several times that, and a shared address room for a few visitors.
 */
export const START_LIMITS = {
	rolls: [{ limit: 30, seconds: 60 }],
	roll: [{ limit: 120, seconds: 60 }],
	"tag-choices": [{ limit: 240, seconds: 60 }],
	"taste-facts": [{ limit: 120, seconds: 60 }],
	// The one read that can reach the recommender: also bounded by the hour.
	recommendations: [
		{ limit: 60, seconds: 60 },
		{ limit: 600, seconds: 3600 },
	],
	// A member's dice on Your shows, the Wishlist or For you: one deal per press, its cards read each time.
	"member-list": [
		{ limit: 60, seconds: 60 },
		{ limit: 600, seconds: 3600 },
	],
} satisfies Record<string, Window[]>

export type StartRead = keyof typeof START_LIMITS

export const NO_STORE = { "Cache-Control": "private, no-store" }
/**
 * For answers that are the same for everyone (a roll's titles, a tag's choices, a loved title's recommendations):
 * they follow the roll pool, which changes with the title snapshot and the day, so caches keep them for minutes.
 */
export const SHARED = {
	"Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=3600",
}
/** The same, for an answer that should be replaced soon (the stand-in for the recommender). */
export const SHARED_BRIEFLY = { "Cache-Control": "public, max-age=60, s-maxage=60" }

const refusal = (status: number, error: string, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify({ error }), {
		status,
		headers: { "Content-Type": "application/json; charset=utf-8", ...NO_STORE, ...headers },
	})

/** The answer that refuses the request, or null when it may go on. Never throws. */
export async function refuseStartRead(
	request: Request,
	read: StartRead,
	limiter: StartLimiter,
): Promise<Response | null> {
	if (request.method !== "GET" && request.method !== "HEAD")
		return refusal(405, "Method not allowed", { Allow: "GET, HEAD" })
	if (request.headers.get("Sec-Fetch-Site") === "cross-site")
		return refusal(403, "Not from this site")
	// The ingress overwrites X-Forwarded-For; the address itself is never stored.
	const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
	const client = createHash("sha256").update(address).digest("hex")
	const verdict = await limiter.take(`start-${read}`, client, START_LIMITS[read])
	if (!verdict.allowed)
		return refusal(429, "Too many requests", { "Retry-After": String(verdict.retryAfterSeconds) })
	return null
}

// ---------------------------------------------------------------------------------------------------------
// What a request asks, read strictly: anything out of bounds is refused or brought into them, never passed on.

const ROLL_ID = /^[a-z0-9.-]{3,200}$/
const SEED = /^[A-Za-z0-9_-]{1,40}$/
/** The most roll ids a deal leaves out, and the pages of a roll's list that can be asked for. */
const MAX_EXCLUDE = 200
const MAX_PAGE = 200
const MAX_QUERY_TEXT = 100

const whole = (value: string | null, fallback: number, least: number, most: number) => {
	const n = value !== null && /^\d{1,6}$/.test(value) ? Number(value) : fallback
	return Math.max(least, Math.min(most, n))
}

/** A kept tag: the roll's kind and one tag's id token, "movies.mood-funny". */
const KEPT_TAG = /^(movies|shows|all)\.[a-z]+-[a-z0-9-]{1,80}$/

/** `/api/start/rolls`: a seeded deal (a seed that isn't one is replaced by a new one), with a kept tag or without. */
export function dealQuery(
	params: URLSearchParams,
	options: { defaultCount: number; maxCount: number; newSeed?: () => string },
) {
	const seed = params.get("seed") ?? ""
	const newSeed = options.newSeed ?? (() => Math.random().toString(36).slice(2, 10))
	return {
		keep: KEPT_TAG.test(params.get("keep") ?? "") ? (params.get("keep") as string) : null,
		seed: SEED.test(seed) ? seed : newSeed(),
		count: whole(params.get("count"), options.defaultCount, 1, options.maxCount),
		exclude: (params.get("exclude") ?? "")
			.split(",", MAX_EXCLUDE + 1)
			.slice(0, MAX_EXCLUDE)
			.filter((id) => ROLL_ID.test(id)),
		personal: params.get("personal") === "1",
	}
}

/** `/api/start/roll`: null when `id` can't be a roll's id. */
export function rollQuery(params: URLSearchParams): { id: string; page: number } | null {
	const id = params.get("id") ?? ""
	return ROLL_ID.test(id) ? { id, page: whole(params.get("page"), 1, 1, MAX_PAGE) } : null
}

/** `/api/start/tag-choices`: null when `id` can't be a roll's id or `slot` is neither a tag's place nor "add". */
export function tagChoicesQuery(
	params: URLSearchParams,
): { id: string; slot: number | "add"; q: string } | null {
	const id = params.get("id") ?? ""
	const slot = params.get("slot") ?? ""
	if (!ROLL_ID.test(id) || !/^(add|[0-2])$/.test(slot)) return null
	return {
		id,
		slot: slot === "add" ? "add" : Number(slot),
		q: (params.get("q") ?? "").trim().slice(0, MAX_QUERY_TEXT),
	}
}

/** The lists a member's dice deals (member-data.ts DEALT_LISTS; repeated here so this module loads without it). */
const DEALT: readonly DealtList[] = ["shows", "wishlist", "forYou"]

/** The title keys a request may name: a movie's (1e12 + id) or a show's (2e12 + id). */
const TITLE_KEY = /^[12]\d{12}$/
/** The most titles a deal leaves out: the deal on screen, with room to spare. */
const MAX_SHOWN = 40

/**
 * `/api/start/member-list`: which dealt list (`shows`, `wishlist` or `forYou`), and the titles on screen to leave out
 * (their keys); null for any other list. Keys that can't be a title's are dropped.
 */
export function memberListQuery(
	params: URLSearchParams,
): { list: DealtList; shown: number[] } | null {
	const list = DEALT.find((dealt) => dealt === params.get("list"))
	if (!list) return null
	return {
		list,
		shown: [
			...new Set(
				(params.get("shown") ?? "")
					.split(",", MAX_SHOWN + 1)
					.slice(0, MAX_SHOWN)
					.filter((key) => TITLE_KEY.test(key))
					.map(Number),
			),
		],
	}
}

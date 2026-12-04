// A member's own start (docs/implementation/start-page-redesign.md, "Member start"): the titles of their lists, which
// the start page shows as tabs beside the roll. A member's page is never stored, so everything here is the member's
// own.
//
// The reads are the site's own, each with its cache:
// - The shows to continue: `getTonightParts` (home-doors.server.ts), as the TV's loader reads them.
// - The Wishlist's movies: every movie of Watch next's plan over the Wishlist (`planWatchNext`), the ones My movies
//   counts. Its sort facts are kept in process memory (`sortFactsOutsideSnapshot`); the plan itself is in memory.
// - For you: the first FOR_YOU_POOL_PER_KIND movies and shows of Discover's results with For you on
//   (`getDiscoverResults`, its pages read side by side so they share one filter run). Not read without a single
//   rating: without taste it would only be the popular titles.
// - Hot on socials: the page's ranking (`getHotOnSocials`, shared and kept 10 minutes), while the surface is on.
// - The cards: `getTitleCards`, one read per list for the titles it shows.
// Every read starts as soon as what it needs is there, side by side; none waits for another list. A read that fails
// leaves its list `null` (its tab says it couldn't load) and never fails the page.
//
// The Wishlist and For you show a random deal of MEMBER_DEAL_SIZE titles from their whole pool (`dealOrder`), dealt
// per request (the page is never stored, and the deal travels in the loader's data, so the browser hydrates the
// same). The pools are kept in process memory per member for POOL_KEEP_MS, so the dice's next deal
// (`dealMemberList`, api.start.member-list.ts) only reads the cards it shows.
//
// The page waits for the member's own lists (Continue, the Wishlist). For you and Hot on socials are the slow reads
// (Discover's ranking, the shared ranking and its cards), so they come later in the same response (`later`, streamed
// with Remix's `defer`) and the page doesn't wait for them: it opens on the roll, and their tabs show empty places
// until they arrive.
//
// Nothing here writes: no list exposure, no history.
import type { TonightParts } from "~/server/home-doors.server"
import { talkedAboutNowEnabled } from "~/server/talked-about-now/flags.server"
import type { Taste } from "~/server/taste/index.server"
import type { TitleCard } from "~/server/title-cards.server"
import type { ViewerContext } from "~/server/viewer.server"
import {
	type DealtList,
	FOR_YOU_POOL_PER_KIND,
	type HotPick,
	MEMBER_DEAL_SIZE,
	MEMBER_LIST_SIZE,
	type MemberList,
	type MemberStartData,
	type MemberStartLater,
	continueRows,
	dealOrder,
	episodeLine,
	hotTitles,
	interleave,
} from "~/ui/start/member/member-data"
import { type TitleKey, titleKey } from "~/utils/title-key"

export type { MemberStartData, MemberStartLater }

/** What the member start reads. The defaults are the site's reads; tests pass their own. */
export interface MemberStartReads {
	viewer(request: Request, userId: string): Promise<ViewerContext>
	taste(userId: string): Promise<Taste>
	tonightParts(ctx: ViewerContext, taste: Taste, now: number): Promise<TonightParts>
	/** Every movie of the Wishlist that My movies counts. */
	wishlist(ctx: ViewerContext, taste: Taste): Promise<TitleKey[]>
	/** For you's first titles of one kind (at most FOR_YOU_POOL_PER_KIND). */
	forYou(ctx: ViewerContext, kind: "movie" | "show"): Promise<TitleKey[]>
	/** Whether the member sees Hot on socials. */
	hotEnabled(userId: string): boolean
	/** Hot on socials' ranking, its first titles with why each is talked about; null when there is none. */
	hot(): Promise<HotPick[] | null>
	cards(keys: TitleKey[], ctx: ViewerContext, taste: Taste): Promise<TitleCard[]>
}

export const memberStartReads: MemberStartReads = {
	async viewer(request, userId) {
		const { getViewerContext } = await import("~/server/viewer.server")
		return getViewerContext(request, undefined, userId)
	},
	async taste(userId) {
		const { loadMemberTaste } = await import("~/server/taste/member.server")
		return loadMemberTaste(userId)
	},
	async tonightParts(ctx, taste, now) {
		const { getTonightParts } = await import("~/server/home-doors.server")
		return getTonightParts(ctx, taste, now)
	},
	async wishlist(ctx, taste) {
		const { planWatchNext, sortFactsOutsideSnapshot } = await import("~/server/watch-next.server")
		const outside = await sortFactsOutsideSnapshot(ctx.wishlist.keys())
		// My movies' first view: its plan holds every movie it counts ("See all N").
		const plan = planWatchNext(
			ctx,
			taste,
			{ onMyServices: true, moods: [], kind: "movie" },
			outside,
		)
		return [...plan.entries.keys()]
	},
	async forYou(ctx, kind) {
		const [
			{ filterStateFromParams, sortFromParams },
			{ DISCOVER_PAGE_SIZE, readyToWatchDefaults, getDiscoverResults },
		] = await Promise.all([
			import("~/domain/filter-state"),
			import("~/server/discover-results.server"),
		])
		const params = new URLSearchParams({ type: kind })
		const state = filterStateFromParams(params, readyToWatchDefaults(ctx))
		const sort = sortFromParams(params, false)
		// Side by side, so the pages share one filter run (Discover's filter cache joins requests in flight).
		const pages = Array.from(
			{ length: Math.ceil(FOR_YOU_POOL_PER_KIND / DISCOVER_PAGE_SIZE) },
			(_, i) =>
				getDiscoverResults(ctx, {
					state,
					sort,
					forYou: true,
					page: i + 1,
					// The start page shows a few of these titles; it is not a Discover page view.
					exposure: false,
				}),
		)
		return (await Promise.all(pages))
			.flatMap((results) => results.keys)
			.slice(0, FOR_YOU_POOL_PER_KIND)
	},
	hotEnabled(userId) {
		return talkedAboutNowEnabled("row", userId)
	},
	async hot() {
		const [{ getHotOnSocials }, { why }] = await Promise.all([
			import("~/server/talked-about-now/start-row.server"),
			import("~/ui/talked-about-now/parts"),
		])
		const row = await getHotOnSocials()
		return row ? hotTitles(row, why) : null
	},
	async cards(keys, ctx, taste) {
		const { getTitleCards } = await import("~/server/title-cards.server")
		return getTitleCards(keys, ctx, taste)
	},
}

/** Logs a failed read and answers null, so one list's failure leaves the rest of the page. */
const orNull =
	(what: string) =>
	(error: unknown): null => {
		console.error(`Member start: reading ${what} failed`, error)
		return null
	}

// ---------------------------------------------------------------------------------------------------------------------
// The dealt lists' pools, kept per member for the dice's next deals.

/** How long a member's pool serves the dice before it is read again. */
export const POOL_KEEP_MS = 10 * 60 * 1000
/** The most pools kept (a member has two); the oldest go first. */
const POOLS_KEPT = 2000

type Pool = { keys: TitleKey[]; at: number }
const pools = new Map<string, Pool>()
const poolId = (userId: string, list: DealtList) => `${userId}:${list}`

function keepPool(userId: string, list: DealtList, keys: TitleKey[], now: number) {
	const id = poolId(userId, list)
	pools.delete(id)
	pools.set(id, { keys, at: now })
	for (const oldest of pools.keys()) {
		if (pools.size <= POOLS_KEPT) break
		pools.delete(oldest)
	}
}

function keptPool(userId: string, list: DealtList, now: number): TitleKey[] | null {
	const kept = pools.get(poolId(userId, list))
	return kept && now - kept.at < POOL_KEEP_MS ? kept.keys : null
}

/** The pool of one dealt list, read fresh. For you's movies and shows take turns; empty without a rating. */
async function readPool(
	list: DealtList,
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
): Promise<TitleKey[]> {
	if (list === "wishlist") return reads.wishlist(ctx, taste)
	if (!taste.ratings) return []
	const [movies, shows] = await Promise.all([reads.forYou(ctx, "movie"), reads.forYou(ctx, "show")])
	return interleave(movies, shows)
}

/** A title the catalog lacks is left out of the cards; a deal reads a few more so the grid stays full. */
const SPARE_CARDS = 4

/** A random deal of MEMBER_DEAL_SIZE cards from `pool`, the titles of `shown` last (dealOrder). */
async function deal(
	pool: TitleKey[],
	shown: readonly TitleKey[],
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
	random: () => number,
): Promise<MemberList<TitleCard>> {
	const keys = dealOrder(pool, new Set(shown), random).slice(0, MEMBER_DEAL_SIZE + SPARE_CARDS)
	const cards = keys.length ? await reads.cards(keys, ctx, taste) : []
	const byKey = new Map(cards.map((card) => [card.key, card]))
	return {
		titles: keys.flatMap((key) => byKey.get(key) ?? []).slice(0, MEMBER_DEAL_SIZE),
		total: pool.length,
	}
}

/**
 * The dice's next deal of a dealt list: MEMBER_DEAL_SIZE titles of its whole pool, never only the ones on screen
 * (`shown`) while the pool has others. From the kept pool while it is fresh, else read again (and kept).
 */
export async function dealMemberList(
	request: Request,
	userId: string,
	list: DealtList,
	shown: readonly TitleKey[],
	reads: MemberStartReads = memberStartReads,
	random: () => number = Math.random,
	now = Date.now(),
): Promise<MemberList<TitleCard>> {
	const [ctx, taste] = await Promise.all([reads.viewer(request, userId), reads.taste(userId)])
	let pool = keptPool(userId, list, now)
	if (!pool) {
		pool = await readPool(list, ctx, taste, reads)
		keepPool(userId, list, pool, now)
	}
	return deal(pool, shown, ctx, taste, reads, random)
}

// ---------------------------------------------------------------------------------------------------------------------

/** What the page waits for, and the lists that come later in the same response. */
export type MemberStart = { data: MemberStartData; later: MemberStartLater }

export async function loadMemberStart(
	request: Request,
	userId: string,
	reads: MemberStartReads = memberStartReads,
	now = Date.now(),
	random: () => number = Math.random,
): Promise<MemberStart> {
	const started = performance.now()
	const viewer = reads.viewer(request, userId)
	const taste = reads.taste(userId)
	const hotOn = reads.hotEnabled(userId)
	// The ranking is the same for everyone: start it at once.
	const hotRow = hotOn ? reads.hot().catch(orNull("Hot on socials")) : null
	const both = Promise.all([viewer, taste])

	const shows = both.then(async ([ctx, t]) => {
		const parts = await reads.tonightParts(ctx, t, now)
		const rows = continueRows(parts.shows)
		const listed = rows.slice(0, MEMBER_LIST_SIZE)
		const keys = listed.map((row) => titleKey("show", row.id))
		const cards = keys.length ? await reads.cards(keys, ctx, t) : []
		const byKey = new Map(cards.map((card) => [card.key, card]))
		const list = listed.flatMap((row) => {
			const card = byKey.get(titleKey("show", row.id))
			return card ? [{ card, episode: row.next ? episodeLine(row.next) : null }] : []
		})
		return { list, total: rows.length }
	})

	// The dealt lists read their pools fresh (a page load sees the Wishlist as it is now) and keep them for the dice.
	const dealt = (list: DealtList) =>
		both.then(async ([ctx, t]) => {
			const pool = await readPool(list, ctx, t, reads)
			keepPool(userId, list, pool, now)
			return deal(pool, [], ctx, t, reads, random)
		})
	const wishlist = dealt("wishlist")
	const forYou = dealt("forYou").catch(orNull("For you"))

	const hot = hotRow
		? Promise.all([hotRow, both])
				.then(async ([row, [ctx, t]]) => {
					if (!row) return null
					const cards = row.length
						? await reads.cards(
								row.map((title) => titleKey(title.mediaType, title.tmdbId)),
								ctx,
								t,
							)
						: []
					const byKey = new Map(cards.map((card) => [card.key, card]))
					const titles = row.flatMap((title) => {
						const card = byKey.get(titleKey(title.mediaType, title.tmdbId))
						return card ? [{ card, rank: title.rank, why: title.why }] : []
					})
					return { titles, total: titles.length }
				})
				.catch(orNull("Hot on socials"))
		: null

	const [t, own, movies] = await Promise.all([
		taste,
		shows.catch(orNull("shows")),
		wishlist.catch(orNull("the Wishlist")),
	])
	const data: MemberStartData = {
		ratings: t.ratings,
		continue: own ? { titles: own.list, total: own.total } : null,
		wishlist: movies,
		hotOn,
		// Without Hot on socials there is nothing to wait for.
		...(hot ? {} : { hot: null }),
	}
	// Without a rating For you isn't read: it is known to be empty, nothing to wait for.
	if (!t.ratings) data.forYou = await forYou
	console.info(`Member start computed in ${Math.round(performance.now() - started)} ms`)
	return {
		data,
		later: {
			...(data.forYou === undefined ? { forYou } : {}),
			...(data.hot === undefined && hot ? { hot } : {}),
		},
	}
}

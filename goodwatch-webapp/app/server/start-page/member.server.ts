import { visibleTitles } from "../../domain/show-not-interested.ts"
// A member's own start (docs/implementation/start-page-redesign.md, "Member start" and "Member lists"): the titles of
// their lists, which the start page shows as tabs beside the roll. A member's page is never stored, so everything here
// is the member's own.
//
// The reads are the site's own, each with its cache:
// - Your shows: `getTonightParts` (home-doors.server.ts), as the TV's loader reads them, with the Next episode of up
//   to MEMBER_DEAL_SIZE shows (My shows reads 30): Continue, Pick up, and the Wishlist's shows to start.
// - The Wishlist's movies: every movie of Watch next's plan over the Wishlist (`planWatchNext`), the ones My movies
//   counts. Its sort facts are kept in process memory (`sortFactsOutsideSnapshot`); the plan itself is in memory.
// - For you: the first FOR_YOU_POOL_PER_KIND movies and shows of Discover's results with For you on
//   (`getDiscoverResults`, its pages read side by side so they share one filter run). Not read without a single
//   rating: without taste it would only be the popular titles.
// - Popular now: Hot on socials' ranking (`getHotOnSocials`, shared and kept 10 minutes), while the surface is on,
//   filled with the week's trending titles (`getWeekTrending`, shared and kept an hour) on the member's services
//   (the availability index, in memory).
// - The cards: `getTitleCards`, one read per list for the titles it shows.
// Every read starts as soon as what it needs is there, side by side; none waits for another list. A read that fails
// leaves its list `null` (its tab says it couldn't load) and never fails the page.
//
// The Wishlist and For you show a random deal of MEMBER_DEAL_SIZE titles from their whole pool (`dealOrder`), dealt
// per request (the page is never stored, and the deal travels in the loader's data, so the browser hydrates the
// same). Your shows is dealt the same way from all its parts, weighted toward the shows to watch now
// (`showDealOrder`). The pools are kept in process memory per member for POOL_KEEP_MS, so
// the dice's next deal (`dealMemberList`, `dealYourShows`, api.start.member-list.ts) only reads the cards it shows.
//
// The page waits for the member's own lists (Your shows, the Wishlist). For you and Popular now are the slow reads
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
	type MemberList,
	type MemberStartData,
	type MemberStartLater,
	type PopularTitle,
	type ShowPick,
	type YourShows,
	dealOrder,
	hotTitles,
	interleave,
	popularTitles,
	showDealOrder,
	showPicks,
	showPool,
	trendingFill,
	yourShows,
} from "~/ui/start/member/member-data"
import { type TitleKey, parseTitleKey, titleKey } from "~/utils/title-key"

export type { MemberStartData, MemberStartLater }

/** What the member start reads. The defaults are the site's reads; tests pass their own. */
export interface MemberStartReads {
	viewer(request: Request, userId: string): Promise<ViewerContext>
	taste(userId: string): Promise<Taste>
	/** My shows' groups, with the Next episode of up to MEMBER_DEAL_SIZE shows. */
	tonightParts(ctx: ViewerContext, taste: Taste, now: number): Promise<TonightParts>
	/** Every movie of the Wishlist that My movies counts. */
	wishlist(ctx: ViewerContext, taste: Taste): Promise<TitleKey[]>
	/** For you's first titles of one kind (at most FOR_YOU_POOL_PER_KIND). */
	forYou(ctx: ViewerContext, kind: "movie" | "show"): Promise<TitleKey[]>
	/** Whether the member sees Hot on socials. */
	hotEnabled(userId: string): boolean
	/** Hot on socials' ranking, its first titles with why each is talked about; null when there is none. */
	hot(): Promise<HotPick[] | null>
	/** The week's trending titles on the member's services (all of them without saved services), best first. */
	trending(ctx: ViewerContext): Promise<TitleKey[]>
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
		return getTonightParts(ctx, taste, now, { episodeLists: MEMBER_DEAL_SIZE })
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
	async trending(ctx) {
		const [{ getWeekTrending }, { isOnServices }] = await Promise.all([
			import("./week-trending.server"),
			import("~/server/availability-index.server"),
		])
		const keys = await getWeekTrending()
		// While the country's availability loads (null), a title counts as on the services: its line says no service.
		return ctx.services.length
			? keys.filter((key) => isOnServices(ctx.country, ctx.services, key) !== false)
			: keys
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
/** The most pools kept (a member has three); the oldest go first. */
const POOLS_KEPT = 3000

/** A list's pool: the titles the dice deals from (`picks` for Your shows, with their parts and lines). */
type Pool = { keys: TitleKey[]; picks: ShowPick[] }
const pools = new Map<string, Pool & { at: number }>()
const poolId = (userId: string, list: DealtList) => `${userId}:${list}`

function keepPool(userId: string, list: DealtList, pool: Pool, now: number) {
	const id = poolId(userId, list)
	pools.delete(id)
	pools.set(id, { ...pool, at: now })
	for (const oldest of pools.keys()) {
		if (pools.size <= POOLS_KEPT) break
		pools.delete(oldest)
	}
}

function keptPool(userId: string, list: DealtList, now: number): Pool | null {
	const kept = pools.get(poolId(userId, list))
	return kept && now - kept.at < POOL_KEEP_MS ? kept : null
}

/**
 * The pool of one list, read fresh. For you's movies and shows take turns; empty without a rating. Your shows: its
 * four parts (`showPool`): in progress, something new, the rest of Pick up, the Wishlist's shows not started.
 */
async function readPool(
	list: DealtList,
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
	now: number,
): Promise<Pool> {
	if (list === "shows") {
		const { shows } = await reads.tonightParts(ctx, taste, now)
		return {
			keys: [],
			picks: showPool(
				showPicks(shows),
				shows.start.map((show) => show.id),
			),
		}
	}
	if (list === "wishlist") return { keys: await reads.wishlist(ctx, taste), picks: [] }
	if (!taste.ratings) return { keys: [], picks: [] }
	const [movies, shows] = await Promise.all([reads.forYou(ctx, "movie"), reads.forYou(ctx, "show")])
	return { keys: interleave(movies, shows), picks: [] }
}

/** The member's pool of a list: the kept one while it is fresh, else read again (and kept). */
async function poolOf(
	userId: string,
	list: DealtList,
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
	now: number,
): Promise<Pool> {
	const kept = keptPool(userId, list, now)
	if (kept) return kept
	const pool = await readPool(list, ctx, taste, reads, now)
	keepPool(userId, list, pool, now)
	return pool
}

/** A title the catalog lacks is left out of the cards; a deal reads a few more so the grid stays full. */
const SPARE_CARDS = 4

/** The cards of some titles, by key; no read for none. */
async function cardsOf(
	keys: TitleKey[],
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
): Promise<Map<TitleKey, TitleCard>> {
	const cards = keys.length ? await reads.cards(keys, ctx, taste) : []
	return new Map(cards.map((card) => [card.key, card]))
}

/** A random deal of MEMBER_DEAL_SIZE cards from `pool`, the titles of `shown` last (dealOrder). */
async function deal(
	pool: Pool,
	shown: readonly TitleKey[],
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
	random: () => number,
): Promise<MemberList<TitleCard>> {
	const visible = visibleTitles(pool.keys, ctx.notInterested, (key) => key)
	const keys = dealOrder(visible, new Set(shown), random).slice(0, MEMBER_DEAL_SIZE + SPARE_CARDS)
	const byKey = await cardsOf(keys, ctx, taste, reads)
	return {
		titles: keys.flatMap((key) => byKey.get(key) ?? []).slice(0, MEMBER_DEAL_SIZE),
		total: visible.length,
	}
}

/**
 * A deal of Your shows from its pool (`showDealOrder`): MEMBER_DEAL_SIZE drawn from every part, weighted toward the shows to watch now, the shows of `shown` last. One card read.
 */
async function showsOf(
	pool: Pool,
	shown: readonly TitleKey[],
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
	random: () => number,
): Promise<YourShows> {
	const ids = new Set(
		shown.map(parseTitleKey).flatMap((key) => (key.mediaType === "show" ? [key.tmdbId] : [])),
	)
	const visible = visibleTitles(pool.picks, ctx.notInterested, (pick) => titleKey("show", pick.id))
	const order = showDealOrder(visible, ids, random).slice(0, MEMBER_DEAL_SIZE + SPARE_CARDS)
	const byKey = await cardsOf(
		order.map((pick) => titleKey("show", pick.id)),
		ctx,
		taste,
		reads,
	)
	return { titles: yourShows(order, byKey, random), total: visible.length }
}

/**
 * The dice's next deal of the Wishlist or For you: MEMBER_DEAL_SIZE titles of its whole pool, never only the ones on
 * screen (`shown`) while the pool has others. From the kept pool while it is fresh, else read again (and kept).
 */
export async function dealMemberList(
	request: Request,
	userId: string,
	list: Exclude<DealtList, "shows">,
	shown: readonly TitleKey[],
	reads: MemberStartReads = memberStartReads,
	random: () => number = Math.random,
	now = Date.now(),
): Promise<MemberList<TitleCard>> {
	const [ctx, taste] = await Promise.all([reads.viewer(request, userId), reads.taste(userId)])
	return deal(await poolOf(userId, list, ctx, taste, reads, now), shown, ctx, taste, reads, random)
}

/**
 * The dice's next Your shows: a new weighted deal of its whole pool, the shows on screen (`shown`)
 * last.
 */
export async function dealYourShows(
	request: Request,
	userId: string,
	shown: readonly TitleKey[],
	reads: MemberStartReads = memberStartReads,
	random: () => number = Math.random,
	now = Date.now(),
): Promise<YourShows> {
	const [ctx, taste] = await Promise.all([reads.viewer(request, userId), reads.taste(userId)])
	const pool = await poolOf(userId, "shows", ctx, taste, reads, now)
	return showsOf(pool, shown, ctx, taste, reads, random)
}

/**
 * Popular now: the ranking's titles first, then the week's trending titles on the member's services that they
 * haven't seen (scored or tracked) or hidden (Not interested, Dropped), as Not seen yet leaves them out elsewhere.
 */
async function popularOf(
	ranking: HotPick[],
	trending: TitleKey[],
	ctx: ViewerContext,
	taste: Taste,
	reads: MemberStartReads,
): Promise<MemberList<PopularTitle>> {
	const listed = visibleTitles(ranking, ctx.notInterested, (t) =>
		titleKey(t.mediaType, t.tmdbId),
	).slice(0, MEMBER_DEAL_SIZE)
	const fill = trendingFill(
		listed,
		trending,
		(key) => !ctx.seen.has(key) && !ctx.hidden.has(key),
	).slice(0, Math.max(0, MEMBER_DEAL_SIZE - listed.length) + SPARE_CARDS)
	const byKey = await cardsOf(
		[...listed.map((title) => titleKey(title.mediaType, title.tmdbId)), ...fill],
		ctx,
		taste,
		reads,
	)
	const titles = popularTitles(listed, fill, byKey, new Set(ctx.services))
	return { titles, total: titles.length }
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

	// Every list reads its pool fresh (a page load sees the lists as they are now) and keeps it for the dice.
	const fresh = (list: DealtList, ctx: ViewerContext, t: Taste) =>
		readPool(list, ctx, t, reads, now).then((pool) => {
			keepPool(userId, list, pool, now)
			return pool
		})
	const shows = both.then(async ([ctx, t]) =>
		showsOf(await fresh("shows", ctx, t), [], ctx, t, reads, random),
	)
	const dealt = (list: Exclude<DealtList, "shows">) =>
		both.then(async ([ctx, t]) => deal(await fresh(list, ctx, t), [], ctx, t, reads, random))
	const wishlist = dealt("wishlist")
	const forYou = dealt("forYou").catch(orNull("For you"))

	// Popular now: the ranking, filled with the week's trending titles. Either part alone still makes the list.
	const trending = hotOn
		? both.then(([ctx]) => reads.trending(ctx)).catch(orNull("the week's trending"))
		: null
	const popular =
		hotRow && trending
			? Promise.all([hotRow, trending, both])
					.then(([ranking, week, [ctx, t]]) =>
						ranking || week ? popularOf(ranking ?? [], week ?? [], ctx, t, reads) : null,
					)
					.catch(orNull("Popular now"))
			: null

	const [t, own, movies] = await Promise.all([
		taste,
		shows.catch(orNull("Your shows")),
		wishlist.catch(orNull("the Want to See list")),
	])
	const data: MemberStartData = {
		ratings: t.ratings,
		shows: own,
		wishlist: movies,
		hotOn,
		// Without Hot on socials there is no Popular now, nothing to wait for.
		...(popular ? {} : { popular: null }),
	}
	// Without a rating For you isn't read: it is known to be empty, nothing to wait for.
	if (!t.ratings) data.forYou = await forYou
	console.info(`Member start computed in ${Math.round(performance.now() - started)} ms`)
	return {
		data,
		later: {
			...(data.forYou === undefined ? { forYou } : {}),
			...(data.popular === undefined && popular ? { popular } : {}),
		},
	}
}

import {
	GUEST,
	type PathViewer,
	TASTE_FALLBACK_PATH,
	WATCH_PATHS,
	tasteHome,
} from "../../../domain/member-paths.ts"
// A member's own lists as the start page's tabs: Your shows, Wishlist, For you, Popular now. Pure, so the order and
// the empty and sparse states are tested without React (tabs.test.ts); MemberStart.tsx draws them.
//
// - The tabs follow what the member has: lists with titles first, in their usual order, then the lists with none,
//   in the same order.
// - For you and Popular now can still be on their way (server/start-page/member.server.ts): such a list counts as one with
//   titles, since it is only read when it is expected to have some, so the order is known before it arrives and
//   doesn't change when it does.
// - A list with few or no titles, or one that couldn't be read, says why in one slim note and where to go next.
import type { TitleCard } from "~/server/title-cards.server"
import { reshuffled } from "../roll/roll-model"
import {
	DEALT_LISTS,
	type DealtList,
	MEMBER_DEAL_SIZE,
	type MemberList,
	type MemberStartData,
	PERSONAL_AT,
	type PopularTitle,
	type YourShow,
} from "./member-data"

export type TabKey = "shows" | "wishlist" | "forYou" | "popular"

export type Cta = { label: string; href: string }

/** The pages the lists and their notes lead to. */
export const MEMBER_HREF = {
	shows: WATCH_PATHS.nextEpisodes,
	movies: WATCH_PATHS.tonight,
	forYou: WATCH_PATHS.forYou,
	hot: "/hot",
	taste: TASTE_FALLBACK_PATH,
	imports: "/settings/imports",
	findShow: "/shows",
	discover: "/discover",
}

const BRING: Cta = { label: "Bring your ratings", href: MEMBER_HREF.imports }
const RATE: Cta = { label: "Rate a few titles", href: MEMBER_HREF.taste }

/**
 * A poster in a list's grid, with the line under it: a fact in one line (the next episode, a show's news), or why the
 * title is here in two quieter lines (`why`; with `rank`, its place in Hot on socials' ranking).
 */
export type TabTitle = {
	card: TitleCard
	line?: { text: string; rank?: number; why?: boolean }
	/** Stays in its place when the dice shuffles the list (Your shows' show watched most recently, first). */
	fixed?: boolean
}

/** What a list says above its grid when it is short, empty or unread. */
export type Strip = {
	title: string
	body?: string
	/** The member's ratings so far, toward PERSONAL_AT. */
	progress?: number
	ctas: Cta[]
}

export type MemberTab = {
	key: TabKey
	label: string
	titles: TabTitle[]
	/** How many titles the list has in all. */
	total: number
	href: string
	/** The page's name for the headline's link and the end tile. */
	pageName: string
	/** Whether the end tile can promise a count (For you and Hot keep going). */
	counted: boolean
	/** What the list says above its grid; null when the titles say it all. */
	strip: Strip | null
	/** The list is still on its way. */
	pending: boolean
	/** How many titles the dice can deal the list's titles that aren't `fixed` from; 0: it reorders what is shown. */
	dealFrom: number
}

const UNREAD: Strip = {
	title: "Couldn't load this right now",
	body: "Reload the page to try again.",
	ctas: [],
}

/** A show of Your shows as a poster: its line, and (the show watched most recently) its place kept. */
export function showTitle(show: YourShow): TabTitle {
	const wishlist = show.part === "wishlist"
	return {
		card: show.card,
		...(show.line ? { line: wishlist ? { text: show.line, why: true } : { text: show.line } } : {}),
		...(show.latest ? { fixed: true } : {}),
	}
}

/** A title of Popular now as a poster: its place and why, or where it trends. */
export function popularTitle(title: PopularTitle): TabTitle {
	return {
		card: title.card,
		line:
			title.rank === null
				? { text: title.line, why: true }
				: { text: title.line, rank: title.rank },
	}
}

/** The four lists, in their usual order. Popular now only when the member sees Hot on socials. */
export function tabsOf(data: MemberStartData, viewer: PathViewer = GUEST): MemberTab[] {
	const rate = { ...RATE, href: tasteHome(viewer) }
	const forming = data.ratings < PERSONAL_AT
	const shows = data.shows
	const movies = data.wishlist
	const forYou = data.forYou
	const popular = data.popular
	const tabs: MemberTab[] = [
		{
			key: "shows",
			label: "Your shows",
			titles: (shows?.titles ?? []).map(showTitle),
			total: shows?.total ?? 0,
			href: MEMBER_HREF.shows,
			pageName: "My shows",
			counted: true,
			strip: !shows
				? UNREAD
				: shows.titles.length
					? null
					: {
							title: "No shows yet",
							body: "Track a show or add one to your Wishlist, and it waits here.",
							ctas: [{ label: "Find a show", href: MEMBER_HREF.findShow }, BRING],
						},
			pending: false,
			// The show watched most recently stays first; the dice deals the others from the rest of the pool.
			dealFrom: shows ? shows.total - shows.titles.filter((show) => show.latest).length : 0,
		},
		{
			key: "wishlist",
			label: "Wishlist",
			titles: (movies?.titles ?? []).map((card) => ({ card })),
			total: movies?.total ?? 0,
			href: MEMBER_HREF.movies,
			pageName: "My movies",
			counted: true,
			strip: !movies
				? UNREAD
				: movies.titles.length
					? null
					: {
							title: "Your Wishlist is empty",
							body: "Tap Want to See on any movie and it lands here.",
							ctas: [
								{ label: "Browse Discover", href: MEMBER_HREF.discover },
								{ label: "See For you", href: MEMBER_HREF.forYou },
							],
						},
			pending: false,
			dealFrom: movies?.total ?? 0,
		},
		{
			key: "forYou",
			label: "For you",
			titles: (forYou?.titles ?? []).map((card) => ({ card })),
			total: forYou?.total ?? 0,
			href: MEMBER_HREF.forYou,
			pageName: "For you",
			counted: false,
			// While For you is forming, its note says so, with or without first guesses.
			strip:
				forYou === null
					? UNREAD
					: forming
						? {
								title: `Picks get personal at ${PERSONAL_AT} ratings`,
								progress: data.ratings,
								ctas: [rate, BRING],
							}
						: !forYou || forYou.titles.length
							? null
							: {
									title: "Nothing to pick yet",
									body: "Rate a few more titles and your picks show here.",
									ctas: [rate],
								},
			pending: forYou === undefined,
			dealFrom: forYou?.total ?? 0,
		},
	]
	if (data.hotOn)
		tabs.push({
			key: "popular",
			label: "Popular now",
			titles: (popular?.titles ?? []).map(popularTitle),
			total: popular?.total ?? 0,
			href: MEMBER_HREF.hot,
			pageName: "Hot on socials",
			counted: false,
			strip:
				popular === null
					? UNREAD
					: !popular || popular.titles.length
						? null
						: {
								title: "Nothing measured yet today",
								body: "The ranking updates once a day.",
								ctas: [{ label: "Open Hot on socials", href: MEMBER_HREF.hot }],
							},
			pending: popular === undefined,
			// The dice reorders what is shown.
			dealFrom: 0,
		})
	return tabs
}

/** A list with titles, or one that is on its way (it is only read when it is expected to have some). */
const filled = (tab: MemberTab) => tab.pending || tab.titles.length > 0

/** The lists with titles first, each group in the usual order. */
export function orderTabs(tabs: readonly MemberTab[]): MemberTab[] {
	return [...tabs.filter(filled), ...tabs.filter((tab) => !filled(tab))]
}

/** The end tile's two lines: a count only when the tile stands for more titles than the page has of the list. */
export function tileText(tab: MemberTab, shown: number): { top: string; sub: string } {
	// Popular now's page is the ranking's: its trending part has no page.
	if (tab.key === "popular") return { top: "The ranking", sub: `on ${tab.pageName}` }
	if (!tab.counted) return { top: "More", sub: `in ${tab.pageName}` }
	if (tab.total >= MEMBER_DEAL_SIZE - 1 || tab.total > shown)
		return { top: `See all ${tab.total}`, sub: `in ${tab.pageName}` }
	return { top: "Open", sub: tab.pageName }
}

/**
 * A list in the order a shuffle left it (the cards' keys): the titles the order names first, in its order, then any it
 * doesn't name (a list that grew since), in their own order.
 */
export function inOrder(list: MemberTab, order: readonly number[] | undefined): MemberTab {
	if (!order) return list
	const place = new Map(order.map((key, at) => [key, at]))
	const at = (key: number) => place.get(key) ?? order.length
	return { ...list, titles: [...list.titles].sort((a, b) => at(a.card.key) - at(b.card.key)) }
}

/** The titles the dice moves: all but the `fixed` ones. */
export const movable = (list: MemberTab) => list.titles.filter((title) => !title.fixed)

/**
 * The list the dice deals anew from its whole pool (api.start.member-list.ts) rather than reordering what the page
 * has: Your shows, the Wishlist and For you, while their pool has more titles than the page shows of it.
 */
export function dealtKey(list: MemberTab): DealtList | null {
	const key = DEALT_LISTS.find((dealt) => dealt === list.key)
	const shown = movable(list).length
	return key && !list.pending && shown > 0 && list.dealFrom > shown ? key : null
}

/** A list with the dice's deal in place of its titles. A deal with no titles leaves the list as it was. */
export function withDeal(list: MemberTab, deal: MemberList<TabTitle> | undefined): MemberTab {
	if (!deal?.titles.length) return list
	return { ...list, titles: deal.titles, total: deal.total }
}

/** A deal as the list's posters: Your shows' shows with their lines, a Wishlist's or For you's cards as they are. */
export function dealTitles(
	list: DealtList,
	deal: MemberList<TitleCard> | MemberList<YourShow>,
): MemberList<TabTitle> {
	return {
		total: deal.total,
		titles:
			list === "shows"
				? (deal as MemberList<YourShow>).titles.map(showTitle)
				: (deal as MemberList<TitleCard>).titles.map((card) => ({ card })),
	}
}

/**
 * The dice's reorder of what a list shows (by the cards' keys): the titles it moves in a new order, the `fixed` ones
 * in their places. Null when fewer than two titles move.
 */
export function shuffleOrder(list: MemberTab): number[] | null {
	const moved = reshuffled(movable(list))
	if (moved.length < 2) return null
	let next = 0
	return list.titles.map((title) => (title.fixed ? title.card.key : moved[next++].card.key))
}

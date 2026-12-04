import {
	GUEST,
	type PathViewer,
	TASTE_FALLBACK_PATH,
	WATCH_PATHS,
	tasteHome,
} from "../../../domain/member-paths.ts"
// A member's own lists as the start page's tabs: Continue watching, Wishlist, For you, Hot. Pure, so the order and
// the empty and sparse states are tested without React (tabs.test.ts); MemberStart.tsx draws them.
//
// - The tabs follow what the member has: lists with titles first, in their usual order, then the lists with none,
//   in the same order.
// - For you and Hot can still be on their way (server/start-page/member.server.ts): such a list counts as one with
//   titles, since it is only read when it is expected to have some, so the order is known before it arrives and
//   doesn't change when it does.
// - A list with few or no titles, or one that couldn't be read, says why in one slim note and where to go next.
import type { TitleCard } from "~/server/title-cards.server"
import {
	DEALT_LISTS,
	type DealtList,
	MEMBER_LIST_SIZE,
	type MemberList,
	type MemberStartData,
	PERSONAL_AT,
} from "./member-data"

export type TabKey = "continue" | "wishlist" | "forYou" | "hot"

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

/** A poster in a list's grid, with the line under it: the next episode, or a hot title's place and why. */
export type TabTitle = {
	card: TitleCard
	line?: { text: string; rank?: number }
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
}

const UNREAD: Strip = {
	title: "Couldn't load this right now",
	body: "Reload the page to try again.",
	ctas: [],
}

/** The four lists, in their usual order. Hot only when the member sees it. */
export function tabsOf(data: MemberStartData, viewer: PathViewer = GUEST): MemberTab[] {
	const rate = { ...RATE, href: tasteHome(viewer) }
	const forming = data.ratings < PERSONAL_AT
	const shows = data.continue
	const movies = data.wishlist
	const forYou = data.forYou
	const hot = data.hot
	const tabs: MemberTab[] = [
		{
			key: "continue",
			label: "Continue watching",
			titles: (shows?.titles ?? []).map((show) => ({
				card: show.card,
				...(show.episode ? { line: { text: show.episode } } : {}),
			})),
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
							body: "Track a show and its next episode waits here.",
							ctas: [{ label: "Find a show", href: MEMBER_HREF.findShow }, BRING],
						},
			pending: false,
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
		},
	]
	if (data.hotOn)
		tabs.push({
			key: "hot",
			label: "Hot",
			titles: (hot?.titles ?? []).map((title) => ({
				card: title.card,
				line: { text: title.why, rank: title.rank },
			})),
			total: hot?.total ?? 0,
			href: MEMBER_HREF.hot,
			pageName: "Hot",
			counted: false,
			strip:
				hot === null
					? UNREAD
					: !hot || hot.titles.length
						? null
						: {
								title: "Nothing measured yet today",
								body: "The ranking updates once a day.",
								ctas: [{ label: "Open Hot", href: MEMBER_HREF.hot }],
							},
			pending: hot === undefined,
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
	if (tab.key === "hot") return { top: "See all", sub: `on ${tab.pageName}` }
	if (!tab.counted) return { top: "More", sub: `in ${tab.pageName}` }
	if (tab.total >= MEMBER_LIST_SIZE - 1 || tab.total > shown)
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

/**
 * The list the dice deals anew from its whole pool (api.start.member-list.ts) rather than reordering what the page
 * has: the Wishlist and For you, while they have more titles than the page shows.
 */
export function dealtKey(list: MemberTab): DealtList | null {
	const key = DEALT_LISTS.find((dealt) => dealt === list.key)
	return key && !list.pending && list.total > list.titles.length ? key : null
}

/** A list with the dice's deal in place of its titles. A deal with no titles leaves the list as it was. */
export function withDeal(list: MemberTab, deal: MemberList<TitleCard> | undefined): MemberTab {
	if (!deal?.titles.length) return list
	return { ...list, titles: deal.titles.map((card) => ({ card })), total: deal.total }
}

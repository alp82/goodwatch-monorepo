import { episodeCode } from "~/domain/my-shows"
// What a member's start is built from (server/start-page/member.server.ts reads it), and the pure steps that shape
// the reads into it. The browser gets MemberStartData from the loader; the tabs are built from it (tabs.ts).
import type { TalkedRow, TalkedTitle } from "~/domain/talked-about-now"
import type { MyShows, NextEpisode } from "~/server/my-shows.server"
import type { TitleCard } from "~/server/title-cards.server"
import type { ShelfTitle } from "../room/ShelfCovers"
import { START_ROOM, START_ROOM_PHONE } from "../room/scene"
import { shuffled } from "../roll/roll-model"

/** How many titles Continue watching and Hot carry: a shuffle reorders that many, and the end tile counts the rest. */
export const MEMBER_LIST_SIZE = 12

/**
 * How many titles the Wishlist and For you tabs show: two full rows of the widest grid. They are a random deal from
 * the whole list (`dealOrder`), and the dice deals another (api.start.member-list.ts).
 */
export const MEMBER_DEAL_SIZE = 16

/**
 * For you's pool per kind: the first titles of For you's ranking under its own defaults (on the member's services, not
 * seen), two of Discover's pages. The ranking covers the whole catalog; these are its strong matches.
 */
export const FOR_YOU_POOL_PER_KIND = 80

/** The lists the page deals from their whole pool. */
export type DealtList = "wishlist" | "forYou"
export const DEALT_LISTS: readonly DealtList[] = ["wishlist", "forYou"]

/** For you gets personal from this many ratings; below it, its titles are first guesses ("still forming"). */
export const PERSONAL_AT = 10

/** A show to continue, with its next episode ("S2 E1 · Name"). */
export type ContinueShow = { card: TitleCard; episode: string | null }

/** A title of Hot on socials, with its place and why it's talked about. */
export type HotTitle = { card: TitleCard; rank: number; why: string }

/** A list's first titles and how many it has in all. */
export type MemberList<T> = { titles: T[]; total: number }

export type MemberStartData = {
	/** The member's ratings: For you is still forming below PERSONAL_AT. */
	ratings: number
	/** Each list is null when it couldn't be read. */
	continue: MemberList<ContinueShow> | null
	/** A random deal of the Wishlist's movies; `total` counts them all, as My movies does. */
	wishlist: MemberList<TitleCard> | null
	/**
	 * A random deal of For you's pool, movies and shows; `total` is the pool's size. Empty without ratings. Undefined
	 * while it is on its way (MemberStartLater).
	 */
	forYou?: MemberList<TitleCard> | null
	/** Whether the member sees Hot on socials at all (its tab). */
	hotOn: boolean
	/** Undefined while it is on its way (MemberStartLater). */
	hot?: MemberList<HotTitle> | null
}

/** The lists that come later in the page's response (Remix's `defer`); each resolves to null when it couldn't be read. */
export type MemberStartLater = {
	forYou?: Promise<MemberList<TitleCard> | null>
	hot?: Promise<MemberList<HotTitle> | null>
}

/** A later list as it settled, with the promise it settled from. */
export type Settled<T> = { from: Promise<T>; value: T }

export type ArrivedLists = {
	forYou?: Settled<MemberStartData["forYou"]>
	hot?: Settled<MemberStartData["hot"]>
}

/**
 * The start with the later lists that have arrived. A list the start already has wins. A settled list counts only
 * for the promise it came from: once the loader's data is read again, with new promises, the old answers are on
 * their way again until the new ones settle.
 */
export function withArrived(
	data: MemberStartData,
	later: MemberStartLater | undefined,
	arrived: ArrivedLists,
): MemberStartData {
	const pick = <T>(
		own: T | undefined,
		promise: Promise<T> | undefined,
		settled: Settled<T> | undefined,
	) => (own !== undefined ? own : settled && settled.from === promise ? settled.value : undefined)
	return {
		...data,
		forYou: pick(data.forYou, later?.forYou, arrived.forYou),
		hot: pick(data.hot, later?.hot, arrived.hot),
	}
}

/** As many titles as the room with the most shelf cases holds. */
export const MEMBER_SHELF_SIZE = Math.max(START_ROOM.slots.length, START_ROOM_PHONE.slots.length)

/**
 * The titles on a member's shelf: the Wishlist's dealt movies; without any, the shows to
 * continue; without those either, For you. Cases left over take the next lists' titles, then everyone's start titles
 * (`everyone`), each title once and only with a poster. Until For you arrives, its titles are simply not there yet.
 */
export function memberShelf(
	data: Pick<MemberStartData, "wishlist" | "continue" | "forYou">,
	everyone: readonly ShelfTitle[],
): ShelfTitle[] {
	const seen = new Set<string>()
	const shelf: ShelfTitle[] = []
	for (const title of [
		...(data.wishlist?.titles ?? []),
		...(data.continue?.titles ?? []).map((show) => show.card),
		...(data.forYou?.titles ?? []),
		...everyone,
	]) {
		const id = `${title.media_type}:${title.tmdb_id}`
		if (!title.poster_path || seen.has(id)) continue
		seen.add(id)
		shelf.push(title)
		if (shelf.length === MEMBER_SHELF_SIZE) break
	}
	return shelf
}

/** A member with nothing read: what the page shows when the member's data couldn't be read at all. */
export const UNREAD_MEMBER: MemberStartData = {
	ratings: 0,
	continue: null,
	wishlist: null,
	forYou: null,
	hotOn: false,
	hot: null,
}

/** "S2 E1 · Name", or "S2 E1" when the episode has no name of its own. */
export function episodeLine(next: NextEpisode): string {
	const code = episodeCode(next)
	const name = next.name?.trim()
	return name && !/^episode \d+$/i.test(name) ? `${code} · ${name}` : code
}

/** The shows to continue: Continue (most recently active first), then Pick up, each once. */
export function continueRows(shows: Pick<MyShows, "continue" | "pickUp">) {
	const seen = new Set<number>()
	return [...shows.continue, ...shows.pickUp].filter((row) => {
		if (seen.has(row.id)) return false
		seen.add(row.id)
		return true
	})
}

/** One hot title before its card is read. */
export type HotPick = {
	mediaType: "movie" | "show"
	tmdbId: number
	rank: number
	why: string
}

/**
 * The hot titles the Hot tab shows: the first MEMBER_LIST_SIZE with a poster, with why each is talked about (`whyOf`:
 * Hot on socials' own line, ui/talked-about-now/parts.tsx).
 */
export function hotTitles(row: TalkedRow, whyOf: (title: TalkedTitle) => string): HotPick[] {
	return row.titles
		.filter((title) => title.poster)
		.slice(0, MEMBER_LIST_SIZE)
		.map((title) => ({
			mediaType: title.mediaType,
			tmdbId: title.tmdbId,
			rank: title.rank,
			why: whyOf(title),
		}))
}

/** Two lists of keys taking turns, each key once. */
export function interleave<T>(a: readonly T[], b: readonly T[]): T[] {
	const out: T[] = []
	const keys = new Set<T>()
	for (let i = 0; i < Math.max(a.length, b.length); i++)
		for (const item of [a[i], b[i]])
			if (item !== undefined && !keys.has(item)) {
				keys.add(item)
				out.push(item)
			}
	return out
}

/**
 * A whole list in a random order, to deal from its front: every order equally likely, with the titles of `shown` (the
 * deal on screen) after all the others, so the next deal brings other titles up while the list has any.
 */
export function dealOrder<T>(
	pool: readonly T[],
	shown: ReadonlySet<T>,
	random: () => number = Math.random,
): T[] {
	const unique = [...new Set(pool)]
	return [
		...shuffled(
			unique.filter((item) => !shown.has(item)),
			random,
		),
		...shuffled(
			unique.filter((item) => shown.has(item)),
			random,
		),
	]
}

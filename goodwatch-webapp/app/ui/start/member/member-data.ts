import { episodeCode } from "~/domain/my-shows"
// What a member's start is built from (server/start-page/member.server.ts reads it), and the pure steps that shape
// the reads into it. The browser gets MemberStartData from the loader; the tabs are built from it (tabs.ts).
import type { TalkedRow, TalkedTitle } from "~/domain/talked-about-now"
import type { MyShows, MyShowsRow, NextEpisode } from "~/server/my-shows.server"
import type { TitleCard } from "~/server/title-cards.server"
import { type TitleKey, titleKey } from "~/utils/title-key"
import type { ShelfTitle } from "../room/ShelfCovers"
import { START_ROOM, START_ROOM_PHONE } from "../room/scene"
import { shuffled } from "../roll/roll-model"

/**
 * How many titles each list tab shows: two full rows of the widest grid. The Wishlist and For you are a random deal
 * from the whole list (`dealOrder`), Your shows a weighted one (`showDealOrder`), and the dice deals another
 * (api.start.member-list.ts).
 */
export const MEMBER_DEAL_SIZE = 16

/**
 * For you's pool per kind: the first titles of For you's ranking under its own defaults (on the member's services, not
 * seen), two of Discover's pages. The ranking covers the whole catalog; these are its strong matches.
 */
export const FOR_YOU_POOL_PER_KIND = 80

/** The lists the dice deals anew from their whole pool. */
export type DealtList = "shows" | "wishlist" | "forYou"
export const DEALT_LISTS: readonly DealtList[] = ["shows", "wishlist", "forYou"]

/** For you gets personal from this many ratings; below it, its titles are first guesses ("still forming"). */
export const PERSONAL_AT = 10

/**
 * Where a show of Your shows comes from, in the tab's order: in progress (Watching, active in the last 90 days), with
 * something new since the member last watched, in progress but left for 90 days with nothing new (Pick up), and on
 * the Wishlist, not started.
 */
export type ShowPart = "watching" | "new" | "pickUp" | "wishlist"

/**
 * How likely a show of each part is to be dealt into Your shows, against the others: the shows with something to
 * watch now (in progress, something new) come up more often than the quiet ones, and every show can come up.
 */
export const SHOW_PART_WEIGHTS: Readonly<Record<ShowPart, number>> = {
	watching: 3,
	new: 2,
	pickUp: 1,
	wishlist: 1,
}

/**
 * A show of Your shows before its card is read: its part and the line under it. `latest`: the show in progress the
 * member watched most recently, which every deal puts first.
 */
export type ShowPick = { id: number; part: ShowPart; line: string | null; latest?: true }

/** A show of Your shows, with the line under it; `latest` stays first. */
export type YourShow = { card: TitleCard; part: ShowPart; line: string | null; latest?: true }

/** A list's first titles and how many it has in all. */
export type MemberList<T> = { titles: T[]; total: number }

/** Your shows: a weighted deal of its whole pool; `total` counts the pool, every part. */
export type YourShows = MemberList<YourShow>

/**
 * A title of Popular now: a place in Hot on socials' ranking (`rank`) with why it's talked about, or (`rank` null) a
 * title trending this week on the member's services, with where.
 */
export type PopularTitle = { card: TitleCard; rank: number | null; line: string }

export type MemberStartData = {
	/** The member's ratings: For you is still forming below PERSONAL_AT. */
	ratings: number
	/** Each list is null when it couldn't be read. */
	shows: YourShows | null
	/** A random deal of the Wishlist's movies; `total` counts them all, as My movies does. */
	wishlist: MemberList<TitleCard> | null
	/**
	 * A random deal of For you's pool, movies and shows; `total` is the pool's size. Empty without ratings. Undefined
	 * while it is on its way (MemberStartLater).
	 */
	forYou?: MemberList<TitleCard> | null
	/** Whether the member sees Hot on socials, and with it Popular now (its tab). */
	hotOn: boolean
	/** Undefined while it is on its way (MemberStartLater). */
	popular?: MemberList<PopularTitle> | null
}

/** The lists that come later in the page's response (Remix's `defer`); each resolves to null when it couldn't be read. */
export type MemberStartLater = {
	forYou?: Promise<MemberList<TitleCard> | null>
	popular?: Promise<MemberList<PopularTitle> | null>
}

/** A later list as it settled, with the promise it settled from. */
export type Settled<T> = { from: Promise<T>; value: T }

export type ArrivedLists = {
	forYou?: Settled<MemberStartData["forYou"]>
	popular?: Settled<MemberStartData["popular"]>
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
		popular: pick(data.popular, later?.popular, arrived.popular),
	}
}

/** As many titles as the room with the most shelf cases holds. */
export const MEMBER_SHELF_SIZE = Math.max(START_ROOM.slots.length, START_ROOM_PHONE.slots.length)

/**
 * The titles on a member's shelf: the Wishlist's dealt movies; without any, Your shows; without those either, For
 * you. Cases left over take the next lists' titles, then everyone's start titles
 * (`everyone`), each title once and only with a poster. Until For you arrives, its titles are simply not there yet.
 */
export function memberShelf(
	data: Pick<MemberStartData, "wishlist" | "shows" | "forYou">,
	everyone: readonly ShelfTitle[],
): ShelfTitle[] {
	const seen = new Set<string>()
	const shelf: ShelfTitle[] = []
	for (const title of [
		...(data.wishlist?.titles ?? []),
		...(data.shows?.titles ?? []).map((show) => show.card),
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
	shows: null,
	wishlist: null,
	forYou: null,
	hotOn: false,
	popular: null,
}

/** "S2 E1 · Name", or "S2 E1" when the episode has no name of its own. */
export function episodeLine(next: NextEpisode): string {
	const code = episodeCode(next)
	const name = next.name?.trim()
	return name && !/^episode \d+$/i.test(name) ? `${code} · ${name}` : code
}

/** The Next episode opens a season after the first: a new season. */
const opensSeason = (next: NextEpisode) =>
	(next.displayNumber ?? next.number) === 1 && (next.displaySeason ?? next.season) > 1

/** What a show with news says: "New season · S3 E1", "New · S3 E5"; without its Next episode, how many are new. */
export function newsLine(row: Pick<MyShowsRow, "next" | "left">): string {
	if (row.next) return `${opensSeason(row.next) ? "New season" : "New"} · ${episodeCode(row.next)}`
	return row.left === 1 ? "1 new episode" : `${row.left} new episodes`
}

/** Whether a show's Next episode aired after the day of the member's last watch of it (UTC days, as air dates are). */
export function newSinceLastWatch(
	row: Pick<MyShowsRow, "next" | "lastActivityAt" | "activeAt">,
): boolean {
	const at = row.lastActivityAt ?? row.activeAt
	const aired = row.next?.airDate
	return at !== null && !!aired && aired > new Date(at).toISOString().slice(0, 10)
}

/** What a Wishlist show of Your shows says. */
export const WISHLIST_LINE = "On your Wishlist"

/**
 * Your shows before the Wishlist part, each once: the shows in progress (Continue's Watching rows, the one watched
 * most recently first and `latest`, then Continue's order), then the shows with something new (a Seen show with new
 * episodes, a Pick up show whose Next episode aired after the last watch), freshest first, then the rest of Pick up,
 * most recent first.
 */
export function showPicks(shows: Pick<MyShows, "continue" | "pickUp">): ShowPick[] {
	const seen = new Set<number>()
	const once = (rows: readonly MyShowsRow[]) =>
		rows.filter((row) => {
			if (seen.has(row.id)) return false
			seen.add(row.id)
			return true
		})
	const inProgress = once(shows.continue.filter((row) => row.kind !== "seenNew"))
	const latest = inProgress.reduce<MyShowsRow | undefined>(
		(best, row) =>
			!best || (row.activeAt ?? -Infinity) > (best.activeAt ?? -Infinity) ? row : best,
		undefined,
	)
	const watching = latest ? [latest, ...inProgress.filter((row) => row !== latest)] : []
	const news = once(
		[
			...shows.continue.filter((row) => row.kind === "seenNew"),
			...shows.pickUp.filter(newSinceLastWatch),
		].sort((a, b) => (b.next?.airDate ?? "").localeCompare(a.next?.airDate ?? "")),
	)
	const quiet = once(shows.pickUp)
	const episode = (row: MyShowsRow) => (row.next ? episodeLine(row.next) : null)
	return [
		...watching.map((row) => ({
			id: row.id,
			part: "watching" as const,
			line: episode(row),
			...(row === latest ? { latest: true as const } : {}),
		})),
		...news.map((row) => ({ id: row.id, part: "new" as const, line: newsLine(row) })),
		...quiet.map((row) => ({ id: row.id, part: "pickUp" as const, line: episode(row) })),
	]
}

/** Your shows' whole pool, each show once: its picks (`showPicks`), then the Wishlist shows not started. */
export function showPool(picks: readonly ShowPick[], toStart: readonly number[]): ShowPick[] {
	const seen = new Set<number>()
	return [
		...picks,
		...toStart.map((id) => ({ id, part: "wishlist" as const, line: WISHLIST_LINE })),
	].filter((pick) => {
		if (seen.has(pick.id)) return false
		seen.add(pick.id)
		return true
	})
}

/**
 * The order to deal Your shows from: the `latest` show first, then the others in a weighted random order (each part
 * as likely as SHOW_PART_WEIGHTS says: a draw without replacement, Efraimidis and Spirakis' keys), the shows of
 * `shown` (the deal on screen) after all the others, so the next deal brings other shows up while the pool has any.
 */
export function showDealOrder(
	pool: readonly ShowPick[],
	shown: ReadonlySet<number>,
	random: () => number = Math.random,
): ShowPick[] {
	const latest = pool.find((pick) => pick.latest)
	const drawn = (picks: readonly ShowPick[]) =>
		picks
			.map((pick) => ({ pick, key: random() ** (1 / SHOW_PART_WEIGHTS[pick.part]) }))
			.sort((a, b) => b.key - a.key)
			.map(({ pick }) => pick)
	const rest = pool.filter((pick) => pick !== latest)
	return [
		...(latest ? [latest] : []),
		...drawn(rest.filter((pick) => !shown.has(pick.id))),
		...drawn(rest.filter((pick) => shown.has(pick.id))),
	]
}

/**
 * Your shows from a deal's order (`showDealOrder`): its first MEMBER_DEAL_SIZE shows with a card, each once, the
 * `latest` one first and the others in a random order (the draw favours the shows to watch now; their places don't).
 * A show without a card is left out and the next one takes its place.
 */
export function yourShows(
	order: readonly ShowPick[],
	cards: ReadonlyMap<TitleKey, TitleCard>,
	random: () => number = Math.random,
): YourShow[] {
	const shows: YourShow[] = []
	const seen = new Set<number>()
	for (const pick of order) {
		const card = cards.get(titleKey("show", pick.id))
		if (!card || seen.has(pick.id)) continue
		seen.add(pick.id)
		shows.push({
			card,
			part: pick.part,
			line: pick.line,
			...(pick.latest ? { latest: true as const } : {}),
		})
		if (shows.length === MEMBER_DEAL_SIZE) break
	}
	const first = shows[0]?.latest ? shows.slice(0, 1) : []
	return [...first, ...shuffled(shows.slice(first.length), random)]
}

/** One hot title before its card is read. */
export type HotPick = {
	mediaType: "movie" | "show"
	tmdbId: number
	rank: number
	why: string
}

/**
 * The ranking's titles Popular now shows: the first MEMBER_DEAL_SIZE with a poster, with why each is talked about
 * (`whyOf`: Hot on socials' own line, ui/talked-about-now/parts.tsx).
 */
export function hotTitles(row: TalkedRow, whyOf: (title: TalkedTitle) => string): HotPick[] {
	return row.titles
		.filter((title) => title.poster)
		.slice(0, MEMBER_DEAL_SIZE)
		.map((title) => ({
			mediaType: title.mediaType,
			tmdbId: title.tmdbId,
			rank: title.rank,
			why: whyOf(title),
		}))
}

/** Where a trending title of Popular now trends: on the first of the member's services that carries it. */
export function trendingLine(card: Pick<TitleCard, "services">, own: ReadonlySet<number>): string {
	const service = card.services?.find((candidate) => own.has(candidate.id))
	return service ? `Trending this week on ${service.name}` : "Trending this week"
}

/** The week's trending titles (best first) that may fill Popular now: not in the ranking, and those that `fit`. */
export function trendingFill(
	ranking: readonly HotPick[],
	trending: readonly TitleKey[],
	fits: (key: TitleKey) => boolean,
): TitleKey[] {
	const ranked = new Set(ranking.map((title) => titleKey(title.mediaType, title.tmdbId)))
	return [...new Set(trending)].filter((key) => !ranked.has(key) && fits(key))
}

/**
 * Popular now, up to MEMBER_DEAL_SIZE titles, each once: the ranking's titles first with their place and why, then
 * the trending ones (`fill`, in its order) with where they trend (`own`: the member's services). A title without a
 * card is left out and the next one takes its place.
 */
export function popularTitles(
	ranking: readonly HotPick[],
	fill: readonly TitleKey[],
	cards: ReadonlyMap<TitleKey, TitleCard>,
	own: ReadonlySet<number>,
): PopularTitle[] {
	const titles: PopularTitle[] = []
	const seen = new Set<TitleKey>()
	const add = (key: TitleKey, title: (card: TitleCard) => PopularTitle) => {
		const card = cards.get(key)
		if (!card || seen.has(key) || titles.length === MEMBER_DEAL_SIZE) return
		seen.add(key)
		titles.push(title(card))
	}
	for (const pick of ranking)
		add(titleKey(pick.mediaType, pick.tmdbId), (card) => ({
			card,
			rank: pick.rank,
			line: pick.why,
		}))
	for (const key of fill) add(key, (card) => ({ card, rank: null, line: trendingLine(card, own) }))
	return titles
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

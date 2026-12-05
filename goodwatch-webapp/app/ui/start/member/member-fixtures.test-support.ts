// Members with more and less on their lists, for the tabs' and the render tests: one with a full start,
// a few of everything, no shows, an empty Wishlist, and a brand new member with nothing yet.
import type { TitleCard } from "~/server/title-cards.server"
import type { MemberStartData, YourShow } from "./member-data"

export function card(
	mediaType: "movie" | "show",
	tmdbId: number,
	extra: Partial<TitleCard> = {},
): TitleCard {
	return {
		key: (mediaType === "movie" ? 1e12 : 2e12) + tmdbId,
		media_type: mediaType,
		tmdb_id: tmdbId,
		title: `${mediaType === "movie" ? "Movie" : "Show"} ${tmdbId}`,
		release_year: 2020,
		poster_path: `/p${tmdbId}.jpg`,
		backdrop_path: `/b${tmdbId}.jpg`,
		runtime: mediaType === "movie" ? 100 + (tmdbId % 50) : 45,
		goodwatch_overall_score_normalized_percent: 80,
		match: 80,
		reasons: [],
		services: [],
		seen: false,
		wantToSee: false,
		notInterested: false,
		rating: null,
		...extra,
	} as unknown as TitleCard
}

const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i)

/** Your shows: two in progress (the first watched most recently), one with a new season, then Wishlist shows (`n` in all). */
const shows = (n: number): YourShow[] =>
	range(1, n).map((id) =>
		id <= 2
			? {
					card: card("show", id),
					part: "watching",
					line: `S1 E${id} · Pilot`,
					...(id === 1 ? { latest: true as const } : {}),
				}
			: id === 3
				? { card: card("show", id), part: "new", line: "New season · S2 E1" }
				: { card: card("show", id), part: "wishlist", line: "On your Wishlist" },
	)
const movies = (n: number) => range(101, n).map((id) => card("movie", id))
const forYou = (n: number) =>
	range(201, n).map((id) => card(id % 2 ? "movie" : "show", id, { match: 90 - (id % 10) }))
/** Popular now: `ranked` titles of the ranking, then trending ones up to `n`. */
const popular = (n: number, ranked = 10) =>
	range(301, n).map((id, i) =>
		i < ranked
			? { card: card("movie", id), rank: i + 1, line: "New trailer · today" }
			: { card: card("show", id), rank: null, line: "Trending this week on Netflix" },
	)

const list = <T>(titles: T[], total = titles.length) => ({ titles, total })

/**
 * Everything on every list: sixteen of each, Your shows with sixteen of its 33 shows, a deal of sixteen from the
 * Wishlist and For you (more in all), 905 ratings, Hot on socials on.
 */
export const FULL: MemberStartData = {
	ratings: 905,
	shows: list(shows(16), 33),
	wishlist: list(movies(16), 40),
	forYou: list(forYou(16), 160),
	hotOn: true,
	popular: list(popular(16)),
}

/** One show in progress, two Wishlist movies, four ratings: For you is still forming. */
export const FEW: MemberStartData = {
	...FULL,
	ratings: 4,
	shows: list(shows(1)),
	wishlist: list(movies(2)),
	forYou: list(forYou(9)),
}

/** No shows at all. */
export const NO_SHOWS: MemberStartData = { ...FULL, shows: list([]) }

/** An empty Wishlist. */
export const NO_WISHLIST: MemberStartData = { ...FULL, wishlist: list([]) }

/** Brand new: no ratings, nothing on any list (For you isn't read without ratings). */
export const NEW: MemberStartData = {
	...FULL,
	ratings: 0,
	shows: list([]),
	wishlist: list([]),
	forYou: list([]),
}

export const MEMBERS = {
	full: FULL,
	few: FEW,
	noShows: NO_SHOWS,
	noWishlist: NO_WISHLIST,
	new: NEW,
}

/** A seeded random (mulberry32), so a test's draws are the same on every run. */
export function seeded(seed: number): () => number {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = a
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

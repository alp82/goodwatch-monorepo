// The trope index's data file, `server-data/trope-index.jsonl.gz`: its record format and its parser. One JSON value per
// line, so it is read line by line and never stalls the event loop. docs/trope-index-data.md describes every field and
// how to compute it; a change to a field's meaning raises VERSION. Pure.
import { timeSlice } from "~/server/time-slice"

export const FORMAT = "goodwatch-trope-index"
export const VERSION = 1
export const MAX_TITLES = 0xffff
export const MAX_TROPES = 100_000

/** The first line. */
export interface IndexHeader {
	format: typeof FORMAT
	version: typeof VERSION
	/** The day it was computed, YYYY-MM-DD. */
	built: string
	/** The fingerprint scores that `usual` and `feels` refer to by position. */
	scores: string[]
	/** The average of each score over the well-known movies, the well-known shows, and both (0 to 10). */
	usual: [movies: number[], shows: number[], all: number[]]
	/** How many title lines and how many trope lines follow. */
	titles: number
	tropes: number
}

/** A title line. `pickable` titles come first, movies before shows, the most rated first. */
export type IndexTitle = [
	/** 1e12 + TMDB id for a movie, 2e12 + TMDB id for a show. */
	key: number,
	title: string,
	year: number | null,
	/** TMDB poster path. */
	poster: string | null,
	/** 1 when it carries enough tropes to start from. */
	pickable: 0 | 1,
]

/** A score by its position in `scores`, and its average over the trope's titles (0 to 10). */
export type Feel = [score: number, average: number]

/** A trope line. */
export interface IndexTrope {
	/** The TV Tropes page name: `ChekhovsGun`. */
	id: string
	/** How many well-known movies and shows carry it. */
	known: [movies: number, shows: number]
	/** The share of its write-ups that bend it, in percent. */
	bent: number
	/** Its best-known titles as positions among the title lines: movies, then shows, each the most rated first. */
	titles: number[]
	/** How the first paragraph of its description starts, up to 400 characters. */
	opening?: string
	/**
	 * The opening's links to Main pages: `[start, end)` in UTF-16 units and the page name as the link spells it, in
	 * order, none overlapping. Only with `opening`.
	 */
	links?: [start: number, end: number, page: string][]
	/** Per kind (movies, shows, all) the scores its titles have most above the usual, strongest first. */
	feels?: [movies: Feel[], shows: Feel[], all: Feel[]]
}

export interface TropeIndexFile {
	header: IndexHeader
	titles: IndexTitle[]
	tropes: IndexTrope[]
}

const bad = (what: string) => new Error(`Trope index: ${what}`)

/** Links in order, inside the opening, none overlapping or empty. */
function areLinks(links: unknown, opening: string | undefined): boolean {
	if (links === undefined) return true
	if (!Array.isArray(links) || !links.length || opening === undefined) return false
	let end = 0
	for (const link of links) {
		if (
			!Array.isArray(link) ||
			link.length !== 3 ||
			!Number.isInteger(link[0]) ||
			!Number.isInteger(link[1]) ||
			typeof link[2] !== "string" ||
			link[0] < end ||
			link[1] <= link[0] ||
			link[1] > opening.length
		)
			return false
		end = link[1]
	}
	return true
}

function headerOf(line: string): IndexHeader {
	const h = JSON.parse(line) as Partial<IndexHeader>
	if (h.format !== FORMAT || h.version !== VERSION)
		throw bad(`${h.format} version ${h.version} is not ${FORMAT} version ${VERSION}`)
	if (
		!Array.isArray(h.scores) ||
		typeof h.built !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(h.built) ||
		typeof h.titles !== "number" ||
		!Number.isInteger(h.titles) ||
		h.titles < 1 ||
		h.titles > MAX_TITLES ||
		typeof h.tropes !== "number" ||
		!Number.isInteger(h.tropes) ||
		h.tropes < 1 ||
		h.tropes > MAX_TROPES
	)
		throw bad("the first line is incomplete")
	if (h.scores.length > 200 || h.scores.some((score) => typeof score !== "string"))
		throw bad("`scores` isn't a list of names")
	if (
		!Array.isArray(h.usual) ||
		h.usual.length !== 3 ||
		h.usual.some(
			(u) =>
				!Array.isArray(u) ||
				u.length !== h.scores?.length ||
				u.some((v) => !Number.isFinite(v) || v < 0 || v > 10),
		)
	)
		throw bad("`usual` doesn't match `scores`")
	return h as IndexHeader
}

/** Parses the unpacked file in slices. Throws when it isn't this format and version, or isn't whole. */
export async function parseTropeIndex(
	text: string | Buffer,
	slice = timeSlice(),
): Promise<TropeIndexFile> {
	let from = 0
	const next = () => {
		const end = text.indexOf("\n", from)
		const to = end < 0 ? text.length : end
		const line = typeof text === "string" ? text.slice(from, to) : text.toString("utf8", from, to)
		from = end < 0 ? text.length : end + 1
		return line
	}
	const header = headerOf(next())
	const lines = async <T>(count: number, what: string, fits: (record: T) => boolean) => {
		const out = new Array<T>(count)
		for (let i = 0; i < count; i++) {
			if (slice.due()) await slice.pause()
			if (from >= text.length) throw bad(`${i} of ${count} ${what} lines`)
			out[i] = JSON.parse(next()) as T
			if (!fits(out[i])) throw bad(`${what} line ${i + 1} is malformed`)
		}
		return out
	}
	const titles = await lines<IndexTitle>(
		header.titles,
		"title",
		(t) =>
			Array.isArray(t) &&
			t.length === 5 &&
			(t[4] === 0 || t[4] === 1) &&
			Number.isInteger(t[0]) &&
			typeof t[1] === "string" &&
			(t[2] === null || Number.isInteger(t[2])) &&
			(t[3] === null || typeof t[3] === "string"),
	)
	const isFeel = (f: unknown) =>
		Array.isArray(f) &&
		Number.isInteger(f[0]) &&
		f[0] >= 0 &&
		f[0] < header.scores.length &&
		Number.isFinite(f[1])
	const areFeels = (feels: unknown) =>
		feels === undefined ||
		(Array.isArray(feels) &&
			feels.length === 3 &&
			feels.every((kind) => Array.isArray(kind) && kind.every(isFeel)))
	const tropes = await lines<IndexTrope>(
		header.tropes,
		"trope",
		(t) =>
			typeof t.id === "string" &&
			Array.isArray(t.known) &&
			t.known.length === 2 &&
			t.known.every((n) => Number.isInteger(n) && n >= 0) &&
			Number.isInteger(t.bent) &&
			t.bent >= 0 &&
			t.bent <= 100 &&
			Array.isArray(t.titles) &&
			t.titles.every((i) => Number.isInteger(i) && i >= 0 && i < titles.length) &&
			(t.opening === undefined || typeof t.opening === "string") &&
			areLinks(t.links, t.opening) &&
			areFeels(t.feels),
	)
	if (from < text.length) throw bad("extra lines after the declared records")
	return { header, titles, tropes }
}

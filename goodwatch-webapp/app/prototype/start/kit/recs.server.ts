// PROTOTYPE (start page, round 4) - throwaway, never merge. Reads only, free, nothing stored.
// Recommendations for demos (README.md, "Round 4"): any 1 to 10 loved titles (and optional disliked ones) as a taste,
// then the best-fitting titles of the whole catalog, or of one spark, each with the site's own match percent and the
// loved title it is closest to.
//
// The taste is the one a search's "loved" titles make (server/taste/inline.server.ts `inlineTaste`: the mean of the
// loved titles' unit fingerprints, 2P - N with dislikes), read against the title snapshot in memory. This harness has
// no Qdrant, and none is asked: `source` is always "snapshot".
//
// `match` is the site's GoodWatch match, from the same function a member's cards use: `taste.match(keys)`
// (server/taste/taste.server.ts -> domain/taste-match.ts `displayMatch`): where the title falls among well-known
// titles for this taste (top half 65, top 10 percent 80, top 1 percent 90, ...), scaled down by how few titles the
// taste is built from. A taste of 1 to 5 loved titles counts as 5, so its matches end at 85; with 10 loved at about 87.
import type { Kind } from "~/domain/browse/address"
import type { FilterState } from "~/domain/filter-state"
import { base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { inlineTaste } from "~/server/taste/inline.server"
import { MAX_KEYS, type TitleDisplay, getDisplayFields } from "~/server/title-cards.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { titlePath } from "~/utils/helpers"
import { type TitleKey, parseTitleKey, titleKey } from "~/utils/title-key"
import { ensureSparkTropes } from "./picker.server"
import { PART_KIND, TIERS, parseSparkId, readyPool } from "./sparks.server"
import type { DemoTaste, MatchResponse, RecKey, RecTitle, RecsResponse, SparkTitle } from "./types"

const MAX_LOVED = 10
const MAX_COUNT = 40
const MAX_MATCHES = 300
/** A pick from the whole catalog has an audience and isn't badly rated (the GoodWatch score, 0 to 100). */
const MIN_SCORE = 58
/** Votes count a little beside the fit, so a pick is more often a title people know (cosine points per tenfold votes). */
const KNOWN_BONUS = 0.012
/** Inside one spark the list reaches down to 1,000 ratings: there the known ones count more. */
const KNOWN_BONUS_WITHIN = 0.03

type Media = "movie" | "show"

/** "movie:603" -> the snapshot's key; null for anything else. */
export function keyOfRec(text: string): TitleKey | null {
	const [kind, id] = text.trim().split(":")
	const tmdbId = Number(id)
	if ((kind !== "movie" && kind !== "show") || !Number.isInteger(tmdbId) || tmdbId <= 0) return null
	return titleKey(kind, tmdbId)
}
const recOfKey = (key: TitleKey): RecKey => {
	const { mediaType, tmdbId } = parseTitleKey(key)
	return `${mediaType}:${tmdbId}`
}
export const keysOf = (texts: readonly string[], max: number): TitleKey[] => [
	...new Set(texts.flatMap((text) => keyOfRec(text) ?? [])),
].slice(0, max)

function titleOf(display: TitleDisplay): SparkTitle | null {
	if (!display.poster_path || (display.media_type !== "movie" && display.media_type !== "show")) return null
	return {
		media_type: display.media_type,
		tmdb_id: display.tmdb_id,
		title: display.title,
		release_year: display.release_year,
		poster_path: display.poster_path,
		backdrop_path: display.backdrop_path,
		score:
			display.goodwatch_overall_score_normalized_percent === null
				? null
				: Math.round(display.goodwatch_overall_score_normalized_percent),
		href: titlePath(display.media_type, display.tmdb_id, display.title),
	}
}

async function displaysOf(keys: TitleKey[]): Promise<Map<TitleKey, TitleDisplay>> {
	const unique = [...new Set(keys)]
	const out = new Map<TitleKey, TitleDisplay>()
	const batches: TitleKey[][] = []
	for (let i = 0; i < unique.length; i += MAX_KEYS) batches.push(unique.slice(i, i + MAX_KEYS))
	const maps = await Promise.all(
		batches.map((batch) =>
			getDisplayFields(batch).catch((error) => {
				console.error("Start prototype: reading display fields for recommendations failed", error)
				return new Map<TitleKey, TitleDisplay>()
			}),
		),
	)
	for (const map of maps) for (const [key, value] of map) out.set(key, value)
	return out
}

/** A franchise's stem: "The Hunger Games: Catching Fire" and "The Hunger Games" share one. */
const stemOf = (title: string) =>
	title
		.toLowerCase()
		.split(/:| - | – | and the | part /)[0]
		.replace(/\s+(\d+|[ivx]+)$/, "")
		.trim()

/** A title's fingerprint as a unit vector (a missing score counts as none), for "closest to which loved title". */
function unitOf(fp: Uint8Array | null): Float32Array | null {
	if (!fp) return null
	let squares = 0
	for (const v of fp) if (v !== 255) squares += v * v
	if (!squares) return null
	const norm = Math.sqrt(squares)
	return Float32Array.from(fp, (v) => (v === 255 ? 0 : v / norm))
}

function tasteOf(loved: TitleKey[], disliked: TitleKey[]) {
	const snapshot = getTitleSnapshot()
	if (!snapshot || !loved.length) return null
	const known = loved.filter((key) => snapshot.fingerprint(key))
	const taste = inlineTaste(
		null,
		{ loved: known, disliked: disliked.filter((key) => snapshot.fingerprint(key)) } as Partial<FilterState> as FilterState,
		snapshot,
	)
	if (!taste?.vector) return null
	const units = known.flatMap((key) => {
		const unit = unitOf(snapshot.fingerprint(key))
		return unit ? [{ key, unit }] : []
	})
	return { snapshot, taste, vector: taste.vector, known, units }
}

const answers = new Map<string, { at: number; value: RecsResponse }>()
const ANSWER_TTL_MS = 10 * 60_000
const NO_RECS: RecsResponse = { titles: [], loved: [], within: null, source: "snapshot" }

/**
 * `/prototype/start-recs`: the titles that fit the loved ones best, from the whole catalog (of the kinds loved, or
 * `media`) or from one spark (`within`). Never throws.
 */
export async function loadRecs(options: {
	loved: readonly string[]
	disliked?: readonly string[]
	/** A spark id: rank that spark's titles for this taste. */
	within?: string | null
	/** Whole catalog only: "movie", "show" or "all"; by default the kinds of the loved titles. */
	media?: string | null
	count?: number
	exclude?: readonly string[]
}): Promise<RecsResponse> {
	try {
		const loved = keysOf(options.loved, MAX_LOVED)
		const disliked = keysOf(options.disliked ?? [], MAX_LOVED).filter((key) => !loved.includes(key))
		const exclude = keysOf(options.exclude ?? [], 400)
		const count = Math.max(1, Math.min(MAX_COUNT, Math.floor(options.count ?? 12)))
		const within = options.within || null
		const media = options.media === "movie" || options.media === "show" || options.media === "all" ? options.media : null
		const cacheId = JSON.stringify([getTitleSnapshot()?.version, loved, disliked, within, media, count, exclude])
		const hit = answers.get(cacheId)
		if (hit && Date.now() - hit.at < ANSWER_TTL_MS) return hit.value
		const made = tasteOf(loved, disliked)
		if (!made) return NO_RECS
		const { snapshot, taste, vector, known, units } = made
		const skip = new Set<TitleKey>([...known, ...disliked, ...exclude])

		// The candidates, each with how it ranks: the fit, and for the whole catalog a little for being known.
		const ranked: { key: TitleKey; rank: number }[] = []
		let withinId: string | null = null
		if (within) {
			await ensureSparkTropes(within)
			const parsed = parseSparkId(within)
			const pool = await readyPool()
			const b = parsed ? base(parsed.media) : null
			if (parsed && pool && b) {
				const catalog = pool.atlases[parsed.media].catalog
				const parts = parsed.parts.flatMap((p) => {
					const value = valueOf(catalog, p)
					return value && PART_KIND[p.family] ? [{ family: p.family, slug: value.slug }] : []
				})
				if (parts.length === parsed.parts.length) {
					withinId = within
					const pointIds = b.snap.columns.pointIds
					for (const r of rowsOf(b, catalog, parts, "us")) {
						if (!released(b, r)) continue
						const key = pointIds[r] as TitleKey
						if (skip.has(key)) continue
						const cosine = snapshot.cosine(key, vector)
						// A spark lists every well-known title that fits it (1,000 ratings and up): the known ones a little ahead.
						if (cosine !== null)
							ranked.push({ key, rank: cosine + KNOWN_BONUS_WITHIN * Math.log10(Math.max(1000, votesOf(b, r)) / 1000) })
					}
				}
			}
		} else {
			const kinds: Media[] =
				media === "all"
					? ["movie", "show"]
					: media
						? [media]
						: [...new Set(known.map((key) => parseTitleKey(key).mediaType as Media))]
			for (const kind of kinds) {
				const b = base(kind as Kind)
				if (!b) continue
				const c = b.snap.columns
				const audience = TIERS[kind][1]
				for (const r of b.rows) {
					if (!released(b, r)) continue
					const votes = votesOf(b, r)
					if (votes < audience || c.scores[r] < MIN_SCORE) continue
					const key = c.pointIds[r] as TitleKey
					if (skip.has(key)) continue
					const cosine = snapshot.cosine(key, vector)
					if (cosine !== null) ranked.push({ key, rank: cosine + KNOWN_BONUS * Math.log10(votes / audience) })
				}
			}
		}
		ranked.sort((a, b) => b.rank - a.rank)

		// Cards for more than asked: one per franchise, and a title without a poster is left out.
		const head = ranked.slice(0, Math.min(ranked.length, count * 2 + 12)).map((x) => x.key)
		const displays = await displaysOf([...head, ...known])
		const stems = new Set<string>()
		const titles: RecTitle[] = []
		const match = taste.match(head)
		const lovedTitles = new Map<TitleKey, SparkTitle>()
		for (const key of known) {
			const display = displays.get(key)
			const title = display && titleOf(display)
			if (title) lovedTitles.set(key, title)
		}
		head.forEach((key, i) => {
			if (titles.length >= count) return
			const display = displays.get(key)
			const title = display && titleOf(display)
			if (!title) return
			const stem = `${title.media_type}|${stemOf(title.title)}`
			if (stems.has(stem)) return
			stems.add(stem)
			let closest = units[0]
			let best = -1
			for (const one of units) {
				const cosine = snapshot.cosine(key, one.unit) ?? -1
				if (cosine > best) {
					best = cosine
					closest = one
				}
			}
			const because = closest ? lovedTitles.get(closest.key) : undefined
			titles.push({
				...title,
				match: match[i] ?? 50,
				because: because ? `Because you loved ${because.title}` : "Because of what you loved",
				becauseKey: closest ? recOfKey(closest.key) : "",
				reasons: taste.reasons(key, 3),
			})
		})
		// Best match first; the same number keeps the order above (the fit, the better known a little ahead).
		const order = new Map(titles.map((title, i) => [title, i]))
		titles.sort((a, b) => b.match - a.match || (order.get(a) ?? 0) - (order.get(b) ?? 0))
		const value: RecsResponse = {
			titles,
			loved: known.flatMap((key) => lovedTitles.get(key) ?? []),
			within: withinId,
			source: "snapshot",
		}
		if (answers.size > 300) answers.clear()
		answers.set(cacheId, { at: Date.now(), value })
		return value
	} catch (error) {
		console.error("Start prototype: the recommendations read failed", error)
		return NO_RECS
	}
}

/** `/prototype/start-recs?match=…`: the match of titles already on screen for this taste. Never throws. */
export function loadMatches(options: {
	loved: readonly string[]
	disliked?: readonly string[]
	titles: readonly string[]
	/** Also the fingerprint keys that drive each match (a little slower). */
	reasons?: boolean
}): MatchResponse {
	const out: MatchResponse = { match: {}, reasons: {} }
	try {
		const loved = keysOf(options.loved, MAX_LOVED)
		const made = tasteOf(loved, keysOf(options.disliked ?? [], MAX_LOVED))
		if (!made) return out
		const keys = keysOf(options.titles, MAX_MATCHES)
		made.taste.match(keys).forEach((match, i) => {
			if (match === null) return
			const id = recOfKey(keys[i])
			out.match[id] = match
			if (options.reasons) out.reasons[id] = made.taste.reasons(keys[i], 3)
		})
	} catch (error) {
		console.error("Start prototype: the match read failed", error)
	}
	return out
}

/** The demo tastes' loved titles as cards (`/prototype/start-recs?demo=1`): what `kit/demo-tastes.ts` was made from. */
export async function resolveTastes(
	tastes: readonly { key: string; name: string; line: string; loved: readonly string[] }[],
): Promise<DemoTaste[]> {
	const displays = await displaysOf(tastes.flatMap((taste) => keysOf(taste.loved, MAX_LOVED)))
	return tastes.map((taste) => ({
		key: taste.key,
		name: taste.name,
		line: taste.line,
		loved: keysOf(taste.loved, MAX_LOVED).flatMap((key) => {
			const display = displays.get(key)
			return (display && titleOf(display)) ?? []
		}),
	}))
}

/** The demo tastes as title keys: `kit/demo-tastes.ts` holds them resolved (posters and all) for the browser. */
export const DEMO_SEEDS = [
	{ key: "space", name: "Big ideas in space", line: "Slow, vast, and it leaves you thinking.", loved: ["movie:157336", "movie:329865", "movie:335984"] },
	{ key: "warm", name: "Warm and a little odd", line: "Kind people, bright colors, a good ending.", loved: ["movie:346648", "movie:194", "movie:773"] },
	{ key: "crime", name: "Crime, done properly", line: "Long nights, bad men, great dialogue.", loved: ["movie:238", "movie:769", "movie:949"] },
	{ key: "dread", name: "Scares that stay", line: "Dread first, screams later.", loved: ["movie:493922", "movie:694", "movie:419430"] },
	{ key: "laughs", name: "Friends being idiots", line: "Loud, rude, and funnier with company.", loved: ["movie:8363", "movie:18785", "movie:55721"] },
	{ key: "love", name: "Love, the hard way", line: "Two people, a lot of talking, some heartbreak.", loved: ["movie:76", "movie:38", "movie:313369"] },
	{ key: "twists", name: "Nothing is what it seems", line: "You'll want to watch it again right away.", loved: ["movie:550", "movie:210577", "movie:1124"] },
	{ key: "ghibli", name: "Hand-drawn wonder", line: "Spirits, forests, and brave kids.", loved: ["movie:129", "movie:128", "movie:4935"] },
	{ key: "prestige", name: "One more episode", line: "Slow-burn dramas that take over your week.", loved: ["show:1396", "show:1398", "show:1438"] },
] as const

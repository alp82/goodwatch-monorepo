// What one loved title brings on the start page: the rules around the reads (recommendations.server.ts wires the
// real ones in). Framework-free with every read passed in, so recommendations.test.ts runs it as it is.
//
// - The recommender is asked first, under a time budget. When it fails or takes too long the answer comes from the
//   stand-in (the title snapshot in memory), quietly; the recommender is then left alone for a while, so a store that
//   is down isn't asked by every tap. An answer that arrives after its budget is still kept for the next ask.
// - Never the loved title itself or another of its franchise, never a title without a poster, one title per
//   franchise, the closest first.
// - One loved title's answer is the same for every guest: it is kept in memory (bounded, for a while) and one read
//   serves everyone who asks meanwhile.
import {
	type RollTitle,
	type RecommendationsResponse,
	type TitleRef,
	parseTitleRef,
	titleRef,
} from "../../domain/start-roll/roll.ts"

export type LovedTitle = { media_type: "movie" | "show"; tmdb_id: number }

/** Where an answer came from. "none": nothing could be read (or the ref names no title). */
export type RecommendationSource = "recommender" | "snapshot" | "none"

export type Recommendations = RecommendationsResponse & { source: RecommendationSource }

export interface RecommendationReads {
	/** The recommender: the closest titles first. Rejects when it can't answer. */
	recommend(loved: LovedTitle, limit: number): Promise<LovedTitle[]>
	/** The stand-in from the title snapshot in memory: the closest titles first; empty when it knows nothing. */
	standIn(loved: LovedTitle, limit: number): LovedTitle[] | Promise<LovedTitle[]>
	/** The titles as the page shows them, by ref; a title that can't be shown (no poster, unknown) is left out. */
	titles(refs: readonly TitleRef[]): Promise<Map<TitleRef, RollTitle>>
	/** Catalog series membership for movies, including the loved title even without a poster. */
	movieSeries(refs: readonly TitleRef[]): Promise<Record<TitleRef, number>>
	/** A franchise's stem: one title per franchise is kept. */
	franchiseOf(title: string): string
}

export interface RecommendationOptions {
	now?: () => number
	/** How long the recommender may take before the stand-in answers. */
	budgetMs?: number
	/** After a failure or a timeout the recommender isn't asked for this long. */
	restMs?: number
	/** How long an answer is kept: the recommender's, and the stand-in's (short, so the real one comes back soon). */
	keepMs?: number
	standInKeepMs?: number
	/** How many loved titles' answers are kept. */
	kept?: number
}

/** The most titles one answer holds, and how many are asked for so that many are left after the leaving out. */
export const MAX_RECOMMENDATIONS = 40
export const DEFAULT_RECOMMENDATIONS = 24
const ASKED = MAX_RECOMMENDATIONS + 20
/** Fewer usable titles than this from the recommender count as no answer. */
const TOO_FEW = 3

const NONE: Recommendations = { titles: [], source: "none" }

export function createRecommendations(
	reads: RecommendationReads,
	options: RecommendationOptions = {},
) {
	const now = options.now ?? Date.now
	const budgetMs = options.budgetMs ?? 1500
	const restMs = options.restMs ?? 60_000
	const keepMs = options.keepMs ?? 30 * 60_000
	const standInKeepMs = options.standInKeepMs ?? 2 * 60_000
	const most = options.kept ?? 500

	const kept = new Map<TitleRef, { at: number; value: Recommendations }>()
	const asking = new Map<TitleRef, Promise<Recommendations>>()
	let restingSince = Number.NEGATIVE_INFINITY

	const keep = (ref: TitleRef, value: Recommendations) => {
		kept.delete(ref)
		// The oldest go first (a Map keeps the order its keys were set in).
		for (const oldest of kept.keys()) {
			if (kept.size < most) break
			kept.delete(oldest)
		}
		kept.set(ref, { at: now(), value })
	}

	/** The found titles as the page shows them: the closest first, without what the page never shows. */
	async function shown(
		loved: LovedTitle,
		found: readonly LovedTitle[],
	): Promise<RecommendationsResponse> {
		const own = titleRef(loved)
		const refs = [...new Set(found.map(titleRef))].filter((ref) => ref !== own)
		const allRefs = [own, ...refs]
		const [titles, series] = await Promise.all([reads.titles(allRefs), reads.movieSeries(allRefs)])
		// The loved title's own sequels say nothing about a taste: its franchise counts as taken.
		const lovedTitle = titles.get(own)
		const ownFranchise = lovedTitle ? reads.franchiseOf(lovedTitle.title) : null
		const ownSeries = series[own]
		const movieSeries: Record<TitleRef, number> = {}
		if (ownSeries !== undefined) movieSeries[own] = ownSeries
		const franchises = new Set<string>()
		const out: RollTitle[] = []
		for (const ref of refs) {
			const title = titles.get(ref)
			if (!title?.poster_path) continue
			const seriesId = series[ref]
			if (ownSeries !== undefined && seriesId === ownSeries) continue
			const stem = reads.franchiseOf(title.title)
			if (
				ownFranchise &&
				title.media_type === loved.media_type &&
				(stem === ownFranchise || stem.startsWith(`${ownFranchise} `))
			)
				continue
			const franchise = `${title.media_type}|${stem}`
			if (franchises.has(franchise)) continue
			franchises.add(franchise)
			out.push(title)
			if (seriesId !== undefined) movieSeries[ref] = seriesId
			if (out.length >= MAX_RECOMMENDATIONS) break
		}
		return { titles: out, movieSeries }
	}

	async function fromRecommender(loved: LovedTitle): Promise<Recommendations | null> {
		const answer = await shown(loved, await reads.recommend(loved, ASKED))
		return answer.titles.length >= TOO_FEW ? { ...answer, source: "recommender" } : null
	}

	async function fromStandIn(loved: LovedTitle): Promise<Recommendations> {
		try {
			const answer = await shown(loved, await reads.standIn(loved, ASKED))
			return answer.titles.length || answer.movieSeries?.[titleRef(loved)] !== undefined
				? { ...answer, source: answer.titles.length ? "snapshot" : "none" }
				: NONE
		} catch (error) {
			console.error("Start page: the recommendations' stand-in failed", error)
			return NONE
		}
	}

	async function read(ref: TitleRef, loved: LovedTitle): Promise<Recommendations> {
		if (now() - restingSince >= restMs) {
			const real = fromRecommender(loved)
			// Late or not, a real answer is kept; a failure (or, below, a timeout) rests the recommender.
			const settled = real.then(
				(value) => {
					// Too few titles for this one loved title is an answer, not a failure: nothing rests.
					if (value) keep(ref, value)
					return value
				},
				(error) => {
					restingSince = now()
					console.error(
						"Start page: the recommender didn't answer, the title snapshot stands in",
						error instanceof Error ? error.message.split("\n")[0] : error,
					)
					return null
				},
			)
			let timer: ReturnType<typeof setTimeout> | undefined
			const first = await Promise.race([
				settled.then((value) => ({ value })),
				new Promise<null>((resolve) => {
					timer = setTimeout(() => resolve(null), budgetMs)
				}),
			])
			clearTimeout(timer)
			if (first?.value) return first.value
			if (!first) restingSince = now()
		}
		const standIn = await fromStandIn(loved)
		// A real answer may have arrived meanwhile: it stays.
		const real = kept.get(ref)?.value
		if (real?.source === "recommender") return real
		if (standIn.titles.length) keep(ref, standIn)
		return standIn
	}

	return {
		/**
		 * What the loved title ("movie:603") brings: at most `count` titles (MAX_RECOMMENDATIONS at most), the closest
		 * first. Never throws; with nothing to say `titles` is empty and `source` "none".
		 */
		async load(options: { loved: string; count?: number }): Promise<Recommendations> {
			const loved = parseTitleRef(options.loved)
			if (!loved) return NONE
			const ref = titleRef(loved)
			const count = Math.max(
				1,
				Math.min(MAX_RECOMMENDATIONS, Math.floor(options.count || DEFAULT_RECOMMENDATIONS)),
			)
			const cut = (value: Recommendations): Recommendations => ({
				...value,
				titles: value.titles.slice(0, count),
			})
			const hit = kept.get(ref)
			if (hit && now() - hit.at < (hit.value.source === "recommender" ? keepMs : standInKeepMs))
				return cut(hit.value)
			let ask = asking.get(ref)
			if (!ask) {
				ask = read(ref, loved)
					.catch((error) => {
						console.error("Start page: reading recommendations failed", error)
						return NONE
					})
					.finally(() => asking.delete(ref))
				asking.set(ref, ask)
			}
			return cut(await ask)
		},
	}
}

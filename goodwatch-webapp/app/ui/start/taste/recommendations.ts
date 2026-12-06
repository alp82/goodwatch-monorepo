// What a guest's loved titles bring on the start page: one read per loved title of
// /api/start/recommendations?loved=<title> (the closest first, without match numbers), kept for the page's life and
// asked once however often it is called. A failed read is tried once more. A loved title that brings nothing is
// answered with none and not kept, so it can be asked again.
//
// Framework-free: what has to be there before a title's recommendations show (their facts, their first posters) is
// handed in, so recommendations.test.ts runs the reads against a mocked `fetch`.
import {
	type RecommendationsResponse,
	type RollTitle,
	type TitleRef,
} from "../../../domain/start-roll/roll.ts"

/** How many recommendations one loved title is read with: enough to choose the sharpest from. */
export const RECOMMENDATIONS_READ = 24
/** ms before a failed read is tried once more. */
const RETRY_MS = 500

async function fetchRecommendations(ref: TitleRef): Promise<Partial<RecommendationsResponse>> {
	const response = await fetch(
		`/api/start/recommendations?loved=${encodeURIComponent(ref)}&count=${RECOMMENDATIONS_READ}`,
	)
	if (!response.ok) throw new Error(`recommendations ${response.status}`)
	return (await response.json()) as Partial<RecommendationsResponse>
}

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface RecommendationReads {
	/** Every loved title's recommendations read so far. */
	known(): ReadonlyMap<TitleRef, readonly RollTitle[]>
	movieSeriesOf(ref: TitleRef): number | undefined
	/** One loved title's recommendations, the closest first. Rejects when the read failed twice. */
	read(ref: TitleRef): Promise<readonly RollTitle[]>
}

export function createRecommendationReads(
	/** What has to be there before the recommendations show; awaited, and its failure is nobody's. */
	prepare: (ref: TitleRef, titles: readonly RollTitle[]) => Promise<unknown>,
): RecommendationReads {
	const known = new Map<TitleRef, readonly RollTitle[]>()
	const series = new Map<TitleRef, number>()
	const asking = new Map<TitleRef, Promise<readonly RollTitle[]>>()
	return {
		known: () => known,
		movieSeriesOf: (ref) => series.get(ref),
		read(ref) {
			const had = known.get(ref)
			if (had) return Promise.resolve(had)
			let ask = asking.get(ref)
			if (!ask) {
				ask = fetchRecommendations(ref)
					.catch(() => later(RETRY_MS).then(() => fetchRecommendations(ref)))
					.then(async (data) => {
						for (const [title, id] of Object.entries(data.movieSeries ?? {})) series.set(title, id)
						const titles = Array.isArray(data.titles) ? data.titles : []
						if (!titles.length) return titles
						await prepare(ref, titles).catch(() => {})
						known.set(ref, titles)
						return titles
					})
					.finally(() => asking.delete(ref))
				asking.set(ref, ask)
			}
			return ask
		},
	}
}

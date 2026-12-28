import { parseEpisodeLink } from "../../domain/episode-link.ts"
import type { FeedbackInput } from "./schema.ts"

type Ref = NonNullable<NonNullable<FeedbackInput["metadata"]>["titleRef"]>
type Details = { name: string; year: number | null }
export type TitleContext = Ref & Partial<Details>
export type TitleLookup = (type: Ref["mediaType"], id: number) => Promise<Details | null>

export async function titleContext(path: string, active: Ref | undefined, lookup: TitleLookup) {
	const [pathname, query] = path.split("?")
	const match = /^\/(movie|show|tv)\/(\d+)(?:-|\/|$)/.exec(pathname)
	const mediaType = active?.mediaType ?? (match?.[1] === "movie" ? "movie" : "show")
	const tmdbId = active?.tmdbId ?? Number(match?.[2])
	if (!Number.isInteger(tmdbId) || tmdbId < 1 || tmdbId > 2147483647) return
	const ref: Ref = { mediaType, tmdbId }
	if (mediaType === "show") {
		if (active?.seasonNumber !== undefined) {
			ref.seasonNumber = active.seasonNumber
			ref.episodeNumber = active.episodeNumber
		} else if (match && match[1] !== "movie" && Number(match[2]) === tmdbId) {
			const params = new URLSearchParams(query)
			const linked = parseEpisodeLink(query ?? "")
			const nested = /\/seasons?\/(\d{1,5})(?:\/episodes?\/(\d{1,5}))?/.exec(pathname)
			const season = linked?.season.toString() ?? nested?.[1] ?? params.get("season")
			const episode = linked?.episode.toString() ?? nested?.[2] ?? params.get("episode")
			if (season && /^\d{1,5}$/.test(season)) {
				ref.seasonNumber = Number(season)
				if (episode && /^\d{1,5}$/.test(episode)) ref.episodeNumber = Number(episode)
			}
		}
	}
	// A removed title or an unavailable catalog must not prevent feedback.
	const details = await lookup(mediaType, tmdbId).catch(() => null)
	return { ...ref, ...details }
}

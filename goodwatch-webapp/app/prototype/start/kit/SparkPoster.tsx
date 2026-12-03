// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The site's own poster card (ui/MovieTvCard.tsx, as the start page's rails and Discover's grid draw it) for a
// spark's title: a real link to the title page, the GoodWatch score pill, the title band, and the standard title
// actions (a panel on hover, the quick view on a touch screen). Every poster of a variant goes through this.
import type { ReactNode } from "react"
import { MovieTvCard } from "~/ui/MovieTvCard"
import type { SizeRule } from "~/utils/tmdb-image"
import { type MatchAt, MatchBadge } from "./recs"
import type { SparkTitle } from "./types"

/** The card's width is its box's: these say how wide that is per viewport, so the right poster file loads. */
export const SPARK_POSTER_SIZES: SizeRule[] = [
	["(min-width: 1024px)", "164px"],
	["(min-width: 640px)", "144px"],
	[null, "124px"],
]

export function SparkPoster({
	title,
	sizes = SPARK_POSTER_SIZES,
	maxWidth = 200,
	priority,
	actions,
	match,
	matchReasons,
	matchAt,
}: {
	title: SparkTitle
	/** The poster's displayed widths (`[media query | null, length][]`), when the box isn't a rail card's. */
	sizes?: SizeRule[]
	/** The widest the poster is drawn, in px. */
	maxWidth?: number
	/** "eager" or "high" for posters on the first screen; lazy otherwise. */
	priority?: "eager" | "high"
	/** `false` leaves the hover actions off (a click still opens the title page). */
	actions?: false
	/** Round 4. With a number (50 to 99, from `useRecs` or `useMatches`), the site's match pill sits on the poster. */
	match?: number | null
	/** Round 4. Fingerprint keys shown as chips when the pill is hovered (`RecTitle.reasons`). */
	matchReasons?: string[]
	/** Round 4. Where the pill sits: "under-score" (default, as on a member's cards), "top-left", "bottom-left", "bottom-right". */
	matchAt?: MatchAt
}): ReactNode {
	const card = (
		<MovieTvCard
			details={{
				tmdb_id: title.tmdb_id,
				title: title.title,
				release_year: title.release_year,
				poster_path: title.poster_path,
				goodwatch_overall_score_normalized_percent: title.score,
			}}
			mediaType={title.media_type}
			discover="none"
			phoneThumbnail
			posterSizes={sizes}
			posterMaxWidth={maxWidth}
			posterPriority={priority}
			{...(actions === false ? { actions: false as const } : {})}
		/>
	)
	// Without a match the card is exactly what it was in rounds 1 to 3.
	if (match === null || match === undefined) return card
	return (
		<div className="sk-match-box">
			{card}
			<MatchBadge match={match} reasons={matchReasons} at={matchAt} />
		</div>
	)
}

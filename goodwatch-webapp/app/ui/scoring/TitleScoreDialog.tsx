import type { ComponentProps } from "react"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import type { Score } from "~/server/scores.server"
import type { ReviewOrigin } from "~/ui/talk/my-review"
import { type ScoredMedia, useScoreAction } from "~/ui/user/actions/ScoreAction"
import ReviewScoreDialog from "./ReviewScoreDialog"

/**
 * Title persistence for the shared dialog; loaded only when an interaction opens it. A member is asked why after a
 * score (ReviewScoreDialog), unless `origin` is null.
 */
export default function TitleScoreDialog({
	media,
	onRated,
	origin = "score",
	together = false,
	startWithWhy = false,
	fixedScore,
	...props
}: {
	media: ScoredMedia
	/** The score was given and the dialog is done with it (after its question, for a member); `before` is the old one. */
	onRated?: (before: Score | null) => void
	/** Where the question is asked, for its telemetry; null asks nothing. */
	origin?: ReviewOrigin | null
	/** Score and the review field on one sheet, with one Done (Watch next's Finished it). */
	together?: boolean
	/** Opened to write: with a score, the review field takes the focus at once. */
	startWithWhy?: boolean
	/**
	 * A score the page gave and saved itself (One at a time, Quick list, Your scores): only asks why, showing it. The
	 * page's own keys change it.
	 */
	fixedScore?: Score
} & Omit<
	ComponentProps<typeof ReviewScoreDialog>,
	"title" | "value" | "busy" | "onRate" | "onClear" | "ask" | "onRated"
>) {
	const held = useUserScore(media.mediaType, media.details.tmdb_id)?.score as Score | undefined
	const { rate, isPending } = useScoreAction(media)
	const mediaType = media.mediaType === "show" ? "show" : "movie"
	return (
		<ReviewScoreDialog
			{...props}
			title={media.details.title}
			value={held ?? null}
			busy={isPending}
			ask={
				origin
					? {
							mediaType,
							tmdbId: media.details.tmdb_id,
							origin,
							together,
							startWithWhy,
							fixedScore,
						}
					: null
			}
			onRate={rate}
			onRated={onRated}
			onClear={() => rate(null)}
		/>
	)
}

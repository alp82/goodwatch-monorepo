import { type ComponentProps, useEffect, useState } from "react"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import type { Score } from "~/server/scores.server"
import type { ReviewOrigin } from "~/ui/talk/my-review"
import type { ScoreWriter } from "~/ui/talk/SayWhy"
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
	scoreGiven = null,
	writer,
	...props
}: {
	media: ScoredMedia
	/** The score was given and the dialog is done with it (after its question, for a member); `before` is the old one. */
	onRated?: (before: Score | null) => void
	/** Where the question is asked, for its telemetry; null asks nothing. */
	origin?: ReviewOrigin | null
	/** Score and Why on one sheet, with one Done (Watch next's Finished it). */
	together?: boolean
	/** Opened to write: the question, or the review already written, open. */
	startWithWhy?: boolean
	/** A score just given elsewhere that the member data may not have yet. */
	scoreGiven?: Score | null
	/**
	 * Changes the score in the host's own way (One at a time, Quick list, Your scores), in place of the title's, so
	 * the host's state, Undo and write lock follow. Without its `clear` there is no Clear here.
	 */
	writer?: ScoreWriter
} & Omit<
	ComponentProps<typeof ReviewScoreDialog>,
	"title" | "value" | "busy" | "onRate" | "onClear" | "ask" | "onRated"
>) {
	const held = useUserScore(media.mediaType, media.details.tmdb_id)?.score as Score | undefined
	// The score given elsewhere shows until the member data has the title's score, and never after a clear.
	const [fallback, setFallback] = useState(scoreGiven)
	useEffect(() => {
		if (held !== undefined) setFallback(null)
	}, [held])
	const { rate, isPending } = useScoreAction(media)
	const mediaType = media.mediaType === "show" ? "show" : "movie"
	const clear = writer ? writer.clear : () => rate(null)
	return (
		<ReviewScoreDialog
			{...props}
			title={media.details.title}
			value={held ?? fallback}
			busy={isPending}
			ask={
				origin
					? {
							mediaType,
							tmdbId: media.details.tmdb_id,
							origin,
							together,
							startWithWhy,
						}
					: null
			}
			onRate={(value) => (writer ? writer.rate(value) : rate(value))}
			onRated={onRated}
			onClear={
				clear
					? () => {
							setFallback(null)
							return clear()
						}
					: undefined
			}
		/>
	)
}

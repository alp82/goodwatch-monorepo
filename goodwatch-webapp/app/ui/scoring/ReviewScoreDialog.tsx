// The score picker (ScoreDialog) that asks a member why. After a score, its next question takes the keys' place:
// "What made it great?", with Skip and Post (WhyStep). On Watch next's Finished it, the score and an optional "Why?"
// share one sheet with one Done (`together`). A review already written shows under the keys, small (ReviewPreview),
// and opens in place; then a new score asks nothing. Guests get the plain picker.
import { type ComponentProps, type ReactNode, useState } from "react"
import type { Score } from "~/server/scores.server"
import { TALK_PILL } from "~/ui/talk/Composer"
import { type ReviewOrigin, reviewPromptSkipped, useMyReview } from "~/ui/talk/my-review"
import { ReviewPreview, WhyField, WhyStep } from "~/ui/talk/ReviewWords"
import { useUser } from "~/utils/auth"
import ScoreDialog from "./ScoreDialog"

export interface AskWhy {
	mediaType: "movie" | "show"
	tmdbId: number
	origin: ReviewOrigin
	/** Score and an optional Why on one sheet with one Done (Finished it), instead of asking after the score. */
	together?: boolean
	/** Opened to write (Say why, Write a review): the question at once, or the review already written, open. */
	startWithWhy?: boolean
}

type DialogProps = ComponentProps<typeof ScoreDialog>

export default function ReviewScoreDialog({
	open,
	...props
}: Omit<DialogProps, "onRate"> & {
	/** What to ask; null asks nothing. */
	ask: AskWhy | null
	/** Saves the score; false when it wasn't sent (a guest at the limit). */
	onRate: (score: Score) => boolean | void
	/**
	 * The score was given and the picker is done with it: at once, or after its question is answered or skipped.
	 * `before` is the score it had. Without it the picker closes.
	 */
	onRated?: (before: Score | null) => void
}) {
	if (!open) return null
	// A fresh question each time it opens.
	return <Asking {...props} />
}

function Asking({
	ask,
	value,
	onRate,
	onRated,
	onClear,
	onClose,
	step,
	footer,
	aside,
	...props
}: Omit<ComponentProps<typeof ReviewScoreDialog>, "open">) {
	const { user } = useUser()
	const member = Boolean(user?.id) && ask != null
	const mine = useMyReview(ask?.mediaType ?? "movie", ask?.tmdbId ?? 0, member)
	const review = mine.data ?? null
	const known = !member || mine.isSuccess || mine.isError
	const [phase, setPhase] = useState<"keys" | "why">(ask?.startWithWhy ? "why" : "keys")
	const [expanded, setExpanded] = useState(Boolean(ask?.startWithWhy))
	/** The score given in this picker, until the member data has it. */
	const [given, setGiven] = useState<Score | null>(null)
	/** A score was given here and its question is up: answering it finishes the score. `before` is the score it had. */
	const [ratedHere, setRatedHere] = useState<{ before: Score | null } | null>(null)
	const score = value ?? given

	const finish = () => {
		setPhase("keys")
		if (!ratedHere) return onClose()
		if (onRated) onRated(ratedHere.before)
		else onClose()
	}

	let whyStep: ReactNode
	let words: ReactNode = null
	if (member && ask && !step) {
		const title = { mediaType: ask.mediaType, tmdbId: ask.tmdbId }
		if (phase === "why" && score != null && !known)
			// Opened to write: the question waits for the review already written, if any.
			whyStep = <div aria-busy className="h-56" />
		else if (phase === "why" && score != null && !review)
			whyStep = (
				<WhyStep
					title={title}
					score={score}
					review={null}
					origin={ask.origin}
					onChangeScore={() => setPhase("keys")}
					onDone={finish}
					onSkip={() => {
						reviewPromptSkipped(ask.mediaType, ask.tmdbId, ask.origin, score)
						finish()
					}}
				/>
			)
		if (review)
			words = (
				<div className="mt-4">
					<ReviewPreview
						title={title}
						score={score}
						review={review}
						origin={ask.origin}
						open={expanded}
						mode={ask.together ? "done" : "post"}
						onOpen={() => setExpanded(true)}
						onFold={() => setExpanded(false)}
						onSaved={onClose}
					/>
					{ask.together && !expanded && (
						<div className="mt-3 flex justify-end">
							<button type="button" onClick={onClose} className={TALK_PILL}>
								Done
							</button>
						</div>
					)}
				</div>
			)
		else if (ask.together && known)
			words = (
				<div className="mt-4 border-t border-white/10 pt-4">
					<WhyField
						title={title}
						score={score}
						review={null}
						origin={ask.origin}
						mode="done"
						question={
							<>
								Why? <span className="font-normal text-gray-400">Optional</span>
							</>
						}
						onDone={onClose}
					/>
				</div>
			)
	}

	return (
		<ScoreDialog
			{...props}
			open
			value={score}
			onClose={onClose}
			onClear={() => {
				setGiven(null)
				onClear()
			}}
			aside={whyStep ? undefined : aside}
			step={step ?? whyStep}
			footer={
				words || footer ? (
					<>
						{words}
						{footer}
					</>
				) : undefined
			}
			onRate={(next) => {
				const before = value
				if (onRate(next) === false) return
				setGiven(next)
				// A first review is asked for after the score; with one written, a new score asks nothing.
				if (member && ask && !ask.together && known && !review) {
					setRatedHere({ before })
					setPhase("why")
				} else if (onRated) onRated(before)
				else onClose()
			}}
		/>
	)
}

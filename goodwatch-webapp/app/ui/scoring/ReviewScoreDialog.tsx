// The score picker (ScoreDialog) that asks a member why. After a score, its next question takes the keys' place:
// "What made it great?", with Skip and Post (WhyStep). On Watch next's Finished it, the score and an optional "Why?"
// share one sheet with one Done (`together`). A review already written shows under the keys, small (ReviewPreview),
// and opens in place; then a new score asks nothing. Guests get the plain picker.
//
// The score is saved at once. While the member's review is still read, the question waits for it, and a review
// already written then ends it; a read that failed says so with Try again, never a blank field that could overwrite
// the review. The words being written outlast Change score. The decisions are in review-ask.ts.
//
// Pages that score many titles (One at a time, Quick list, Your scores) have their own keys: their picker opens at the
// question with the score shown as given (`fixedScore`), with no keys, Change score or Clear.
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react"
import type { Score } from "~/server/scores.server"
import { TALK_PILL } from "~/ui/talk/Composer"
import { type ReviewOrigin, reviewPromptSkipped, useMyReview } from "~/ui/talk/my-review"
import type { ReviewDraft } from "~/ui/talk/review-draft"
import { ReviewLookupFailed, ReviewPreview, WhyField, WhyStep } from "~/ui/talk/ReviewWords"
import { useUser } from "~/utils/auth"
import {
	type ReviewLookup,
	type ScoreSave,
	afterScore,
	keepBefore,
	onReviewRead,
} from "./review-ask"
import ScoreDialog from "./ScoreDialog"

export interface AskWhy {
	mediaType: "movie" | "show"
	tmdbId: number
	origin: ReviewOrigin
	/** Score and an optional Why on one sheet with one Done (Finished it), instead of asking after the score. */
	together?: boolean
	/** Opened to write (Say why, Write a review): the question at once, or the review already written, open. */
	startWithWhy?: boolean
	/** The page's score, saved by the page: shown, never changed or cleared here. Opens at the question. */
	fixedScore?: Score
}

type DialogProps = ComponentProps<typeof ScoreDialog>

/** A score's save as a host reports it: false when nothing was sent, else the save, rejecting when it isn't saved. */
export type ScoreSent = false | Promise<unknown>

export default function ReviewScoreDialog({
	open,
	...props
}: Omit<DialogProps, "onRate" | "onClear"> & {
	/** What to ask; null asks nothing. */
	ask: AskWhy | null
	/** Saves the score; false when it wasn't sent (a guest at the limit), else the save. */
	onRate: (score: Score) => ScoreSent
	/** Takes the score back; where it answers with the save, a rejection shows the score again. */
	onClear: () => ScoreSent | void
	/**
	 * The score was given and the picker is done with it: at once, or after its question is answered or skipped.
	 * `before` is the score the title had before this picker changed it. Without it the picker closes.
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
	const lookup: ReviewLookup =
		!member || mine.isSuccess ? "loaded" : mine.isError ? "failed" : "pending"
	const fixed = member ? (ask?.fixedScore ?? null) : null
	const startWithWhy = Boolean(ask?.startWithWhy) || fixed != null
	const [phase, setPhase] = useState<"keys" | "why">(startWithWhy ? "why" : "keys")
	const [expanded, setExpanded] = useState(startWithWhy)
	/** The score given in this picker, until the member data has it; gone when its save fails. */
	const [given, setGiven] = useState<Score | null>(null)
	/** The save of the latest score given here. */
	const [save, setSave] = useState<ScoreSave | null>(null)
	const sends = useRef(0)
	/** A score was given here and its question is up: answering it finishes the score. `before`: the title's score before. */
	const [ratedHere, setRatedHere] = useState<{ before: Score | null } | null>(null)
	/** The title's score before this picker first changed it, kept across changes. */
	const kept = useRef<{ before: Score | null } | null>(null)
	/** The words written so far: they outlast Change score. */
	const [draft, setDraft] = useState<ReviewDraft>({ text: "", spoiler: false })
	const score = value ?? given

	const finish = () => {
		setPhase("keys")
		if (!ratedHere) return onClose()
		if (onRated) onRated(ratedHere.before)
		else onClose()
	}

	// The question waits on the review read; a review already written ends it (or opens, when opened to write).
	const settles = onReviewRead({
		waiting: phase === "why" && (ratedHere != null || startWithWhy),
		startWithWhy,
		lookup,
		hasReview: review != null,
	})
	const finishNow = useRef(finish)
	finishNow.current = finish
	useEffect(() => {
		if (settles === "done") finishNow.current()
		else if (settles === "open") {
			setPhase("keys")
			setExpanded(true)
		}
	}, [settles])

	/** Sends a score and follows its save: on failure the score given here goes, and the question says so. */
	const send = (next: Score) => {
		const sent = onRate(next)
		if (sent === false) return false
		const n = ++sends.current
		setGiven(next)
		setSave({ score: next, status: "saving" })
		sent.then(
			() => {
				if (sends.current === n) setSave({ score: next, status: "saved" })
			},
			() => {
				if (sends.current !== n) return
				setGiven(null)
				setSave({ score: next, status: "failed" })
			},
		)
		return true
	}

	const retryLookup = () => void mine.refetch()
	const lookupFailed = (onSkip?: () => void) => (
		<ReviewLookupFailed retrying={mine.isFetching} onRetry={retryLookup} onSkip={onSkip} />
	)

	let whyStep: ReactNode
	let words: ReactNode = null
	const lookupLine =
		lookup === "pending"
			? ({ state: "pending" } as const)
			: lookup === "failed"
				? ({ state: "failed", retrying: mine.isFetching, retry: retryLookup } as const)
				: undefined
	if (fixed != null && ask && !step) {
		// The page's score, as it is: only the question, or the review already written, open.
		const title = { mediaType: ask.mediaType, tmdbId: ask.tmdbId }
		whyStep = (
			<WhyStep
				title={title}
				score={fixed}
				save={null}
				review={null}
				origin={ask.origin}
				onDone={onClose}
				onSkip={() => {
					reviewPromptSkipped(ask.mediaType, ask.tmdbId, ask.origin, fixed)
					onClose()
				}}
				draft={draft}
				onDraft={setDraft}
				lookup={lookupLine}
			>
				{review && (
					<ReviewPreview
						title={title}
						score={fixed}
						review={review}
						origin={ask.origin}
						open={expanded}
						onOpen={() => setExpanded(true)}
						onFold={() => setExpanded(false)}
						onSaved={onClose}
					/>
				)}
			</WhyStep>
		)
	} else if (member && ask && !step) {
		const title = { mediaType: ask.mediaType, tmdbId: ask.tmdbId }
		// The score as given here (also when its save failed, which the question says), else the title's.
		const shown = save?.score ?? score
		if (phase === "why" && shown != null && !review) {
			const skip = () => {
				reviewPromptSkipped(ask.mediaType, ask.tmdbId, ask.origin, shown)
				finish()
			}
			whyStep = (
				<WhyStep
					title={title}
					score={shown}
					save={save}
					review={null}
					origin={ask.origin}
					onChangeScore={() => setPhase("keys")}
					onRetry={() => send(shown)}
					onDone={finish}
					onSkip={skip}
					draft={draft}
					onDraft={setDraft}
					lookup={lookupLine}
				/>
			)
		}
		const unsaved =
			save?.status === "failed" ? (
				<output className="mt-3 flex items-center gap-2 text-sm text-red-300">
					Your {save.score} didn't save.
					<button
						type="button"
						onClick={() => send(save.score)}
						className="cursor-pointer font-semibold text-amber-300 underline underline-offset-2"
					>
						Try again
					</button>
				</output>
			) : null
		if (review)
			words = (
				<div className="mt-4">
					{unsaved}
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
		else if (ask.together)
			words = (
				<div className="mt-4 border-t border-white/10 pt-4">
					{unsaved}
					{lookup === "loaded" ? (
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
							draft={draft}
							onDraft={setDraft}
						/>
					) : lookup === "failed" ? (
						lookupFailed()
					) : null}
				</div>
			)
		else if (unsaved) words = unsaved
	}

	return (
		<ScoreDialog
			{...props}
			open
			value={score}
			onClose={onClose}
			onClear={() => {
				// A save still on its way for an earlier score no longer speaks for the picker.
				const n = ++sends.current
				const was = { given, save }
				setGiven(null)
				setSave(null)
				const sent = onClear()
				// Not cleared: the picker shows the score as it was, unless another score came since.
				if (sent instanceof Promise)
					sent.catch(() => {
						if (sends.current !== n) return
						setGiven(was.given)
						setSave(was.save)
					})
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
				const first = keepBefore(kept.current, value)
				if (!send(next)) return
				kept.current = first
				const { before } = first
				// A first review is asked for after the score; with one written, a new score asks nothing. While the
				// review is still read, the question waits for it (above).
				const then = afterScore({
					asks: member,
					together: Boolean(ask?.together),
					lookup,
					hasReview: review != null,
				})
				if (then === "ask") {
					setRatedHere({ before })
					setPhase("why")
				} else if (onRated) onRated(before)
				else onClose()
			}}
		/>
	)
}

// The score picker (ScoreDialog) with a member's review: the keys on top and Talk's review field always open under
// them (WhyField), with the review already written in it. Over the field, "What made it great?" once there is a score,
// else "Your review": the review can be saved without a score. A first score asks its question there and moves the
// focus to the field; the words already typed stay. On Watch next's Finished it the field has one Done (`together`).
// Delete review and Clear score (when there is a review) ask first. Guests get the plain picker.
//
// The score is saved at once. While the member's review is still read, the field waits for it; a read that failed
// says so with Try again, never a blank field that could overwrite the review. The decisions are in review-ask.ts.
//
// Pages that score many titles (One at a time, Quick list, Your scores) have their own keys: their picker opens at the
// question with the score shown as given (`fixedScore`), with no keys or Clear.
import { type ComponentProps, type ReactNode, useRef, useState } from "react"
import type { Score } from "~/server/scores.server"
import { Confirm } from "~/ui/talk/Confirm"
import { type ReviewOrigin, reviewPromptSkipped, useMyReview } from "~/ui/talk/my-review"
import type { ReviewDraft } from "~/ui/talk/review-draft"
import { readReviewDraft } from "~/ui/talk/review-draft-store"
import { ReviewLookupFailed, WhyField, WhyStep, reviewHeading } from "~/ui/talk/ReviewWords"
import { useUser } from "~/utils/auth"
import { type ReviewLookup, type ScoreSave, afterScore, clearAsks, keepBefore } from "./review-ask"
import ScoreDialog from "./ScoreDialog"

export interface AskWhy {
	mediaType: "movie" | "show"
	tmdbId: number
	origin: ReviewOrigin
	/** Score and the review field on one sheet with one Done (Finished it), instead of asking after the score. */
	together?: boolean
	/** Opened to write (Write a review, the hero's Review it): with a score, the field takes the focus at once. */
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
	/** The host asks before Clear score itself (SeenScore's NotSeenConfirm): the picker doesn't ask again. */
	clearConfirmed?: boolean
	/** Words a host kept from an earlier opening (SeenScore's Change date): the field starts with them. */
	keptDraft?: ReviewDraft | null
	/** Hears the words as they are written, so a host can keep them past the picker. */
	onDraft?: (draft: ReviewDraft) => void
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
	clearConfirmed = false,
	keptDraft = null,
	onDraft,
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
	/** The score given in this picker, until the member data has it; gone when its save fails. */
	const [given, setGiven] = useState<Score | null>(null)
	/** The save of the latest score given here. */
	const [save, setSave] = useState<ScoreSave | null>(null)
	const sends = useRef(0)
	/** A score was given here: the picker finishes it once the member is done with the field. `before`: the title's score before. */
	const [ratedHere, setRatedHere] = useState<{ before: Score | null } | null>(null)
	/** The title's score before this picker first changed it, kept across changes. */
	const kept = useRef<{ before: Score | null } | null>(null)
	/** The words written so far; until the member types, the ones left unsaved earlier, else the review. */
	const [draft, keepDraft] = useState<ReviewDraft | null>(keptDraft)
	const setDraft = (next: ReviewDraft) => {
		keepDraft(next)
		onDraft?.(next)
	}
	const words = draft ??
		(mine.isSuccess && ask ? readReviewDraft(user?.id, ask, review) : null) ?? {
			text: review?.text ?? "",
			spoiler: review?.spoiler ?? false,
		}
	/** Moves the focus to the field: at once when opened to write a title with a score, then after a first score. */
	const [focus, setFocus] = useState(ask?.startWithWhy && value != null ? 1 : 0)
	const [confirmingClear, setConfirmingClear] = useState(false)
	const score = value ?? given

	const finish = () => {
		if (!ratedHere) return onClose()
		if (onRated) onRated(ratedHere.before)
		else onClose()
	}

	/** Sends a score and follows its save: on failure the score given here goes, and the picker says so. */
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

	const clear = () => {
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
	}

	const retryLookup = () => void mine.refetch()
	const lookupLine =
		lookup === "pending"
			? ({ state: "pending" } as const)
			: lookup === "failed"
				? ({ state: "failed", retrying: mine.isFetching, retry: retryLookup } as const)
				: undefined

	let whyStep: ReactNode
	let field: ReactNode = null
	if (fixed != null && ask && !step) {
		// The page's score, as it is: the question, with the review already written in the field.
		whyStep = (
			<WhyStep
				title={{ mediaType: ask.mediaType, tmdbId: ask.tmdbId }}
				score={fixed}
				review={review}
				origin={ask.origin}
				onDone={onClose}
				onSkip={() => {
					if (!review) reviewPromptSkipped(ask.mediaType, ask.tmdbId, ask.origin, fixed)
					onClose()
				}}
				draft={words}
				onDraft={setDraft}
				lookup={lookupLine}
			/>
		)
	} else if (member && ask && !step) {
		/** A score was given here and its question is up: no review was written yet. */
		const asked = ratedHere != null && !review
		const skip = () => {
			if (asked) reviewPromptSkipped(ask.mediaType, ask.tmdbId, ask.origin, score)
			finish()
		}
		field = (
			<div className="mt-4 border-t border-white/10 pt-4" data-review-field>
				{save?.status === "failed" && (
					<output className="mb-3 flex items-center gap-2 text-sm text-red-300">
						Your {save.score} didn't save.
						<button
							type="button"
							onClick={() => send(save.score)}
							className="cursor-pointer font-semibold text-amber-300 underline underline-offset-2"
						>
							Try again
						</button>
					</output>
				)}
				{lookup === "loaded" ? (
					<WhyField
						title={{ mediaType: ask.mediaType, tmdbId: ask.tmdbId }}
						score={score}
						review={review}
						origin={ask.origin}
						mode={ask.together ? "done" : "post"}
						question={reviewHeading(score)}
						quietLabel={ask.together ? undefined : asked ? "Skip" : "Close"}
						onQuiet={ask.together ? undefined : skip}
						onDone={finish}
						focus={focus}
						draft={words}
						onDraft={setDraft}
					/>
				) : lookup === "failed" ? (
					<ReviewLookupFailed
						retrying={mine.isFetching}
						onRetry={retryLookup}
						onSkip={ratedHere ? skip : undefined}
					/>
				) : (
					<div aria-busy className="h-40" />
				)}
			</div>
		)
	}

	return (
		<>
			<ScoreDialog
				{...props}
				open
				value={score}
				onClose={onClose}
				onClear={() => {
					if (
						member &&
						clearAsks({
							hasScore: score != null,
							lookup,
							hasReview: review != null,
							hostAsks: clearConfirmed,
						})
					)
						setConfirmingClear(true)
					else clear()
				}}
				aside={whyStep ? undefined : aside}
				step={step ?? whyStep}
				footer={
					field || footer ? (
						<>
							{field}
							{footer}
						</>
					) : undefined
				}
				onRate={(next) => {
					const first = keepBefore(kept.current, value)
					if (!send(next)) return
					kept.current = first
					const then = afterScore({
						asks: member && fixed == null,
						together: Boolean(ask?.together),
						lookup,
						hasReview: review != null,
					})
					if (then === "done") {
						if (onRated) onRated(first.before)
						else onClose()
						return
					}
					setRatedHere({ before: first.before })
					// The question is asked over the field: the answer goes there. A review already written keeps the keys.
					if (then === "ask") setFocus((n) => n + 1)
				}}
			/>
			{confirmingClear && (
				<Confirm
					title="Clear your score?"
					body={
						lookup === "loaded"
							? "Your review stays, without a score."
							: "A review you wrote stays, without a score."
					}
					action="Clear"
					close={() => setConfirmingClear(false)}
					run={async () => clear()}
				/>
			)}
		</>
	)
}

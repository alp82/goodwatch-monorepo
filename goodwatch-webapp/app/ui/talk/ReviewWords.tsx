// A member's words on a title, wherever a score is given: Talk's review field with a question over it (WhyField), open
// under the score picker's keys and filled with the review already written; the question with the score shown as a
// page gave it (WhyStep); and, in Talk, a review already written, small (ReviewPreview), which opens into the field in
// place. Five words or more go on Talk; one to four stay a note only the writer sees (my-review.ts). A review already
// written can be deleted from the field, after a confirmation.
import { PencilSquareIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { MIN_WORDS, countWords } from "~/domain/talk"
import type { Score } from "~/server/scores.server"
import { focusInView } from "~/ui/community/FollowGate"
import { useUser } from "~/utils/auth"
import { scoreLabels, selectedScoreStyle } from "~/utils/ratings"
import {
	OutcomeLine,
	SpoilerToggle,
	TALK_FIELD,
	TALK_PILL,
	TALK_QUIET,
	answerOutcome,
	useGate,
} from "./Composer"
import { Confirm } from "./Confirm"
import {
	type MyReview,
	type ReviewDestination,
	type ReviewOrigin,
	destinationOf,
	useSaveReview,
} from "./my-review"
import { type ReviewDraft, draftAfterDelete, unchangedReview } from "./review-draft"
import { readReviewDraft, writeReviewDraft } from "./review-draft-store"
import { when } from "./talk-api"

/** The question in the score's own word: "What made it great?", "What made it a masterpiece?". */
export const whyQuestion = (score: Score) =>
	score === 10 ? "What made it a masterpiece?" : `What made it ${scoreLabels[score].toLowerCase()}?`

/** Over the field: the question once there is a score, else just what the field is. */
export const reviewHeading = (score: Score | null) =>
	score == null ? "Your review" : whyQuestion(score)

const placeholderFor = (score: Score | null) =>
	score == null
		? "A few words on why"
		: score >= 7
			? "The part that stayed with you"
			: score >= 5
				? "What worked, and what didn't"
				: "Where it lost you"

/** Who sees the review now. */
const SEEN_BY: Record<MyReview["state"], string> = {
	live: "On Talk",
	pending: "On its way to Talk",
	private: "Only you see this",
	held: "Only you see this for now",
	hidden: "Hidden from Talk",
}

/** The score on its color, as the Seen | score control's face draws it. */
export function ScoreSquare({ score, small = false }: { score: Score; small?: boolean }) {
	return (
		<span
			className={`flex shrink-0 items-center justify-center font-black tabular-nums ${small ? "h-7 w-7 rounded-md text-sm" : "h-9 w-9 rounded-lg text-lg"}`}
			style={selectedScoreStyle(score)}
		>
			{score}
		</span>
	)
}

function statusLine(to: ReviewDestination, n: number, had: MyReview | null) {
	if (to === "none")
		return had
			? "Add a few words to update it."
			: `${MIN_WORDS} words or more go on Talk as your review.`
	if (to === "private") {
		const more = MIN_WORDS - n
		return `Only you see this. ${more} more ${more === 1 ? "word" : "words"} to post it on Talk.`
	}
	return had && had.state !== "private"
		? "Updates your review on Talk."
		: "Goes on Talk as your review."
}

export interface ReviewTitle {
	mediaType: "movie" | "show"
	tmdbId: number
}

/**
 * Talk's review field with a question over it. "post": Post (or Save for me, or Update) and a quiet button beside it
 * (Skip, Cancel). "done": one Done that keeps whatever is written (Watch next's Finished it).
 */
export function WhyField({
	title,
	score,
	review,
	origin,
	mode,
	question,
	quietLabel,
	onQuiet,
	onDone,
	focus = 0,
	draft: kept,
	onDraft,
}: {
	title: ReviewTitle
	score: Score | null
	review: MyReview | null
	origin: ReviewOrigin
	mode: "post" | "done"
	question?: ReactNode
	/** The button beside Post: Skip or Cancel. */
	quietLabel?: string
	onQuiet?: () => void
	/** The words are saved, or there was nothing to save. */
	onDone: () => void
	/** The field takes the focus when this changes to more than 0: on open, or once a score asks its question. */
	focus?: number
	/** The words kept by the host, so they outlast this field (with `onDraft`); else the field keeps its own. */
	draft?: ReviewDraft
	onDraft?: (draft: ReviewDraft) => void
}) {
	const save = useSaveReview(title.mediaType, title.tmdbId)
	const userId = useUser().user?.id
	const [own, setOwn] = useState<ReviewDraft>(
		() =>
			kept ??
			readReviewDraft(userId, title, review) ?? {
				text: review?.text ?? "",
				spoiler: review?.spoiler ?? false,
			},
	)
	const draft = kept && onDraft ? kept : own
	const setDraft = (next: ReviewDraft) => {
		setOwn(next)
		writeReviewDraft(userId, title, next, review)
		onDraft?.(next)
	}
	const { text, spoiler } = draft
	/** The words as they are now, for a delete that answers after the member typed on. */
	const latest = useRef(draft)
	latest.current = draft
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<ReturnType<typeof answerOutcome>>(null)
	const [deleting, setDeleting] = useState(false)
	const gate = useGate()
	const id = useId()
	const field = useRef<HTMLTextAreaElement>(null)
	// The question was just asked: the field is the answer. After the frame, once the dialog has taken the focus.
	useEffect(() => {
		if (!focus) return
		const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
		return () => cancelAnimationFrame(frame)
	}, [focus])
	// The gate's notice closed: back to the words, in view.
	const gateShown = useRef(gate.shown)
	useEffect(() => {
		if (gateShown.current && !gate.shown) focusInView(field.current)
		gateShown.current = gate.shown
	}, [gate.shown])

	const n = countWords(text)
	const to = destinationOf(text)
	// Only Post publishes an unchanged private note; Done keeps it as it is.
	const unchanged = unchangedReview(review, draft, mode === "post")
	const label =
		mode === "done"
			? "Done"
			: to === "private"
				? "Save for me"
				: review && review.state !== "private"
					? "Update"
					: "Post"
	// Nothing to post yet; a review already written isn't taken down from here.
	const disabled = busy || (mode === "post" && to === "none")

	// Deleting is saving no words: the server takes the review down (Talk's store, saveReview).
	const remove = async () => {
		setOutcome(null)
		const deleted = latest.current
		try {
			const answer = await save("", false, { origin, score })
			if (!answer.ok) return setOutcome(answerOutcome(answer, "review"))
			setDraft(draftAfterDelete(latest.current, deleted))
			setOutcome({ tone: "done", text: "Review deleted." })
			field.current?.focus({ preventScroll: true })
		} catch {
			setOutcome({ tone: "error", text: "The review wasn't deleted. Try again." })
		}
	}

	const submit = async () => {
		if (disabled) return
		if (unchanged || to === "none") return onDone()
		setBusy(true)
		setOutcome(null)
		try {
			const answer = await save(text, spoiler, { origin, score })
			if (gate.check(answer)) return
			if (!answer.ok) return setOutcome(answerOutcome(answer, "review"))
			onDone()
		} catch {
			setOutcome({ tone: "error", text: "The review didn't save. Try again." })
		} finally {
			setBusy(false)
		}
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault()
				void submit()
			}}
		>
			{question && (
				<label htmlFor={id} className="mb-2 block text-base font-bold text-white md:text-lg">
					{question}
				</label>
			)}
			<textarea
				id={id}
				ref={field}
				value={text}
				disabled={busy}
				onChange={(e) => {
					setDraft({ text: e.target.value, spoiler })
					if (outcome?.tone === "error") setOutcome(null)
				}}
				onKeyDown={(e) => {
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
						e.preventDefault()
						void submit()
					}
				}}
				rows={text.length > 90 ? 4 : 3}
				maxLength={2000}
				placeholder={placeholderFor(score)}
				aria-label={question ? undefined : "Why"}
				className={TALK_FIELD}
			/>
			<div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
				<p aria-live="polite" className={to === "private" ? "text-amber-200/90" : "text-gray-500"}>
					{statusLine(to, n, review)}
				</p>
				{review && (
					<button
						type="button"
						data-delete-review
						disabled={busy}
						onClick={() => setDeleting(true)}
						className="-my-1 shrink-0 cursor-pointer rounded px-1.5 py-1 font-semibold text-red-300 hover:bg-white/10 hover:text-red-200 disabled:cursor-wait disabled:opacity-50"
					>
						Delete review
					</button>
				)}
			</div>
			<div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
				<SpoilerToggle on={spoiler} onChange={(on) => setDraft({ text, spoiler: on })} />
				<div className="ml-auto flex items-center gap-1">
					{onQuiet && quietLabel && (
						<button type="button" disabled={busy} onClick={onQuiet} className={TALK_QUIET}>
							{quietLabel}
						</button>
					)}
					<button type="submit" disabled={disabled} className={TALK_PILL}>
						{busy ? "Saving…" : label}
					</button>
				</div>
			</div>
			<OutcomeLine outcome={outcome} />
			{/* In place: this field is always inside a dialog or a sheet, which a dialog of its own would open under. */}
			{gate.notice}
			{deleting && (
				<Confirm
					title="Delete your review?"
					body={`${review?.state === "private" ? "Your note goes." : "It leaves Talk and your profile."}${score == null ? "" : " Your score stays."}`}
					action="Delete"
					busyAction="Deleting…"
					close={() => setDeleting(false)}
					run={remove}
				/>
			)}
		</form>
	)
}

/**
 * The question with the score as a page gave it (One at a time, Quick list, Your scores have keys of their own): the
 * score, then "What made it great?" and the field, with the review already written in it. Skip is one press: the
 * score stays saved whatever happens here.
 */
export function WhyStep({
	title,
	score,
	review,
	origin,
	onDone,
	onSkip,
	draft,
	onDraft,
	lookup,
}: {
	title: ReviewTitle
	score: Score
	review: MyReview | null
	origin: ReviewOrigin
	onDone: () => void
	onSkip: () => void
	draft: ReviewDraft
	onDraft: (draft: ReviewDraft) => void
	/** The member's review is still read (the field waits), or the read failed (the field would be blank over it). */
	lookup?: { state: "pending" } | { state: "failed"; retrying: boolean; retry: () => void }
}) {
	return (
		<div className="score-ack-enter">
			<div className="mb-4 flex items-center gap-3">
				<ScoreSquare score={score} />
				<div className="min-w-0 flex-1 leading-tight">
					<p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400">
						Your score
					</p>
					<p className="truncate text-sm font-bold text-white">{scoreLabels[score]}</p>
				</div>
			</div>
			{lookup?.state === "pending" ? (
				<div aria-busy className="h-40" />
			) : lookup?.state === "failed" ? (
				<ReviewLookupFailed retrying={lookup.retrying} onRetry={lookup.retry} onSkip={onSkip} />
			) : (
				<WhyField
					title={title}
					score={score}
					review={review}
					origin={origin}
					mode="post"
					question={whyQuestion(score)}
					quietLabel="Skip"
					onQuiet={onSkip}
					onDone={onDone}
					focus={1}
					draft={draft}
					onDraft={onDraft}
				/>
			)}
		</div>
	)
}

/**
 * The member's review couldn't be read: a blank field could overwrite one already written, so this says so and reads
 * it again on Try again. `onSkip` leaves the question (the score stays).
 */
export function ReviewLookupFailed({
	retrying,
	onRetry,
	onSkip,
}: {
	retrying: boolean
	onRetry: () => void
	onSkip?: () => void
}) {
	return (
		<output
			data-review-lookup-failed
			className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-white/[0.04] px-3 py-2.5 text-sm text-gray-300 ring-1 ring-inset ring-white/10"
		>
			<span>Couldn't load your review.</span>
			<span className="ml-auto flex items-center gap-1">
				{onSkip && (
					<button type="button" onClick={onSkip} className={TALK_QUIET}>
						Skip
					</button>
				)}
				<button
					type="button"
					disabled={retrying}
					onClick={onRetry}
					className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-amber-300 hover:bg-white/10 disabled:cursor-wait disabled:opacity-60"
				>
					{retrying ? "Trying…" : "Try again"}
				</button>
			</span>
		</output>
	)
}

/** An open or closed layer of ReviewPreview: its measured height by the grid-rows trick, with a fade. */
const fold = (shown: boolean) =>
	`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`

/**
 * Talk's own: a review already written, small: when, who sees it, and two lines of it. Pressing it opens the field in
 * its place with the words in it; Cancel folds it back. (The score picker shows the field open instead.)
 */
export function ReviewPreview({
	title,
	score,
	review,
	origin,
	open,
	onOpen,
	onFold,
	onSaved,
	lead,
}: {
	title: ReviewTitle
	score: Score | null
	review: MyReview
	origin: ReviewOrigin
	open: boolean
	onOpen: () => void
	onFold: () => void
	/** After Update. */
	onSaved: () => void
	/** Before the label: the score, where nothing beside it shows it. */
	lead?: ReactNode
}) {
	// The field stays after folding so the fold can play; a fresh one with the saved words each time it opens.
	const [opened, setOpened] = useState(open ? 1 : 0)
	const userId = useUser().user?.id
	const preview = useRef<HTMLButtonElement>(null)
	const box = useRef<HTMLDivElement>(null)
	const wasOpen = useRef(open)
	useEffect(() => {
		if (open) setOpened((n) => n + 1)
		// Folded (Cancel, or saved in place): the focus was in the field, now inert, so it goes back to the preview.
		else if (wasOpen.current) {
			const at = document.activeElement
			if (!at || at === document.body || box.current?.contains(at))
				preview.current?.focus({ preventScroll: true })
		}
		wasOpen.current = open
	}, [open])
	return (
		<div ref={box} data-review-preview={open ? "open" : "closed"}>
			<div className={fold(!open)} {...(open ? { inert: "" } : {})}>
				<div className="min-h-0 overflow-hidden">
					<button
						ref={preview}
						type="button"
						onClick={onOpen}
						aria-expanded={open}
						className="block w-full cursor-pointer rounded-xl bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.07]"
					>
						<span className="flex items-center gap-2 text-xs text-gray-400">
							{lead}
							<span className="min-w-0 truncate">
								<span className="font-semibold text-white">Your review</span> ·{" "}
								{when(review.updatedAt)} · {SEEN_BY[review.state]}
							</span>
							<span className="ml-auto inline-flex shrink-0 items-center gap-1 font-semibold text-amber-300">
								<PencilSquareIcon className="h-3.5 w-3.5" aria-hidden /> Edit
							</span>
						</span>
						<span className="mt-1 line-clamp-2 text-sm leading-snug text-gray-200">
							{review.text}
						</span>
					</button>
				</div>
			</div>
			<div className={fold(open)} {...(open ? {} : { inert: "" })}>
				<div className="min-h-0 overflow-hidden p-px">
					{opened > 0 && (
						<WhyField
							key={opened}
							title={title}
							score={score}
							review={review}
							origin={origin}
							mode="post"
							question="Your review"
							quietLabel="Cancel"
							onQuiet={() => {
								// Cancel drops the edit; closing any other way keeps it.
								writeReviewDraft(userId, title, null)
								onFold()
							}}
							onDone={onSaved}
							focus={1}
						/>
					)}
				</div>
			</div>
		</div>
	)
}

// A member's words on a title, wherever a score is given: the question after a score (WhyStep), Talk's review field
// with the question over it (WhyField), and a review already written, small (ReviewPreview), which opens into the
// field in place. Five words or more go on Talk; one to four stay a note only the writer sees (my-review.ts).
import { PencilSquareIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { MIN_WORDS, countWords } from "~/domain/talk"
import type { Score } from "~/server/scores.server"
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
import {
	type MyReview,
	type ReviewDestination,
	type ReviewOrigin,
	destinationOf,
	useSaveReview,
} from "./my-review"
import { when } from "./talk-api"

/** The question in the score's own word: "What made it great?", "What made it a masterpiece?". */
export const whyQuestion = (score: Score) =>
	score === 10 ? "What made it a masterpiece?" : `What made it ${scoreLabels[score].toLowerCase()}?`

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
	focusOnOpen = false,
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
	focusOnOpen?: boolean
}) {
	const save = useSaveReview(title.mediaType, title.tmdbId)
	const [text, setText] = useState(review?.text ?? "")
	const [spoiler, setSpoiler] = useState(review?.spoiler ?? false)
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<ReturnType<typeof answerOutcome>>(null)
	const gate = useGate()
	const id = useId()
	const field = useRef<HTMLTextAreaElement>(null)
	// The question was just asked: the field is the answer. After the frame, once the dialog has taken the focus.
	useEffect(() => {
		if (!focusOnOpen) return
		const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
		return () => cancelAnimationFrame(frame)
	}, [focusOnOpen])

	const n = countWords(text)
	const to = destinationOf(text)
	const unchanged =
		review != null && text.trim() === review.text.trim() && spoiler === review.spoiler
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
					setText(e.target.value)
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
			<p
				aria-live="polite"
				className={`mt-1.5 text-xs ${to === "private" ? "text-amber-200/90" : "text-gray-500"}`}
			>
				{statusLine(to, n, review)}
			</p>
			<div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
				<SpoilerToggle on={spoiler} onChange={setSpoiler} />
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
			{gate.dialog}
		</form>
	)
}

/**
 * The score picker's next question after a score: the score, saved, with Change score; then "What made it great?"
 * and the field. Skip is one press: the score stays saved whatever happens here.
 */
export function WhyStep({
	title,
	score,
	review,
	origin,
	onChangeScore,
	onDone,
	onSkip,
}: {
	title: ReviewTitle
	score: Score
	review: MyReview | null
	origin: ReviewOrigin
	onChangeScore: () => void
	onDone: () => void
	onSkip: () => void
}) {
	return (
		<div className="score-ack-enter">
			<div className="mb-4 flex items-center gap-3">
				<ScoreSquare score={score} />
				<div className="min-w-0 flex-1 leading-tight">
					<p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-400">
						Your score · saved
					</p>
					<p className="truncate text-sm font-bold text-white">{scoreLabels[score]}</p>
				</div>
				<button
					type="button"
					onClick={onChangeScore}
					className="h-8 shrink-0 cursor-pointer rounded px-2 text-sm font-semibold text-gray-300 hover:bg-white/10 hover:text-white"
				>
					Change score
				</button>
			</div>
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
				focusOnOpen
			/>
		</div>
	)
}

/** An open or closed layer of ReviewPreview: its measured height by the grid-rows trick, with a fade. */
const fold = (shown: boolean) =>
	`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`

/**
 * A review already written, small: when, who sees it, and two lines of it. Pressing it opens Talk's field in its place
 * with the words in it; Cancel folds it back. Changing the score never opens it.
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
	mode = "post",
	lead,
}: {
	title: ReviewTitle
	score: Score | null
	review: MyReview
	origin: ReviewOrigin
	open: boolean
	onOpen: () => void
	onFold: () => void
	/** After Update (or Done). */
	onSaved: () => void
	mode?: "post" | "done"
	/** Before the label: the score, where nothing beside it shows it. */
	lead?: ReactNode
}) {
	// The field stays after folding so the fold can play; a fresh one with the saved words each time it opens.
	const [opened, setOpened] = useState(open ? 1 : 0)
	useEffect(() => {
		if (open) setOpened((n) => n + 1)
	}, [open])
	return (
		<div data-review-preview={open ? "open" : "closed"}>
			<div className={fold(!open)} {...(open ? { inert: "" } : {})}>
				<div className="min-h-0 overflow-hidden">
					<button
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
							mode={mode}
							question="Your review"
							quietLabel="Cancel"
							onQuiet={onFold}
							onDone={onSaved}
							focusOnOpen
						/>
					)}
				</div>
			</div>
		</div>
	)
}

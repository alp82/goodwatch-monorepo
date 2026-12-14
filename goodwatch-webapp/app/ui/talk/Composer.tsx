// The Talk composer (spec, section 7): Comment, or Review with your score ("Your review" once you have one), on top
// of the stream for members. Every write goes through the check: refused text stays in the box with the check's words,
// a held post says who can see it, a covered one offers "It isn't a spoiler", and the gate opens its popover.
import { useEffect, useId, useRef, useState } from "react"
import type { GateFailure } from "~/domain/community"
import { MAX_CHARS, MIN_WORDS, countWords } from "~/domain/talk"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import { useScoreMutation } from "~/hooks/useUserDataMutations"
import type { Score } from "~/server/scores.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { FollowGate } from "~/ui/community/FollowGate"
import { scoreLabels, selectedScoreStyle } from "~/utils/ratings"
import type { TalkContext } from "./TalkStream"
import { type TalkAnswer, sendTalk } from "./talk-api"

type Outcome = { tone: "error" | "note" | "done"; text: string; undoCover?: string } | null

/** Opens the composer on the review side and brings it into view (the "Want to say why?" nudge). */
export const OPEN_REVIEW_EVENT = "goodwatch:talk-review"
/** Opens the comment side and focuses it (the empty state's Leave the first comment). */
export const OPEN_COMMENT_EVENT = "goodwatch:talk-comment"

export function answerOutcome(answer: TalkAnswer, kind: "comment" | "reply" | "review"): Outcome {
	const d = answer.data as {
		message?: string
		error?: string
		state?: string
		spoiler?: string
		target?: string
	}
	if (!answer.ok)
		return { tone: "error", text: d.message ?? d.error ?? "That didn't go through. Try again." }
	if (d.state === "held")
		return { tone: "note", text: d.message ?? "Only you can see this for now." }
	if (d.spoiler === "check")
		return {
			tone: "note",
			text: "Posted under a spoiler cover: it seems to tell what happens.",
			undoCover: d.target,
		}
	if (kind === "review") return null
	return null
}

export function OutcomeLine({
	outcome,
	onUndoCover,
}: {
	outcome: Outcome
	onUndoCover?: (target: string) => void
}) {
	if (!outcome) return null
	const look =
		outcome.tone === "error"
			? "bg-red-950/50 text-red-100 ring-red-800/70"
			: outcome.tone === "done"
				? "bg-emerald-950/40 text-emerald-100 ring-emerald-700/50"
				: "bg-white/[0.05] text-gray-200 ring-white/10"
	return (
		<p
			role={outcome.tone === "error" ? "alert" : "status"}
			className={`mt-2 rounded-lg px-3 py-2 text-sm ring-1 ${look}`}
		>
			{outcome.text}
			{outcome.undoCover && onUndoCover && (
				<button
					type="button"
					onClick={() => onUndoCover(outcome.undoCover!)}
					className="ml-2 cursor-pointer font-semibold text-amber-300 underline-offset-4 hover:underline"
				>
					It isn't a spoiler
				</button>
			)}
		</p>
	)
}

export function useGate(purpose: "talk" | "react" = "talk") {
	const [gate, setGate] = useState<GateFailure | null>(null)
	const check = (answer: TalkAnswer) => {
		const g = (answer.data as { gate?: GateFailure }).gate
		if (answer.status === 403 && g) {
			setGate(g)
			return true
		}
		return false
	}
	const dialog = gate ? (
		<FollowGate gate={gate} close={() => setGate(null)} purpose={purpose} />
	) : null
	return { check, dialog }
}

export function SpoilerToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
	return (
		<label className="flex cursor-pointer items-center gap-2 text-sm text-gray-400 select-none">
			<input
				type="checkbox"
				checked={on}
				onChange={(e) => onChange(e.target.checked)}
				className="size-4 cursor-pointer rounded border-white/20 bg-white/10 accent-amber-400"
			/>
			Spoiler
		</label>
	)
}

const FIELD =
	"block w-full resize-none rounded-xl bg-gray-950/60 px-3 py-2.5 text-[15px] leading-relaxed text-white ring-1 ring-white/10 placeholder:text-gray-500 focus:outline-none focus:ring-amber-400/60"

export function Composer({ ctx, allowReview }: { ctx: TalkContext; allowReview: boolean }) {
	const place = ctx.place
	const title = "listId" in place ? null : place
	const scoreData = useUserScore(title?.mediaType ?? "movie", title?.tmdbId ?? 0)
	const myScore = title ? (scoreData?.score ?? null) : null
	const myReview = title ? ((scoreData as { review?: string | null } | null)?.review ?? null) : null
	const [mode, setMode] = useState<"comment" | "review">("comment")
	const ref = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const open = (to: "comment" | "review") => () => {
			if (to === "review" && !allowReview) return
			setMode(to)
			ref.current?.scrollIntoView({ block: "center" })
			window.setTimeout(
				() => ref.current?.querySelector("textarea")?.focus({ preventScroll: true }),
				300,
			)
		}
		const review = open("review")
		const comment = open("comment")
		window.addEventListener(OPEN_REVIEW_EVENT, review)
		window.addEventListener(OPEN_COMMENT_EVENT, comment)
		return () => {
			window.removeEventListener(OPEN_REVIEW_EVENT, review)
			window.removeEventListener(OPEN_COMMENT_EVENT, comment)
		}
	}, [allowReview])

	return (
		<div ref={ref} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 sm:p-4">
			{allowReview && title && (
				<div
					role="tablist"
					aria-label="What to write"
					className="mb-3 flex items-center gap-1 text-sm"
				>
					{(["comment", "review"] as const).map((m) => (
						<button
							key={m}
							type="button"
							role="tab"
							aria-selected={mode === m}
							onClick={() => setMode(m)}
							className={`h-8 cursor-pointer rounded-lg px-3 font-semibold transition-colors ${mode === m ? "bg-white/[0.12] text-white" : "text-gray-400 hover:text-white"}`}
						>
							{m === "comment" ? "Comment" : myReview ? "Your review" : "Review with your score"}
						</button>
					))}
				</div>
			)}
			{mode === "review" && title ? (
				<ReviewField
					ctx={ctx}
					mediaType={title.mediaType}
					tmdbId={title.tmdbId}
					score={myScore}
					review={myReview}
				/>
			) : (
				<CommentField ctx={ctx} />
			)}
		</div>
	)
}

function CommentField({ ctx }: { ctx: TalkContext }) {
	const [text, setText] = useState("")
	const [spoiler, setSpoiler] = useState(false)
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<Outcome>(null)
	const gate = useGate()
	const id = useId()
	const n = countWords(text)
	const more = Math.max(0, MIN_WORDS - n)
	const placeholder =
		"listId" in ctx.place ? "Say something about this list" : `Say something about ${ctx.titleName}`

	const submit = async () => {
		if (busy || more > 0) return
		setBusy(true)
		const answer = await sendTalk({ action: "post", place: ctx.place, text, spoiler })
		setBusy(false)
		if (gate.check(answer)) return
		setOutcome(answerOutcome(answer, "comment"))
		if (answer.ok) {
			setText("")
			setSpoiler(false)
			await ctx.refresh()
		}
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault()
				void submit()
			}}
		>
			<label htmlFor={id} className="sr-only">
				Comment
			</label>
			<textarea
				id={id}
				value={text}
				onChange={(e) => {
					setText(e.target.value)
					if (outcome?.tone === "error") setOutcome(null)
				}}
				rows={text.length > 80 ? 4 : 2}
				maxLength={1000}
				placeholder={placeholder}
				className={FIELD}
			/>
			<div className="mt-2 flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-4">
					<SpoilerToggle on={spoiler} onChange={setSpoiler} />
					{text.trim() && more > 0 && (
						<span className="text-xs text-gray-500 tabular-nums">
							{more} more {more === 1 ? "word" : "words"}
						</span>
					)}
				</div>
				<button
					type="submit"
					disabled={busy || more > 0}
					className="h-10 shrink-0 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-gray-400"
				>
					{busy ? "Posting…" : "Post"}
				</button>
			</div>
			<OutcomeLine
				outcome={outcome}
				onUndoCover={async (target) => {
					await sendTalk({ action: "spoiler", target, on: false })
					setOutcome({ tone: "done", text: "Uncovered." })
					await ctx.refresh()
				}}
			/>
			{gate.dialog}
		</form>
	)
}

function ReviewField({
	ctx,
	mediaType,
	tmdbId,
	score,
	review,
}: {
	ctx: TalkContext
	mediaType: "movie" | "show"
	tmdbId: number
	score: number | null
	review: string | null
}) {
	const [picked, setPicked] = useState<number | null>(score)
	const [text, setText] = useState(review ?? "")
	const [spoiler, setSpoiler] = useState(false)
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<Outcome>(null)
	const scoreMutation = useScoreMutation()
	const gate = useGate()
	const id = useId()
	useEffect(() => setPicked(score), [score])
	useEffect(() => setText(review ?? ""), [review])
	const n = countWords(text)
	const more = text.trim() ? Math.max(0, MIN_WORDS - n) : 0
	// An imported review can be longer than Talk takes: it stays whole here until the member shortens it.
	const over = Math.max(0, [...text.trim()].length - MAX_CHARS.review)

	const submit = async () => {
		if (busy || !picked || more > 0 || over > 0) return
		setBusy(true)
		try {
			if (picked !== score)
				await scoreMutation.mutateAsync({ mediaType, tmdbId, score: picked as Score })
			const answer = await sendTalk({ action: "review", mediaType, tmdbId, text, spoiler })
			if (gate.check(answer)) return
			const result = answerOutcome(answer, "review")
			if (answer.ok && !result) {
				const removed = (answer.data as { removed?: boolean }).removed
				setOutcome({
					tone: "done",
					text: removed
						? "Review taken down. Your score stays."
						: `Saved. Your review is on ${ctx.titleName} and on your profile.`,
				})
				if (!removed)
					captureProductEvent("review saved", {
						tmdb_id: tmdbId,
						media_type: mediaType,
						origin: "talk",
					})
			} else setOutcome(result)
			await ctx.refresh()
		} catch {
			setOutcome({ tone: "error", text: "The score didn't save. Try again." })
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
			<fieldset>
				<legend className="mb-2 text-sm text-gray-400">
					{picked ? (
						<>
							<span className="font-semibold text-white">{scoreLabels[picked]}.</span> Want to say
							why? Optional. It shows on {ctx.titleName} and your profile.
						</>
					) : (
						"Your score"
					)}
				</legend>
				<div className="flex flex-wrap gap-1">
					{Array.from({ length: 10 }, (_, i) => i + 1).map((s) => (
						<button
							key={s}
							type="button"
							aria-pressed={picked === s}
							aria-label={`${s} ${scoreLabels[s]}`}
							onClick={() => setPicked(s)}
							style={picked === s ? selectedScoreStyle(s as Score) : undefined}
							className={`h-9 w-9 cursor-pointer rounded-lg text-sm font-extrabold tabular-nums transition-colors ${picked === s ? "" : "bg-white/[0.05] text-gray-300 ring-1 ring-white/10 hover:bg-white/10"}`}
						>
							{s}
						</button>
					))}
				</div>
			</fieldset>
			<label htmlFor={id} className="sr-only">
				Review
			</label>
			<textarea
				id={id}
				value={text}
				onChange={(e) => {
					setText(e.target.value)
					if (outcome?.tone === "error") setOutcome(null)
				}}
				rows={4}
				placeholder={`What did you think of ${ctx.titleName}?`}
				className={`${FIELD} mt-3`}
			/>
			<div className="mt-2 flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-4">
					<SpoilerToggle on={spoiler} onChange={setSpoiler} />
					{more > 0 && (
						<span className="text-xs text-gray-500 tabular-nums">
							{more} more {more === 1 ? "word" : "words"}
						</span>
					)}
					{over > 0 && (
						<span className="text-xs font-semibold text-amber-200 tabular-nums">
							{over.toLocaleString("en-US")} {over === 1 ? "character" : "characters"} over{" "}
							{MAX_CHARS.review.toLocaleString("en-US")}
						</span>
					)}
				</div>
				<button
					type="submit"
					disabled={busy || !picked || more > 0 || over > 0 || (!text.trim() && !review)}
					className="h-10 shrink-0 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-gray-400"
				>
					{busy ? "Saving…" : review && !text.trim() ? "Take it down" : "Save review"}
				</button>
			</div>
			<OutcomeLine
				outcome={outcome}
				onUndoCover={async (target) => {
					await sendTalk({ action: "spoiler", target, on: false })
					setOutcome({ tone: "done", text: "Uncovered." })
					await ctx.refresh()
				}}
			/>
			{gate.dialog}
		</form>
	)
}

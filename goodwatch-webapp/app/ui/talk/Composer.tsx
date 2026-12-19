// Titles have one editable review per member (WriteReview.tsx, ReviewField). Episodes and lists keep their discussion
// posts.
import { useId, useState } from "react"
import type { GateFailure } from "~/domain/community"
import { MAX_CHARS, MIN_WORDS, countWords } from "~/domain/talk"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import { useScoreMutation } from "~/hooks/useUserDataMutations"
import type { Score } from "~/server/scores.server"
import { useUser } from "~/utils/auth"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { Switch } from "~/ui/toggle/Switch"
import { FollowGate, GateNotice } from "~/ui/community/FollowGate"
import { ScoreStrip, ScoreStripClear } from "~/ui/scoring/ScoreStrip"
import type { TalkContext } from "./TalkStream"
import { readReviewDraft, writeReviewDraft } from "./review-draft-store"
import { type TalkAnswer, sendTalk } from "./talk-api"

type Outcome = { tone: "error" | "note" | "done"; text: string; undoCover?: string } | null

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
	const close = () => setGate(null)
	const dialog = gate ? <FollowGate gate={gate} close={close} purpose={purpose} /> : null
	/** The same gate in place, for a form inside another dialog (FollowGate.tsx, GateNotice). */
	const notice = gate ? <GateNotice gate={gate} close={close} purpose={purpose} /> : null
	return { check, dialog, notice, shown: gate != null }
}

export function SpoilerToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
	const id = useId()
	return (
		<label
			htmlFor={id}
			className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-gray-300 select-none hover:text-white"
		>
			<Switch id={id} checked={on} onChange={onChange} labelledBy={id + "-label"} />
			<span id={id + "-label"}>Contains spoilers</span>
		</label>
	)
}

/** Talk's text field, its amber Post pill and its quiet Cancel: the review asked after a score uses them too. */
export const TALK_PILL =
	"h-10 shrink-0 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-gray-400"
export const TALK_QUIET =
	"h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10"
export const TALK_FIELD =
	"block w-full resize-none rounded-xl bg-gray-950/60 px-3 py-2.5 text-[15px] leading-relaxed text-white ring-1 ring-white/10 placeholder:text-gray-500 focus:outline-none focus:ring-amber-400/60"

/** The comment field of a list or an episode. A title's own review is written from WriteReview.tsx. */
export function Composer({ ctx }: { ctx: TalkContext }) {
	const place = ctx.place
	return (
		<div className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 sm:p-4">
			<CommentField ctx={ctx} key={"listId" in place ? place.listId : place.episode?.tmdbId} />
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
				className={TALK_FIELD}
			/>
			<div className="mt-2 flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
					<SpoilerToggle on={spoiler} onChange={setSpoiler} />
					{text.trim() && more > 0 && (
						<span className="text-xs text-gray-500 tabular-nums">
							{more} more {more === 1 ? "word" : "words"}
						</span>
					)}
				</div>
				<button type="submit" disabled={busy || more > 0} className={TALK_PILL}>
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

export function ReviewField({
	close,
	ctx,
	mediaType,
	tmdbId,
}: {
	ctx: TalkContext
	mediaType: "movie" | "show"
	tmdbId: number
	close?: () => void
}) {
	const score = useUserScore(mediaType, tmdbId)?.score ?? null
	const review = ctx.stream?.myReview
	const [selection, setPicked] = useState<Score | null>()
	const picked = selection === undefined ? score : selection
	const userId = useUser().user?.id
	const title = { mediaType, tmdbId }
	const [{ text, spoiler }, setWords] = useState(
		() =>
			readReviewDraft(userId, title) ?? {
				text: review?.text ?? "",
				spoiler: review?.spoiler ?? false,
			},
	)
	const write = (next: { text: string; spoiler: boolean }) => {
		setWords(next)
		writeReviewDraft(userId, title, next, review)
	}
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<Outcome>(null)
	const scoreMutation = useScoreMutation()
	const gate = useGate()
	const id = useId()
	const n = countWords(text)
	const more = text.trim() ? Math.max(0, MIN_WORDS - n) : 0
	// An imported review can be longer than Talk takes: it stays whole here until the member shortens it.
	const over = Math.max(0, [...text.trim()].length - MAX_CHARS.review)

	const disabled = busy || !ctx.stream || more > 0 || over > 0 || !text.trim()
	const submit = async () => {
		if (disabled) return
		setBusy(true)
		try {
			if (picked !== score) {
				try {
					await scoreMutation.mutateAsync({ mediaType, tmdbId, score: picked })
					setPicked(undefined)
				} catch {
					setOutcome({ tone: "error", text: "The score didn't save. Try again." })
					return
				}
			}
			const answer = await sendTalk({ action: "review", mediaType, tmdbId, text, spoiler })
			if (gate.check(answer)) return
			if (!answer.ok) {
				setOutcome(answerOutcome(answer, "review"))
				return
			}
			writeReviewDraft(userId, title, null)
			captureProductEvent("review saved", {
				tmdb_id: tmdbId,
				media_type: mediaType,
				origin: "talk",
			})
			await ctx.refresh()
			close?.()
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
			<div className="mb-2 flex min-h-7 items-center justify-between gap-2">
				<span className="text-sm text-gray-400" aria-hidden>
					Your score (optional)
				</span>
				<ScoreStripClear value={picked} pill busy={busy} onClear={() => setPicked(null)} />
			</div>
			<ScoreStrip
				value={picked}
				busy={busy}
				label="Your score (optional)"
				onPick={setPicked}
				onClear={() => setPicked(null)}
			/>
			<label htmlFor={id} className="sr-only">
				Review
			</label>
			<textarea
				disabled={busy || !ctx.stream}
				id={id}
				value={text}
				onChange={(e) => {
					write({ text: e.target.value, spoiler })
					setOutcome(null)
				}}
				rows={4}
				placeholder={`What did you think of ${ctx.titleName}?`}
				className={`${TALK_FIELD} mt-3`}
			/>
			<div className="mt-2 flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
					<SpoilerToggle on={spoiler} onChange={(on) => write({ text, spoiler: on })} />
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
				<div className="flex items-center gap-2">
					{close && (
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								writeReviewDraft(userId, title, null)
								close()
							}}
							className={TALK_QUIET}
						>
							Cancel
						</button>
					)}
					<button type="submit" disabled={disabled} className={TALK_PILL}>
						{busy
							? "Saving…"
							: review?.state === "pending" || review?.state === "private"
								? "Publish review"
								: "Save review"}
					</button>
				</div>
			</div>
			<OutcomeLine outcome={outcome} />
			{gate.dialog}
		</form>
	)
}

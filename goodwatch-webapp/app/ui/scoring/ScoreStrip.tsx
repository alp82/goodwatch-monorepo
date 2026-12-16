// The score input, the same everywhere on the web: ten square keys in the score colors, each with its color as a
// bottom edge, the chosen one in its full color, a little larger, with a white ring and round corners. No words over
// the numbers and no extra row: where a host can take a score back, ScoreStripClear sits at the end of the host's own
// heading line, with the score (ScorePill, as on the posters) when nothing above already shows it.
//
// Tap or press a key to score. Where the host passes onClear, the chosen key clears, and so do Delete and Backspace.
// With the focus in the strip, 1 to 9 and 0 (10) score; arrows, Home and End move the focus (score-strip-keys.ts).
// The host owns saving, guest limits, analytics and what happens after a score.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useRef } from "react"
import type { Score } from "~/server/scores.server"
import { ScorePill } from "~/ui/poster-card/ScorePill"
import { getVibeColorValue, scoreLabels } from "~/utils/ratings"
import { SCORES } from "./score-model"
import { blocksRepeat, stripKey, stripPress } from "./score-strip-keys"

/** The keys' height: `regular` for a page or a dialog, `compact` for a row in a long list or a selection bar. */
export type ScoreStripSize = "regular" | "compact"

const HEIGHT: Record<ScoreStripSize, string> = {
	regular: "h-11 text-sm md:h-12 md:text-base",
	compact: "h-8 text-xs",
}

/** A key's colors: resting, a dim tint with the score's color as its bottom edge; chosen, the full color. */
export function scoreKeyStyle(score: Score, picked: boolean): CSSProperties {
	const color = getVibeColorValue(score)
	return picked
		? { background: color, color: "#fff", textShadow: "0 1px 2px rgb(0 0 0 / 0.45)" }
		: { background: `${color}44`, boxShadow: `inset 0 -3px 0 ${color}` }
}

export function ScoreStrip({
	value,
	onPick,
	onClear,
	label = "Your score",
	size = "regular",
	gw = null,
	busy = false,
	disabled = false,
	acknowledged = false,
	replayGroup,
	className = "",
}: {
	/** Null: no key is chosen (a new title, or one score for many). */
	value: Score | null
	onPick: (score: Score) => void
	/** Where a score can be taken back: the chosen key, Delete and Backspace clear it. */
	onClear?: () => void
	/** The strip's name for screen readers. */
	label?: string
	size?: ScoreStripSize
	/** GoodWatch's score on the 1-10 scale: a dot on that key. */
	gw?: number | null
	/** A save is on its way: the keys wait. */
	busy?: boolean
	/** The keys take no presses (a guest at the rating limit). */
	disabled?: boolean
	/** `value` is an answer just given and held (score-ack.ts): its key lights. */
	acknowledged?: boolean
	/** Remembers an early tap when the page starts its scripts after paint. */
	replayGroup?: string
	className?: string
}) {
	const keys = useRef<HTMLFieldSetElement>(null)
	const canClear = onClear != null
	const act = (intent: ReturnType<typeof stripPress>) => {
		if (intent.type === "clear") onClear?.()
		else if (intent.type === "pick") onPick(intent.score)
		else keys.current?.querySelector<HTMLButtonElement>(`[data-give="${intent.score}"]`)?.focus()
	}
	return (
		<fieldset
			ref={keys}
			disabled={busy || disabled}
			data-score-strip
			className={`grid min-w-0 grid-cols-10 gap-1 sm:gap-1.5 ${busy ? "opacity-70" : ""} ${className}`}
		>
			<legend className="sr-only">{label}</legend>
			{SCORES.map((n) => {
				const picked = value === n
				const clears = canClear && picked
				return (
					<button
						key={n}
						type="button"
						data-give={n}
						data-replay-tap={replayGroup ? `${replayGroup}:score:${n}` : undefined}
						aria-pressed={value === null ? undefined : picked}
						aria-label={
							clears ? `Clear score (${n}, ${scoreLabels[n]})` : `${n}, ${scoreLabels[n]}`
						}
						title={clears ? "Press again to clear" : `${n} · ${scoreLabels[n]}`}
						style={scoreKeyStyle(n, picked)}
						onClick={() => act(stripPress(n, value, canClear))}
						onKeyDown={(e) => {
							if (blocksRepeat(e)) {
								e.preventDefault()
								e.stopPropagation()
								return
							}
							const intent = stripKey(e, value, n, canClear)
							if (!intent) return
							// The page's own keys (the rating flow's digits) leave a press the strip took alone.
							e.preventDefault()
							e.stopPropagation()
							act(intent)
						}}
						className={`relative flex min-w-0 cursor-pointer items-center justify-center font-black tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white disabled:cursor-not-allowed motion-reduce:transition-none ${busy ? "disabled:cursor-wait" : "disabled:opacity-40"} ${HEIGHT[size]} ${
							picked
								? `z-10 scale-110 rounded-[5px] ring-2 ring-white ${acknowledged ? "score-ack" : ""}`
								: "rounded-none text-white/80 enabled:hover:ring-1 enabled:hover:ring-white/40 enabled:hover:brightness-125"
						}`}
					>
						{n}
						{gw === n && !picked && (
							<span
								aria-hidden
								className="pointer-events-none absolute bottom-1 h-1 w-1 rounded-full bg-white/90"
							/>
						)}
					</button>
				)
			})}
		</fieldset>
	)
}

/**
 * Clear, for the end of the host's heading line over the strip: nothing without a score, so it never adds a row and
 * nothing moves. With `pill`, the score stands before it (ScorePill, as on the posters) and a hairline between them;
 * leave it out where the score already shows right above.
 */
export function ScoreStripClear({
	value,
	onClear,
	pill = false,
	busy = false,
}: {
	value: Score | null
	onClear: () => void
	pill?: boolean
	busy?: boolean
}) {
	if (value == null) return null
	return (
		<span className="inline-flex shrink-0 items-center gap-2 text-xs">
			{pill && (
				<>
					<ScorePill score={value} mark={null} size="M" />
					<span className="h-3.5 w-px bg-white/15" aria-hidden />
				</>
			)}
			<button
				type="button"
				data-clear-score
				disabled={busy}
				onClick={onClear}
				className="inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 font-semibold text-gray-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white disabled:cursor-wait disabled:opacity-50"
			>
				<XMarkIcon className="size-3.5 text-gray-400" aria-hidden />
				Clear
			</button>
		</span>
	)
}

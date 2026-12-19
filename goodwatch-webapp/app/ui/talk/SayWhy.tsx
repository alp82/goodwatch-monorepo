// Pages for scoring many titles in a row (One at a time, Quick list, Your scores) ask nothing by themselves after a
// score. A small "Say why" floats just above the key that was pressed instead: over the page, so nothing in the list
// or the flow moves, and gone with the next score. Pressing it opens the score picker at its question
// (ReviewScoreDialog). "Ask why after each score", off until switched on in this browser, opens the picker after
// every score instead. Members only.
import {
	Suspense,
	lazy,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react"
import { createPortal } from "react-dom"
import type { Score } from "~/server/scores.server"
import { Switch } from "~/ui/toggle/Switch"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import type { ReviewOrigin } from "./my-review"

const TitleScoreDialog = lazy(reloadOnStaleChunk(() => import("~/ui/scoring/TitleScoreDialog")))

/** This browser's "Ask why after each score". */
const ASK_KEY = "gw.ask-why-after-score"

export interface SaidTitle {
	mediaType: "movie" | "show"
	tmdbId: number
	title: string
}

interface Scored {
	t: SaidTitle
	score: Score
	/** Counts the scores, so the floater comes in again for each. */
	n: number
	/** The key that was pressed, wherever it is now. */
	key: () => HTMLElement | null
	/** Saves a change made in the picker the page's own way; without it, the title's score is changed as anywhere. */
	writer?: ScoreWriter
}

/**
 * A page's own way to change a score it gave: `rate` saves a new one, `clear` takes it back (without it the picker
 * offers no Clear). Each answers false when nothing was sent, else the save, which rejects when it isn't saved.
 */
export interface ScoreWriter {
	rate: (score: Score) => false | Promise<unknown>
	clear?: () => false | Promise<unknown>
}

/**
 * The page's Say why: call `scored` after each score that was saved, `clear` after any other answer. `ui` is the
 * floater and the picker; `auto` and `setAuto` are the switch's.
 */
export function useSayWhy({ member, named = false }: { member: boolean; named?: boolean }) {
	const [auto, setAutoState] = useState(false)
	useEffect(() => {
		try {
			setAutoState(window.localStorage.getItem(ASK_KEY) === "1")
		} catch {}
	}, [])
	const setAuto = useCallback((on: boolean) => {
		setAutoState(on)
		try {
			window.localStorage.setItem(ASK_KEY, on ? "1" : "0")
		} catch {}
	}, [])
	const autoNow = useRef(auto)
	autoNow.current = auto

	const [last, setLast] = useState<Scored | null>(null)
	const [asking, setAsking] = useState<(Scored & { origin: ReviewOrigin }) | null>(null)

	const count = useRef(0)
	const scored = useCallback(
		(t: SaidTitle, score: Score, key: () => HTMLElement | null, writer?: ScoreWriter) => {
			if (!member) return
			count.current += 1
			const next = { t, score, key, writer, n: count.current }
			if (autoNow.current) {
				setLast(null)
				setAsking({ ...next, origin: "score" })
			} else setLast(next)
		},
		[member],
	)
	const clear = useCallback(() => setLast(null), [])

	const ui = (
		<>
			{last && !asking && (
				<Floater
					said={last}
					named={named}
					onPress={() => {
						setAsking({ ...last, origin: "say-why" })
						setLast(null)
					}}
				/>
			)}
			{asking && (
				<Suspense fallback={null}>
					<TitleScoreDialog
						key={asking.n}
						open
						media={{
							mediaType: asking.t.mediaType,
							details: { tmdb_id: asking.t.tmdbId, title: asking.t.title },
						}}
						origin={asking.origin}
						startWithWhy
						scoreGiven={asking.score}
						writer={asking.writer}
						onClose={() => setAsking(null)}
					/>
				</Suspense>
			)}
		</>
	)
	return { member, auto, setAuto, scored, clear, ui }
}

/**
 * The pressed key among the keys under `scopes` that show: the one with the focus, or the first. A row can show a
 * compact strip and, opened, a full one.
 */
export function pressedKey(scopes: string, score: Score): HTMLElement | null {
	const keys = [
		...document.querySelectorAll<HTMLElement>(
			scopes
				.split(",")
				.map((s) => `${s.trim()} [data-give="${score}"]`)
				.join(", "),
		),
	].filter((el) => el.getClientRects().length > 0)
	return keys.find((el) => el === document.activeElement) ?? keys[0] ?? null
}

/** Over the key, on the page itself, following the key as the rows move; never in the page's flow. Above the undo bar. */
function Floater({ said, named, onPress }: { said: Scored; named: boolean; onPress: () => void }) {
	const box = useRef<HTMLDivElement>(null)
	useLayoutEffect(() => {
		let frame = 0
		let was = ""
		const place = () => {
			const el = box.current
			const key = said.key()
			if (el) {
				if (!key) {
					if (was !== "hidden") el.style.visibility = "hidden"
					was = "hidden"
				} else {
					const r = key.getBoundingClientRect()
					const width = el.offsetWidth
					const room = document.documentElement.clientWidth
					const left = Math.round(
						Math.max(8, Math.min(r.left + r.width / 2 - width / 2, room - width - 8)) +
							window.scrollX,
					)
					const top = Math.round(r.top + window.scrollY - el.offsetHeight - 6)
					const at = `${left},${top}`
					if (at !== was) {
						el.style.transform = `translate(${left}px, ${top}px)`
						el.style.visibility = "visible"
						was = at
					}
				}
			}
			frame = requestAnimationFrame(place)
		}
		place()
		return () => cancelAnimationFrame(frame)
	}, [said])
	return createPortal(
		<div
			ref={box}
			data-say-why
			className="pointer-events-none absolute top-0 left-0 z-[41]"
			style={{ visibility: "hidden" }}
		>
			<button
				key={said.n}
				type="button"
				onClick={onPress}
				aria-label={`Say why you gave ${said.t.title} ${said.score}`}
				className="score-ack-enter pointer-events-auto flex h-8 max-w-[calc(100vw-1rem)] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-stone-900/95 px-3 text-sm text-white shadow-xl shadow-black/50 backdrop-blur hover:bg-stone-800"
			>
				{named && <span className="min-w-0 truncate text-gray-300">{said.t.title} ·</span>}
				<span className="shrink-0 font-semibold text-amber-300">Say why</span>
			</button>
		</div>,
		document.body,
	)
}

/** "Ask why after each score": off until switched on, in this browser. */
export function AskWhySwitch({
	on,
	onChange,
	className = "",
}: {
	on: boolean
	onChange: (on: boolean) => void
	className?: string
}) {
	const id = useId()
	return (
		<label
			htmlFor={id}
			className={`inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-gray-300 select-none hover:text-white ${className}`}
		>
			<Switch id={id} checked={on} onChange={onChange} labelledBy={`${id}-label`} />
			<span id={`${id}-label`}>Ask why after each score</span>
		</label>
	)
}

// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z4: the threads of the dock's risen tray.
// The panel's threads (Threads.tsx) in small, on the tray's one row: a fine line per trait of the taste, in the
// trait's color, out of the small fan into the trait's line of the sentence (a bead before the line), and on from the
// line's end down through the gap and under the row of cards, pinned to the foot of every card that has the trait
// itself and hanging loose between two pins. A card that comes straight from a loved title hangs on a pale thread
// out of the fan's foot. None crosses a poster: they run in the gaps and in the 16 px strip under the cards.
// Everything is measured from layout positions inside the tray (the tray rises and folds by a transform, which those
// don't see), again when the tray's width or the words' font changes, and drawn again when what they say changes.
// The lines' look is the panel's own (z4.css `.z4-threads`, `.z4-th`, `.z4-bead`, `.z4-dot`).
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

export type DockThreadsInput = {
	/** The read's traits, in the sentence's order. */
	words: readonly { key: string; ink: string }[]
	/** For every card in the row, left to right: the traits (keys) it is tied to; null: an empty place. */
	ties: readonly (readonly string[] | null)[]
	/** How many loved posters stand in the fan. */
	fan: number
}

type Dot = { x: number; y: number; at: number }
type Line = { key: string; ink: string | null; a: string | null; b: string | null; bead: { x: number; y: number } | null; dots: Dot[] }
type Geo = { w: number; h: number; lines: Line[] }

/** Under the row: where a thread comes in, how deep it hangs between two pins, and the step from one trait's thread
    to the next (z4.css keeps the strip: `--z4-tray-under`). */
const LANE = 4
const LANE_GAP = 3
const SAG = 8
const SAG_GAP = 3
/** Two threads pinned to one card stand this far apart. */
const PIN_GAP = 12

const r1 = (value: number) => Math.round(value * 10) / 10

/** An element's layout box inside `root` (transforms don't count). */
function boxIn(el: HTMLElement, root: HTMLElement): { x: number; y: number } {
	let x = 0
	let y = 0
	let node: HTMLElement | null = el
	while (node && node !== root) {
		x += node.offsetLeft
		y += node.offsetTop
		node = node.offsetParent as HTMLElement | null
	}
	return { x, y }
}

function measure(root: HTMLElement, input: DockThreadsInput): Geo | null {
	const fan = root.querySelector<HTMLElement>("[data-z4-fan]")
	const say = root.querySelector<HTMLElement>("[data-z4-dsay]")
	const mini = fan?.querySelector<HTMLElement>("[data-z4-keep]")
	const cards = [...root.querySelectorAll<HTMLElement>("[data-z4-dc]")].filter((li) => li.offsetParent)
	if (!fan || !say || !mini || !cards.length || !input.fan) return null

	// The fan, by the sheet's own numbers (z4.css `.z4-tray .z4-fan`: the posters stand from its left edge).
	const fanAt = boxIn(fan, root)
	const style = getComputedStyle(fan)
	const maxStep = Number.parseFloat(style.getPropertyValue("--z4-fan-max")) || 24
	const inset = Number.parseFloat(style.getPropertyValue("--z4-fan-in")) || 0
	const outset = Number.parseFloat(style.getPropertyValue("--z4-fan-out")) || 0
	const w = mini.offsetWidth
	const h = mini.offsetHeight
	const span = Math.max(0, input.fan - 1)
	const step = Math.min(maxStep, (fan.offsetWidth - inset - outset - w) / Math.max(1, span))
	const out = { x: fanAt.x + inset + span * step + w + 2, y: fanAt.y + h * 0.46 }
	const foot = { x: fanAt.x + inset + (span * step + w) / 2, y: fanAt.y + h + 6 }

	// The row's cards: a thread is pinned to a card's foot.
	const first = boxIn(cards[0], root)
	const under = first.y + cards[0].offsetHeight
	const edge = first.x - 5
	const centers = cards.map((li) => boxIn(li, root).x + li.offsetWidth / 2)
	// Where the threads start down to the strip: past the sentence's longest line, so none of them crosses a word.
	const sayAt = boxIn(say, root)
	const own = say.getBoundingClientRect()
	const all = document.createRange()
	all.selectNodeContents(say)
	let widest = 0
	for (const rect of all.getClientRects()) widest = Math.max(widest, rect.right - own.left)
	const right = Math.min(sayAt.x + say.offsetWidth, sayAt.x + widest + 12, edge - 8)

	const pinAt = (place: number, key: string) => {
		const tied = input.ties[place] ?? []
		const j = Math.max(0, tied.indexOf(key))
		return { x: centers[place] + (j - (tied.length - 1) / 2) * PIN_GAP, y: under + 1 }
	}
	/** From `from` under the row to every pin in turn, hanging between them. */
	const hang = (lead: string, from: { x: number; y: number }, stops: readonly number[], key: string, sag: number) => {
		const dots: Dot[] = []
		let path = lead
		let at = from
		stops.forEach((place, n) => {
			const pin = pinAt(place, key)
			const reach = Math.min(40, (pin.x - at.x) * 0.3)
			const low = under + sag
			path += `C${r1(at.x + reach)} ${r1(n ? low : Math.max(at.y, low - 3))} ${r1(pin.x - reach)} ${r1(low)} ${r1(pin.x)} ${r1(pin.y)}`
			dots.push({ x: r1(pin.x), y: r1(pin.y), at: place })
			at = pin
		})
		return { path, dots }
	}

	const lines: Line[] = []
	const count = input.words.length
	input.words.forEach((word, k) => {
		const block = say.querySelector<HTMLElement>(`[data-z4-dl="${word.key}"]`)
		const bold = block?.querySelector<HTMLElement>("[data-z4-dw]")
		if (!block || !bold) return
		const range = document.createRange()
		range.selectNodeContents(bold)
		const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
		const line = document.createRange()
		line.selectNodeContents(block)
		const whole = [...line.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
		if (!rects.length || !whole.length) return
		const x = (value: number) => sayAt.x + value - own.left
		const y = (rect: { top: number; height: number }) => sayAt.y + rect.top - own.top + rect.height * 0.54
		// The bead stands before the line (the plain words that lead into the trait's are part of it; they are set
		// smaller, so their boxes begin lower than the trait's on the same line).
		const mid = (rect: { top: number; height: number }) => rect.top + rect.height / 2
		const head = whole.reduce((a, b) => (mid(b) < mid(a) - 6 ? b : a))
		const tail = rects.reduce((a, b) => (mid(b) > mid(a) + 6 || (Math.abs(mid(b) - mid(a)) <= 6 && b.right > a.right) ? b : a))
		const firstLine = whole.filter((rect) => Math.abs(mid(rect) - mid(head)) <= 8)
		const lead = rects.reduce((a, b) => (mid(b) < mid(a) - 6 ? b : a))
		const entry = { x: x(Math.min(...firstLine.map((rect) => rect.left))) - 9, y: y(Math.abs(mid(lead) - mid(head)) <= 8 ? lead : head) }
		const exit = { x: Math.min(right - 3, x(tail.right) + 9), y: y(tail) }

		const from = { x: out.x, y: out.y + (k - (count - 1) / 2) * 6 }
		const ex = entry.x - 4
		const bend = Math.max(6, (ex - from.x) * 0.5)
		const a = `M${r1(from.x)} ${r1(from.y)}C${r1(from.x + bend)} ${r1(from.y)} ${r1(ex - bend)} ${r1(entry.y)} ${r1(ex)} ${r1(entry.y)}`

		const stops = input.ties.flatMap((tied, place) => (tied?.includes(word.key) && place < centers.length ? [place] : []))
		const lane = under + LANE + k * LANE_GAP
		const fall = Math.max(8, (edge - right) * 0.6)
		const down = `M${r1(exit.x)} ${r1(exit.y)}L${r1(right)} ${r1(exit.y)}C${r1(right + fall)} ${r1(exit.y)} ${r1(edge - fall)} ${r1(lane)} ${r1(edge)} ${r1(lane)}`
		const hung = hang(down, { x: edge, y: lane }, stops, word.key, SAG + k * SAG_GAP)
		lines.push({ key: word.key, ink: word.ink, a, b: stops.length ? hung.path : null, bead: entry, dots: hung.dots })
	})

	// Straight from a loved title: the pale thread, out of the fan's foot.
	const bare = input.ties.flatMap((tied, place) => (tied && !tied.length && place < centers.length ? [place] : []))
	if (bare.length) {
		const lane = under + LANE + 3 * LANE_GAP
		const turn = Math.min(26, Math.max(6, lane - foot.y))
		const lead = `M${r1(foot.x)} ${r1(foot.y)}Q${r1(foot.x)} ${r1(lane)} ${r1(foot.x + turn)} ${r1(lane)}L${r1(edge)} ${r1(lane)}`
		const hung = hang(lead, { x: edge, y: lane }, bare, "", SAG + 2 * SAG_GAP)
		lines.push({ key: "", ink: null, a: null, b: hung.path, bead: null, dots: hung.dots })
	}
	return { w: root.offsetWidth, h: root.offsetHeight, lines }
}

export function DockThreads({
	root,
	input,
	signature,
	settled,
	live,
}: {
	/** The tray: the lines are drawn over it. */
	root: RefObject<HTMLElement | null>
	input: DockThreadsInput
	/** What the lines say (the loved titles, the words, the row and its ties): a change draws them again. */
	signature: string
	/** The read and the recommendations for what is loved are there. */
	settled: boolean
	/** The tray is risen: lines are drawn in when it rises. */
	live: boolean
}) {
	const [geo, setGeo] = useState<Geo | null>(null)
	const [drawn, setDrawn] = useState({ turn: 0, signature: "" })
	const latest = useRef(input)
	latest.current = input

	// What they say changed, or the tray has just risen: once it has settled, draw them again.
	useEffect(() => {
		if (!settled || !live) return
		const timer = window.setTimeout(() => {
			const el = root.current
			setGeo(el ? measure(el, latest.current) : null)
			setDrawn((was) => ({ turn: was.turn + 1, signature }))
		}, 200)
		return () => window.clearTimeout(timer)
	}, [signature, settled, live, root])
	const pending = !settled || !live || drawn.signature !== signature

	// The tray's width or the words' font changed: the same lines, where things stand now.
	const quiet = useRef(pending)
	quiet.current = pending
	useEffect(() => {
		const el = root.current
		if (!el || typeof ResizeObserver === "undefined") return
		const again = () => {
			if (!quiet.current) setGeo(measure(el, latest.current))
		}
		const watch = new ResizeObserver(again)
		watch.observe(el)
		const say = el.querySelector("[data-z4-dsay]")
		if (say) watch.observe(say)
		document.fonts?.ready.then(again).catch(() => {})
		return () => watch.disconnect()
	}, [root])

	if (!geo) return null
	return (
		<svg
			className="z4-threads z4-tray-threads"
			width={geo.w}
			height={geo.h}
			viewBox={`0 0 ${geo.w} ${geo.h}`}
			aria-hidden
			data-z4-dock-threads={drawn.turn}
			{...(pending ? { "data-z4-pending": "" } : {})}
		>
			{geo.lines.map((line, k) => (
				<g
					key={`${drawn.turn}:${line.key}`}
					className={line.ink ? "z4-thread" : "z4-thread z4-thread-bare"}
					style={{ "--z4-ink": line.ink ?? undefined, "--z4-k": k } as CSSProperties}
					data-z4-dock-thread={line.key || "bare"}
				>
					{line.a && <path className="z4-th z4-th-a" d={line.a} pathLength={1} />}
					{line.b && <path className="z4-th z4-th-b" d={line.b} pathLength={1} />}
					{line.bead && <circle className="z4-bead" cx={r1(line.bead.x)} cy={r1(line.bead.y)} r={2.25} />}
					{line.dots.map((dot) => (
						<circle
							key={dot.at}
							className="z4-dot"
							cx={dot.x}
							cy={dot.y}
							r={3}
							style={{ "--z4-at": dot.at } as CSSProperties}
						/>
					))}
				</g>
			))}
		</svg>
	)
}

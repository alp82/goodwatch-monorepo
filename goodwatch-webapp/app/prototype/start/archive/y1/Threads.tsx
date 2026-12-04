// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y1: the threads, on a wide screen.
// The flow is drawn. One fine line per word of the taste, in the word's own color:
// - out of the fan of loved posters into the word (it ends in a bead before the word, the word hangs on it);
// - on from the word's end, down into the strip under the recommendations, along its own line there, with a dot
//   under every recommendation that has that quality. A word's line ends at its last dot.
// A recommendation that comes straight from a loved title, with none of the read's qualities, sits on a pale line of
// its own that leaves the fan at its foot and runs along the bottom.
// So the lines are the why, and none of them crosses a poster: they run in the gaps between the three parts and in
// the strip under the row.
// Where things stand is measured (layout positions only, so nothing that is gliding is read mid-way): the fan's box
// and its numbers, each word's first and last line, the row's places. The lines are measured again when the panel's
// width or the words' font changes, and drawn again (stroke-dashoffset) when what they say changes: while a newly
// loved title's read and recommendations are on their way they step back, then draw in, left to right.
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

export type ThreadWord = { key: string; ink: string }

export type ThreadsInput = {
	/** The read's words, in the sentence's order. */
	words: readonly ThreadWord[]
	/** For every place in the row, left to right: the words (keys) its recommendation is tied to; null: an empty place. */
	ties: readonly (readonly string[] | null)[]
	/** How many loved posters stand in the fan, and how many apart, under it. */
	fan: { group: number; apart: number }
}

/** What a pointer or the focus is on: a word, or a place in the row. */
export type Hot = { word: string | null; at: number | null }

type Dot = { x: number; y: number; at: number }
type Line = {
	key: string
	ink: string | null
	/** Out of the fan, into the word. */
	a: string | null
	/** From the word to its last dot. */
	b: string | null
	/** From the word to the dot at one place. */
	to: Map<number, string>
	bead: { x: number; y: number } | null
	dots: Dot[]
}
type Geo = { w: number; h: number; lines: Line[] }

/** Under the row: where the first word's line runs, and how far apart the lines are (y1.css reserves the strip). */
const LANE = 14
const LANE_GAP = 8
/** A frame's padding around its card (y1.css `.y1-frame`), and the card's own edge around its 2:3 poster. */
const FRAME = 5
const CARD = 4

const r1 = (value: number) => Math.round(value * 10) / 10

/** An element's layout box inside `root` (transforms don't count, so a gliding element is read where it will stand). */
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

function measure(root: HTMLElement, input: ThreadsInput): Geo | null {
	const fan = root.querySelector<HTMLElement>("[data-y1-fan]")
	const read = root.querySelector<HTMLElement>("[data-y1-read]")
	const mini = fan?.querySelector<HTMLElement>("[data-y1-keep]")
	const slots = [...root.querySelectorAll<HTMLElement>("[data-y1-slots] > li")].filter((li) => li.offsetParent)
	if (!fan || !read || !mini || !slots.length || !input.fan.group) return null

	// The fan, by the sheet's own numbers (y1.css `.y1-fan`).
	const fanAt = boxIn(fan, root)
	const style = getComputedStyle(fan)
	const maxStep = Number.parseFloat(style.getPropertyValue("--y1-fan-max")) || 40
	const gap = Number.parseFloat(style.getPropertyValue("--y1-fan-gap")) || 12
	const inset = Number.parseFloat(style.getPropertyValue("--y1-fan-in")) || 0
	const outset = Number.parseFloat(style.getPropertyValue("--y1-fan-out")) || 0
	const W = fan.offsetWidth
	const w = mini.offsetWidth
	const h = mini.offsetHeight
	const span = Math.max(0, input.fan.group - 1)
	const room = W - inset - outset - w
	const step = Math.min(maxStep, room / Math.max(1, span))
	const rows = input.fan.apart ? 2 : 1
	const top = fanAt.y + ((2 - rows) * (h + gap)) / 2
	const out = { x: fanAt.x + inset + (room + span * step) / 2 + w + 1, y: top + h * 0.46 }
	const foot = { x: fanAt.x + W / 2, y: top + rows * h + (rows - 1) * gap + 5 }

	// The row's places.
	const first = boxIn(slots[0], root)
	const under = first.y + (slots[0].offsetWidth - FRAME * 2 - CARD * 2) * 1.5 + CARD * 2 + FRAME * 2
	const edge = first.x - 9
	const centers = slots.map((li) => boxIn(li, root).x + li.offsetWidth / 2)
	const column = boxIn(read, root).x + read.offsetWidth
	// Where the lines start down to the strip: past the sentence's longest line, so none of them crosses a word. A
	// short sentence leaves them a long, easy fall.
	const text = read.querySelector<HTMLElement>(".y1-read-text")
	let widest = 0
	if (text) {
		const all = document.createRange()
		all.selectNodeContents(text)
		const left = text.getBoundingClientRect().left
		for (const rect of all.getClientRects()) widest = Math.max(widest, rect.right - left)
	}
	const right = Math.min(column, (text ? boxIn(text, root).x : column) + widest + 22)

	const lines: Line[] = []
	const count = input.words.length
	input.words.forEach((word, k) => {
		const block = read.querySelector<HTMLElement>(`[data-y1-word="${word.key}"]`)
		if (!block) return
		const at = boxIn(block, root)
		const own = block.getBoundingClientRect()
		const range = document.createRange()
		range.selectNodeContents(block)
		const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
		if (!rects.length) return
		// The word's own height (its comma is set smaller): its first and its last line.
		const tall = Math.max(...rects.map((rect) => rect.height))
		const words = rects.filter((rect) => rect.height > tall - 2)
		const firstTop = Math.min(...words.map((rect) => rect.top))
		const lastTop = Math.max(...words.map((rect) => rect.top))
		const head = words.find((rect) => rect.top === firstTop) ?? words[0]
		const lastLine = rects.filter((rect) => Math.abs(rect.top + rect.height / 2 - (lastTop + tall / 2)) < tall / 2)
		const middle = (rect: { top: number; height: number }) => at.y + rect.top - own.top + rect.height * 0.54
		const entry = { x: at.x + head.left - own.left - 11, y: middle(head) }
		const exit = {
			x: Math.min(right - 4, at.x + Math.max(...lastLine.map((rect) => rect.right)) - own.left + 9),
			y: middle({ top: lastTop, height: tall }),
		}

		const from = { x: out.x, y: out.y + (k - (count - 1) / 2) * 7 }
		const ex = entry.x - 5
		const bend = Math.max(10, (ex - from.x) * 0.5)
		const a = `M${r1(from.x)} ${r1(from.y)}C${r1(from.x + bend)} ${r1(from.y)} ${r1(ex - bend)} ${r1(entry.y)} ${r1(ex)} ${r1(entry.y)}`

		const lane = under + LANE + k * LANE_GAP
		const fall = (edge - right) * 0.55
		const run = (to: number) =>
			`M${r1(exit.x)} ${r1(exit.y)}L${r1(right)} ${r1(exit.y)}C${r1(right + fall)} ${r1(exit.y)} ${r1(edge - fall)} ${r1(lane)} ${r1(edge)} ${r1(lane)}L${r1(to)} ${r1(lane)}`
		const stops = input.ties.flatMap((tied, place) => (tied?.includes(word.key) && place < centers.length ? [place] : []))
		lines.push({
			key: word.key,
			ink: word.ink,
			a,
			b: stops.length ? run(centers[stops[stops.length - 1]]) : null,
			to: new Map(stops.map((place) => [place, run(centers[place])])),
			bead: entry,
			dots: stops.map((place) => ({ x: r1(centers[place]), y: r1(lane), at: place })),
		})
	})

	// Straight from a loved title: the pale line along the bottom.
	const bare = input.ties.flatMap((tied, place) => (tied && !tied.length && place < centers.length ? [place] : []))
	if (bare.length) {
		const lane = under + LANE + 3 * LANE_GAP + 2
		const run = (to: number) =>
			`M${r1(foot.x)} ${r1(foot.y)}Q${r1(foot.x)} ${r1(lane)} ${r1(foot.x + Math.min(34, lane - foot.y))} ${r1(lane)}L${r1(to)} ${r1(lane)}`
		lines.push({
			key: "",
			ink: null,
			a: null,
			b: run(centers[bare[bare.length - 1]]),
			to: new Map(bare.map((place) => [place, run(centers[place])])),
			bead: null,
			dots: bare.map((place) => ({ x: r1(centers[place]), y: r1(lane), at: place })),
		})
	}
	return { w: root.offsetWidth, h: root.offsetHeight, lines }
}

export function Threads({
	root,
	input,
	signature,
	settled,
	hot,
}: {
	/** The flow's box: the lines are drawn over it. */
	root: RefObject<HTMLElement | null>
	input: ThreadsInput
	/** What the lines say (the loved titles, the words, the row and its ties): a change draws them again. */
	signature: string
	/** The read and the recommendations for what is loved are there. */
	settled: boolean
	hot: Hot
}) {
	const [geo, setGeo] = useState<Geo | null>(null)
	const [drawn, setDrawn] = useState({ turn: 0, signature: "" })
	const latest = useRef(input)
	latest.current = input

	// What they say changed: once it has settled (and the sentence has taken its new shape), draw them again.
	useEffect(() => {
		if (!settled) return
		const timer = window.setTimeout(() => {
			const el = root.current
			setGeo(el ? measure(el, latest.current) : null)
			setDrawn((was) => ({ turn: was.turn + 1, signature }))
		}, 170)
		return () => window.clearTimeout(timer)
	}, [signature, settled, root])
	const pending = !settled || drawn.signature !== signature

	// The panel's width or the words' font changed: the same lines, where things stand now.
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
		const read = el.querySelector("[data-y1-read]")
		if (read) watch.observe(read)
		document.fonts?.ready.then(again).catch(() => {})
		return () => watch.disconnect()
	}, [root])

	// What was last pointed at: its line keeps its shape while its light goes out.
	const last = useRef<Hot>(hot)
	if (hot.word !== null || hot.at !== null) last.current = hot
	const lit = hot.word !== null || hot.at !== null ? hot : null
	const shape = last.current
	const tiedAt = (at: number | null) => (at === null ? null : (input.ties[at] ?? null))

	if (!geo) return null
	return (
		<svg
			className="y1-threads"
			width={geo.w}
			height={geo.h}
			viewBox={`0 0 ${geo.w} ${geo.h}`}
			aria-hidden
			data-y1-threads={drawn.turn}
			{...(pending ? { "data-y1-pending": "" } : {})}
		>
			{geo.lines.map((line, k) => {
				const of = (which: Hot | null) =>
					!!which &&
					(which.word !== null
						? which.word === line.key
						: line.key
							? !!tiedAt(which.at)?.includes(line.key)
							: tiedAt(which.at)?.length === 0)
				const on = of(lit)
				// Lit from a recommendation, the line is lit up to that one's dot.
				const upTo = of(shape) && shape.word === null && shape.at !== null ? (line.to.get(shape.at) ?? line.b) : line.b
				return (
					<g
						key={`${drawn.turn}:${line.key}`}
						className={line.ink ? "y1-thread" : "y1-thread y1-thread-bare"}
						style={{ "--y1-ink": line.ink ?? undefined, "--y1-k": k } as CSSProperties}
						data-y1-thread={line.key || "bare"}
						{...(on ? { "data-y1-lit": "" } : {})}
					>
						{line.a && <path className="y1-th y1-th-a" d={line.a} pathLength={1} />}
						{line.b && <path className="y1-th y1-th-b" d={line.b} pathLength={1} />}
						{line.a && <path className="y1-th-lit" d={line.a} />}
						{upTo && <path className="y1-th-lit" d={upTo} />}
						{line.bead && <circle className="y1-bead" cx={r1(line.bead.x)} cy={r1(line.bead.y)} r={2.75} />}
						{line.dots.map((dot) => (
							<circle
								key={dot.at}
								className="y1-dot"
								cx={dot.x}
								cy={dot.y}
								r={4}
								style={{ "--y1-at": dot.at } as CSSProperties}
								{...(on && (lit?.word !== null || lit?.at === dot.at) ? { "data-y1-lit": "" } : {})}
							/>
						))}
					</g>
				)
			})}
		</svg>
	)
}

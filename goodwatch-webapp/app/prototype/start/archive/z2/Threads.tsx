// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z2, "Side by side": the threads, top to bottom.
// The taste's flow is drawn as a small tree. One fine curve per trait, in the trait's own color:
// - out of the foot of the fan of loved posters, down into the trait's words (it ends in a bead over them);
// - on from under the words, one curve to every recommendation that really has the trait: it ends in a dot on the
//   rim of the lit tray, right over that card. A card has two threads at most.
// A recommendation with none of the read's traits gets no thread. On a phone, where the recommendations are a rail
// that scrolls sideways, the lower threads are short drops to the rim, and each card carries its traits as dots.
// So the lines are the why, they are few, and none of them crosses a poster or a word: they run in the two gaps
// between the three parts.
// Where things stand is measured (layout positions only, so nothing that is gliding is read mid-way). The lines are
// measured again when the panel's width or the words' font changes, and drawn again (stroke-dashoffset) when what
// they say changes: while a newly loved title's read and recommendations are on their way they step back, then
// draw in, top to bottom.
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

export type ThreadWord = { key: string; ink: string }

export type ThreadsInput = {
	/** The read's traits, in the sentence's order. */
	words: readonly ThreadWord[]
	/** For every place in the row, left to right: the traits (keys) its recommendation is tied to; null: an empty place. */
	ties: readonly (readonly string[] | null)[]
	/** How many loved posters stand in the fan. */
	fan: number
	/** The recommendations are a rail: the lower threads are drops to the rim. */
	drops: boolean
}

/** What a pointer or the focus is on: a word, or a place in the row. */
export type Hot = { word: string | null; at: number | null }

type Out = { at: number; d: string; x: number; y: number }
type Line = {
	key: string
	ink: string
	/** Out of the fan, into the words. */
	a: string
	bead: { x: number; y: number }
	/** From under the words to each recommendation that has the trait (or one drop to the rim). */
	outs: Out[]
}
type Geo = { w: number; h: number; lines: Line[] }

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

/** A curve that leaves straight down and arrives straight down: an S when the ends stand apart, a line when not. */
function fall(x0: number, y0: number, x1: number, y1: number): string {
	const bend = (y1 - y0) * 0.58
	return `M${r1(x0)} ${r1(y0)}C${r1(x0)} ${r1(y0 + bend)} ${r1(x1)} ${r1(y1 - bend)} ${r1(x1)} ${r1(y1)}`
}

function measure(root: HTMLElement, input: ThreadsInput): Geo | null {
	const fan = root.querySelector<HTMLElement>("[data-z2-fan]")
	const rim = root.querySelector<HTMLElement>("[data-z2-rim]")
	const slots = [...root.querySelectorAll<HTMLElement>("[data-z2-slots] > li")].filter((li) => li.offsetParent)
	if (!fan || !rim || !input.fan || !input.words.length) return null

	const fanAt = boxIn(fan, root)
	const foot = { x: fanAt.x + fan.offsetWidth / 2, y: fanAt.y + fan.offsetHeight + 8 }
	const rimY = boxIn(rim, root).y
	const centers = slots.map((li) => boxIn(li, root).x + li.offsetWidth / 2)

	// Where each trait's words stand: their column's middle, their top and their foot.
	const columns = input.words.flatMap((word) => {
		const cells = [...root.querySelectorAll<HTMLElement>(`[data-z2-cell="${word.key}"]`)].filter((cell) => cell.offsetHeight > 0)
		const main = cells.find((cell) => cell.dataset.z2Part === "word")
		if (!main) return []
		const boxes = cells.map((cell) => ({ ...boxIn(cell, root), h: cell.offsetHeight }))
		const at = boxIn(main, root)
		return [
			{
				word,
				x: at.x + main.offsetWidth / 2,
				top: Math.min(...boxes.map((box) => box.y)),
				bottom: Math.max(...boxes.map((box) => box.y + box.h)),
			},
		]
	})
	if (!columns.length) return null

	const count = columns.length
	const lines: Line[] = columns.map((column, k) => {
		const key = column.word.key
		const bead = { x: column.x, y: column.top - 7 }
		const a = fall(foot.x + (k - (count - 1) / 2) * 7, foot.y, bead.x, bead.y - 4)
		const from = column.bottom + 5
		let outs: Out[]
		if (input.drops) {
			outs = [{ at: -1, d: `M${r1(column.x)} ${r1(from)}L${r1(column.x)} ${r1(rimY)}`, x: r1(column.x), y: r1(rimY) }]
		} else {
			const stops = input.ties.flatMap((tied, place) => (tied?.includes(key) && place < centers.length ? [place] : []))
			outs = stops.map((place, j) => {
				const tied = input.ties[place] ?? []
				// Two threads into one card stand side by side on the rim, in the read's order.
				const x = centers[place] + (tied.indexOf(key) - (tied.length - 1) / 2) * 12
				const x0 = column.x + (j - (stops.length - 1) / 2) * 5
				return { at: place, d: fall(x0, from, x, rimY), x: r1(x), y: r1(rimY) }
			})
		}
		return { key, ink: column.word.ink, a, bead, outs }
	})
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

	// What they say changed: once it has settled (and the words have taken their new shape), draw them again.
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
		const read = el.querySelector("[data-z2-read]")
		if (read) watch.observe(read)
		document.fonts?.ready.then(again).catch(() => {})
		return () => watch.disconnect()
	}, [root])

	if (!geo) return null
	const lit = hot.word !== null || hot.at !== null ? hot : null
	return (
		<svg
			className="z2-threads"
			width={geo.w}
			height={geo.h}
			viewBox={`0 0 ${geo.w} ${geo.h}`}
			aria-hidden
			data-z2-threads={drawn.turn}
			{...(pending ? { "data-z2-pending": "" } : {})}
		>
			{geo.lines.map((line, k) => {
				// Lit by its word, whole; by a recommendation, down to that one's dot.
				const whole = lit?.word === line.key
				const one = lit && lit.word === null ? line.outs.find((out) => out.at === lit.at) : undefined
				const on = whole || !!one
				return (
					<g
						key={`${drawn.turn}:${line.key}`}
						className="z2-thread"
						style={{ "--z2-ink": line.ink, "--z2-k": k } as CSSProperties}
						data-z2-thread={line.key}
						{...(on ? { "data-z2-lit": "" } : {})}
					>
						<path className="z2-th z2-th-a" d={line.a} pathLength={1} />
						{line.outs.map((out, j) => {
							const hot = whole || one === out
							return (
								<path
									key={out.at}
									className="z2-th z2-th-b"
									d={out.d}
									pathLength={1}
									style={{ "--z2-j": j } as CSSProperties}
									{...(hot ? { "data-z2-lit": "" } : {})}
								/>
							)
						})}
						<circle className="z2-bead" cx={r1(line.bead.x)} cy={r1(line.bead.y)} r={2.5} />
						{line.outs.map((out, j) => (
							<circle
								key={out.at}
								className="z2-dot"
								cx={out.x}
								cy={out.y}
								r={3.25}
								style={{ "--z2-j": j } as CSSProperties}
								{...(whole || one === out ? { "data-z2-lit": "" } : {})}
							/>
						))}
					</g>
				)
			})}
		</svg>
	)
}

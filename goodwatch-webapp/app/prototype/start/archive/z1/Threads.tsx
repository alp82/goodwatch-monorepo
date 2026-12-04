// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z1 (from y1): the threads, on a wide screen.
// The flow is drawn. One fine line per trait of the taste, in the trait's own color:
// - out of the fan of loved posters into the trait's line of the sentence (it ends in a bead before the line);
// - on from the line's end, down past the sentence and under the row of recommendations, where it is pinned to the
//   foot of every recommendation that has that trait and hangs loose between two pins, like a string of lights. A
//   trait's thread ends at its last pin.
// Round 7: y1 ran each thread along a straight lane of its own under the cards, a bead under every stop, which read
// like a transit map and took 48 px of height. Hung from the cards the threads need 30 px, cross each other the way
// strings do, and each ends on the card it is about.
// A recommendation that comes straight from a loved title, with none of the read's traits, hangs on a pale thread
// of its own that leaves the fan at its foot.
// None of them crosses a poster: they run in the gaps between the three parts and in the strip under the row.
// Where things stand is measured (layout positions only, so nothing that is gliding is read mid-way): the fan's box
// and its numbers, each trait's line, the row's places. The threads are measured again when the panel's width or the
// words' font changes, and drawn again (stroke-dashoffset) when what they say changes: while a newly loved title's
// read and recommendations are on their way they step back, then draw in, left to right.
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

export type ThreadWord = { key: string; ink: string }

export type ThreadsInput = {
	/** The read's traits, in the sentence's order. */
	words: readonly ThreadWord[]
	/** For every place in the row, left to right: the words (keys) its recommendation is tied to; null: an empty place. */
	ties: readonly (readonly string[] | null)[]
	/** How many loved posters stand in the fan. */
	fan: number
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

/** Under the row: how far under the cards a thread comes in, how deep it hangs between two pins, and the step
    from one trait's thread to the next (z1.css reserves the strip: `--z1-under`). */
const LANE = 6
const LANE_GAP = 5
const SAG = 13
const SAG_GAP = 6
/** Two threads pinned to one card stand this far apart. */
const PIN_GAP = 14
/** A card in its frame: the poster is 8 px narrower than the card, the card 10 px taller than the 2:3 poster (a
    frame's padding around the card is the sheet's `--z1-fp`; the sheet's places use the same sum). */
const POSTER_EDGE = 8
const CARD_EDGE = 10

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
	const fan = root.querySelector<HTMLElement>("[data-z1-fan]")
	const read = root.querySelector<HTMLElement>("[data-z1-read]")
	const mini = fan?.querySelector<HTMLElement>("[data-z1-keep]")
	const slots = [...root.querySelectorAll<HTMLElement>("[data-z1-slots] > li")].filter((li) => li.offsetParent)
	if (!fan || !read || !mini || !slots.length || !input.fan) return null

	// The fan, by the sheet's own numbers (z1.css `.z1-fan`).
	const fanAt = boxIn(fan, root)
	const style = getComputedStyle(fan)
	const maxStep = Number.parseFloat(style.getPropertyValue("--z1-fan-max")) || 34
	const inset = Number.parseFloat(style.getPropertyValue("--z1-fan-in")) || 0
	const outset = Number.parseFloat(style.getPropertyValue("--z1-fan-out")) || 0
	const W = fan.offsetWidth
	const w = mini.offsetWidth
	const h = mini.offsetHeight
	const span = Math.max(0, input.fan - 1)
	const room = W - inset - outset - w
	const step = Math.min(maxStep, room / Math.max(1, span))
	const out = { x: fanAt.x + inset + (room + span * step) / 2 + w + 1, y: fanAt.y + h * 0.46 }
	const foot = { x: fanAt.x + W / 2, y: fanAt.y + h + 5 }

	// The row's places: a thread is pinned to a frame's foot.
	const frame = Number.parseFloat(getComputedStyle(slots[0]).getPropertyValue("--z1-fp")) || 4
	const first = boxIn(slots[0], root)
	const under = first.y + (slots[0].offsetWidth - frame * 2 - POSTER_EDGE) * 1.5 + CARD_EDGE + frame * 2
	const edge = first.x - 6
	const centers = slots.map((li) => boxIn(li, root).x + li.offsetWidth / 2)
	const column = boxIn(read, root).x + read.offsetWidth
	// Where the threads start down to the strip: past the sentence's longest line, so none of them crosses a word. A
	// short sentence leaves them a long, easy fall.
	const text = read.querySelector<HTMLElement>(".z1-read-text")
	let widest = 0
	if (text) {
		const all = document.createRange()
		all.selectNodeContents(text)
		const left = text.getBoundingClientRect().left
		for (const rect of all.getClientRects()) widest = Math.max(widest, rect.right - left)
	}
	const right = Math.min(column, (text ? boxIn(text, root).x : column) + widest + 18)

	/** Where a trait's thread is pinned on the card at `place`: two threads on one card stand side by side. */
	const pinAt = (place: number, key: string) => {
		const tied = input.ties[place] ?? []
		const j = Math.max(0, tied.indexOf(key))
		return { x: centers[place] + (j - (tied.length - 1) / 2) * PIN_GAP, y: under + 1 }
	}
	/** From `from` under the row to every pin in turn, hanging between them; the way up to each pin, by place. */
	const hang = (lead: string, from: { x: number; y: number }, stops: readonly number[], key: string, sag: number) => {
		const to = new Map<number, string>()
		const dots: Dot[] = []
		let path = lead
		let at = from
		stops.forEach((place, n) => {
			const pin = pinAt(place, key)
			const reach = Math.min(46, (pin.x - at.x) * 0.3)
			// Every stretch hangs: the first from where the thread comes in under the row, the others from pin to pin.
			const low = under + sag
			path += `C${r1(at.x + reach)} ${r1(n ? low : Math.max(at.y, low - 4))} ${r1(pin.x - reach)} ${r1(low)} ${r1(pin.x)} ${r1(pin.y)}`
			to.set(place, path)
			dots.push({ x: r1(pin.x), y: r1(pin.y), at: place })
			at = pin
		})
		return { path, to, dots }
	}

	const lines: Line[] = []
	const count = input.words.length
	input.words.forEach((word, k) => {
		const block = read.querySelector<HTMLElement>(`[data-z1-word="${word.key}"]`)
		if (!block) return
		const at = boxIn(block, root)
		const own = block.getBoundingClientRect()
		const range = document.createRange()
		range.selectNodeContents(block)
		const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
		if (!rects.length) return
		// The trait's own words stand taller than the plain ones that lead into them: their first and last line.
		const tall = Math.max(...rects.map((rect) => rect.height))
		const words = rects.filter((rect) => rect.height > tall - 2)
		const firstTop = Math.min(...words.map((rect) => rect.top))
		const lastTop = Math.max(...words.map((rect) => rect.top))
		const head = words.find((rect) => rect.top === firstTop) ?? words[0]
		const lastLine = rects.filter((rect) => Math.abs(rect.top + rect.height / 2 - (lastTop + tall / 2)) < tall / 2)
		const middle = (rect: { top: number; height: number }) => at.y + rect.top - own.top + rect.height * 0.54
		// The bead stands before the line (the plain words that lead into the trait's are part of it).
		const entry = { x: at.x - 10, y: middle(head) }
		const exit = {
			x: Math.min(right - 4, at.x + Math.max(...lastLine.map((rect) => rect.right)) - own.left + 8),
			y: middle({ top: lastTop, height: tall }),
		}

		const from = { x: out.x, y: out.y + (k - (count - 1) / 2) * 7 }
		const ex = entry.x - 5
		const bend = Math.max(8, (ex - from.x) * 0.5)
		const a = `M${r1(from.x)} ${r1(from.y)}C${r1(from.x + bend)} ${r1(from.y)} ${r1(ex - bend)} ${r1(entry.y)} ${r1(ex)} ${r1(entry.y)}`

		const stops = input.ties.flatMap((tied, place) => (tied?.includes(word.key) && place < centers.length ? [place] : []))
		const lane = under + LANE + k * LANE_GAP
		const fall = (edge - right) * 0.55
		const lead = `M${r1(exit.x)} ${r1(exit.y)}L${r1(right)} ${r1(exit.y)}C${r1(right + fall)} ${r1(exit.y)} ${r1(edge - fall)} ${r1(lane)} ${r1(edge)} ${r1(lane)}`
		const hung = hang(lead, { x: edge, y: lane }, stops, word.key, SAG + k * SAG_GAP)
		lines.push({
			key: word.key,
			ink: word.ink,
			a,
			b: stops.length ? hung.path : null,
			to: hung.to,
			bead: entry,
			dots: hung.dots,
		})
	})

	// Straight from a loved title: the pale thread, out of the fan's foot.
	const bare = input.ties.flatMap((tied, place) => (tied && !tied.length && place < centers.length ? [place] : []))
	if (bare.length) {
		const lane = under + LANE + 3 * LANE_GAP + 3
		const turn = Math.min(30, Math.max(8, lane - foot.y))
		const lead = `M${r1(foot.x)} ${r1(foot.y)}Q${r1(foot.x)} ${r1(lane)} ${r1(foot.x + turn)} ${r1(lane)}L${r1(edge)} ${r1(lane)}`
		const hung = hang(lead, { x: edge, y: lane }, bare, "", SAG + 3 * SAG_GAP)
		lines.push({ key: "", ink: null, a: null, b: hung.path, to: hung.to, bead: null, dots: hung.dots })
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
		const read = el.querySelector("[data-z1-read]")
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
			className="z1-threads"
			width={geo.w}
			height={geo.h}
			viewBox={`0 0 ${geo.w} ${geo.h}`}
			aria-hidden
			data-z1-threads={drawn.turn}
			{...(pending ? { "data-z1-pending": "" } : {})}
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
						className={line.ink ? "z1-thread" : "z1-thread z1-thread-bare"}
						style={{ "--z1-ink": line.ink ?? undefined, "--z1-k": k } as CSSProperties}
						data-z1-thread={line.key || "bare"}
						{...(on ? { "data-z1-lit": "" } : {})}
					>
						{line.a && <path className="z1-th z1-th-a" d={line.a} pathLength={1} />}
						{line.b && <path className="z1-th z1-th-b" d={line.b} pathLength={1} />}
						{line.a && <path className="z1-th-lit" d={line.a} />}
						{upTo && <path className="z1-th-lit" d={upTo} />}
						{line.bead && <circle className="z1-bead" cx={r1(line.bead.x)} cy={r1(line.bead.y)} r={2.5} />}
						{line.dots.map((dot) => (
							<circle
								key={dot.at}
								className="z1-dot"
								cx={dot.x}
								cy={dot.y}
								r={3.5}
								style={{ "--z1-at": dot.at } as CSSProperties}
								{...(on && (lit?.word !== null || lit?.at === dot.at) ? { "data-z1-lit": "" } : {})}
							/>
						))}
					</g>
				)
			})}
		</svg>
	)
}

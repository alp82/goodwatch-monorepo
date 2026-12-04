// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": the weave.
// The page reads top to bottom as cause, why, effect, and the threads are what ties the three layers together:
// - UP: from under every loved poster of the top row (and of the "Loved earlier" stack at its left) a thread runs
//   down into each trait word of the taste that this title has;
// - DOWN: from under each trait word a thread falls to every recommendation that has that trait itself.
// A thread has its word's color. All threads of a word meet at the word (above it, under it), so five loved titles
// and three traits read as three bundles, not fifteen lines. They are thin and quiet until a word, a loved poster or
// a recommendation is pointed at: then that one's threads light up. Nothing is ever dimmed.
// No thread crosses a poster: they only run in the two gaps between the rows and the band. Where the sentence stands
// on one line (a wide screen) a thread runs into the band, right to its word. Where it takes two or three lines (a
// phone) a thread would have to cross the other lines, so it ends on the band's edge instead, on a small port in the
// word's color, over (or under) the word.
// Where things stand is measured from layout positions (so nothing that is gliding or lifted is read mid-way), minus
// how far a rail is scrolled: a thread follows its poster while the rail scrolls, and fades out when its poster
// leaves the rail's view (it never points at nothing). They are measured again when the flow's size or the words'
// font changes, and drawn in again (up first, then down) when what they say changes.
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

export type WeaveWord = { key: string; ink: string }

export type WeaveInput = {
	/** The read's trait words, in the sentence's order. */
	words: readonly WeaveWord[]
	/** Every loved title, and the trait words (keys) it has itself. */
	from: readonly { key: string; words: readonly string[] }[]
	/** For every place of the bottom row, left to right: the words its recommendation is tied to; null: empty. */
	to: readonly (readonly string[] | null)[]
}

/** What a pointer or the focus is on: a word, a loved title, or a place in the bottom row. */
export type Hot = { word: string | null; from: string | null; at: number | null }
export const NO_HOT: Hot = { word: null, from: null, at: null }

type Thread = {
	id: string
	side: "up" | "down"
	word: string
	ink: string
	/** The loved title it comes from (up), or the place it goes to (down). */
	from: string | null
	at: number | null
	d: string
	/** Its poster is outside its rail's view. */
	off: boolean
	bead: { x: number; y: number } | null
	/** Its place among the words: a later word's threads draw in a little later. */
	k: number
}
type Port = { id: string; ink: string; x: number; y: number }
type Geo = { w: number; h: number; threads: Thread[]; ports: Port[] }

/** Ports on one edge of the band stand at least this far apart. */
const PORT_GAP = 15

const r1 = (value: number) => Math.round(value * 10) / 10

/**
 * An element's layout box inside `root`: transforms don't count (a lifted or gliding element is read where it
 * stands), a scrolled rail does.
 */
function boxIn(el: HTMLElement, root: HTMLElement): { x: number; y: number } {
	let x = 0
	let y = 0
	let node: HTMLElement | null = el
	while (node && node !== root) {
		x += node.offsetLeft
		y += node.offsetTop
		node = node.offsetParent as HTMLElement | null
		if (node && node !== root) {
			x -= node.scrollLeft
			y -= node.scrollTop
		}
	}
	return { x, y }
}

/** The stretch of the flow a rail shows: a poster whose middle is outside it is out of view. */
function viewOf(el: HTMLElement, root: HTMLElement, cache: Map<HTMLElement, { left: number; right: number }>) {
	const rail = el.closest<HTMLElement>("[data-z3-clip]")
	if (!rail || !root.contains(rail)) return null
	const had = cache.get(rail)
	if (had) return had
	const style = getComputedStyle(rail)
	const left = boxIn(rail, root).x + (Number.parseFloat(style.paddingLeft) || 0)
	const view = { left, right: left + rail.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0) }
	cache.set(rail, view)
	return view
}

function measure(root: HTMLElement, input: WeaveInput): Geo | null {
	const band = root.querySelector<HTMLElement>("[data-z3-read]")
	if (!band || !input.words.length) return null
	const views = new Map<HTMLElement, { left: number; right: number }>()

	// The words: where a thread enters one (over its first line) and leaves it (under its last).
	const words = new Map<string, { k: number; ink: string; in: { x: number; y: number }; out: { x: number; y: number } }>()
	input.words.forEach((word, k) => {
		const block = band.querySelector<HTMLElement>(`[data-z3-word="${word.key}"]`)
		const text = block?.querySelector<HTMLElement>("[data-z3-q]")
		if (!block || !text) return
		const at = boxIn(block, root)
		const own = block.getBoundingClientRect()
		const range = document.createRange()
		range.selectNodeContents(text)
		const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
		if (!rects.length) return
		const first = rects.reduce((a, b) => (b.top < a.top - 2 ? b : a))
		const last = rects.reduce((a, b) => (b.top > a.top + 2 ? b : a))
		words.set(word.key, {
			k,
			ink: word.ink,
			in: { x: at.x + first.left - own.left + first.width / 2, y: at.y + first.top - own.top + first.height * 0.12 },
			out: { x: at.x + last.left - own.left + last.width / 2, y: at.y + last.bottom - own.top - last.height * 0.04 },
		})
	})
	if (!words.size) return null

	// The sentence takes more than one line: the threads end on the band's edges, on a port per word.
	const ports: Port[] = []
	const say = band.querySelector<HTMLElement>("[data-z3-say]")
	const strip = band.closest<HTMLElement>("[data-z3-taste]")
	if (say && strip && say.offsetHeight > (Number.parseFloat(getComputedStyle(say).lineHeight) || 24) * 1.5) {
		const top = boxIn(strip, root)
		const left = boxIn(band, root).x
		const edge = (side: "in" | "out", y: number) => {
			const row = [...words.entries()].sort((a, b) => a[1][side].x - b[1][side].x)
			let reach = left + 6
			for (const [key, word] of row) {
				const x = Math.max(reach, word[side].x)
				reach = x + PORT_GAP
				word[side] = { x, y }
				ports.push({ id: `${side}:${key}`, ink: word.ink, x: r1(x), y: r1(y) })
			}
			// Pushed past the sentence's room: the whole edge moves back.
			const over = reach - PORT_GAP - (left + band.offsetWidth - 6)
			if (over > 0)
				for (const [key, word] of row) {
					word[side].x -= over
					const port = ports.find((one) => one.id === `${side}:${key}`)
					if (port) port.x = r1(word[side].x)
				}
		}
		edge("in", top.y + 1)
		edge("out", top.y + strip.offsetHeight - 1)
	}

	const threads: Thread[] = []

	// Up: out of a loved poster's foot, into the words it has.
	for (const loved of input.from) {
		const el = root.querySelector<HTMLElement>(`[data-z3-from="${loved.key}"]`)
		if (!el) continue
		const at = boxIn(el, root)
		const ax = Number(el.dataset.z3Ax)
		const center = at.x + (Number.isFinite(ax) && el.dataset.z3Ax ? ax : el.offsetWidth / 2)
		const foot = at.y + el.offsetHeight + (Number(el.dataset.z3Ay) || 0)
		const view = viewOf(el, root, views)
		const off = !!view && (center < view.left + 12 || center > view.right - 12)
		const mine = input.words.filter((word) => loved.words.includes(word.key) && words.has(word.key))
		mine.forEach((word, j) => {
			const to = words.get(word.key)
			if (!to) return
			let x = center + (j - (mine.length - 1) / 2) * 6
			if (view) x = Math.min(view.right, Math.max(view.left, x))
			const dy = to.in.y - foot
			// Each word's bundle travels at its own height, so two colors never lie on one another for long.
			const a = 0.42 + to.k * 0.16
			threads.push({
				id: `u:${loved.key}:${word.key}`,
				side: "up",
				word: word.key,
				ink: word.ink,
				from: loved.key,
				at: null,
				d: `M${r1(x)} ${r1(foot)}C${r1(x)} ${r1(foot + dy * a)} ${r1(to.in.x)} ${r1(to.in.y - dy * 0.82)} ${r1(to.in.x)} ${r1(to.in.y)}`,
				off,
				bead: { x: r1(x), y: r1(foot + 1) },
				k: to.k,
			})
		})
	}

	// Down: out from under a word, onto the recommendations tied to it.
	const slots = [...root.querySelectorAll<HTMLElement>("[data-z3-slot]")].filter((li) => li.offsetParent)
	input.to.forEach((tied, place) => {
		const slot = slots[place]
		if (!tied || !slot) return
		const at = boxIn(slot, root)
		const center = at.x + slot.offsetWidth / 2
		const view = viewOf(slot, root, views)
		const off = !!view && (center < view.left + 12 || center > view.right - 12)
		const mine = input.words.filter((word) => tied.includes(word.key) && words.has(word.key))
		mine.forEach((word, j) => {
			const from = words.get(word.key)
			if (!from) return
			let x = center + (j - (mine.length - 1) / 2) * 12
			if (view) x = Math.min(view.right, Math.max(view.left, x))
			const y = at.y - 3
			const dy = y - from.out.y
			const b = 0.26 + from.k * 0.1
			threads.push({
				id: `d:${place}:${word.key}`,
				side: "down",
				word: word.key,
				ink: word.ink,
				from: null,
				at: place,
				d: `M${r1(from.out.x)} ${r1(from.out.y)}C${r1(from.out.x)} ${r1(from.out.y + dy * 0.92)} ${r1(x)} ${r1(y - dy * b)} ${r1(x)} ${r1(y)}`,
				off,
				bead: null,
				k: from.k,
			})
		})
	})
	return { w: root.offsetWidth, h: root.offsetHeight, threads, ports }
}

export function Weave({
	root,
	input,
	signature,
	settled,
	wait,
	hot,
	away,
}: {
	/** The flow's box: the threads are drawn over it. */
	root: RefObject<HTMLElement | null>
	input: WeaveInput
	/** What the threads say (the row, the loved titles, the words, the ties): a change draws them again. */
	signature: string
	/** The read and the recommendations for what is loved are there. */
	settled: boolean
	/** ms to wait before drawing them again (a new row's posters are still coming up). */
	wait: number
	hot: Hot
	/** The band is pinned under the header: the threads would start at nothing, so they step back. */
	away: boolean
}) {
	const [geo, setGeo] = useState<Geo | null>(null)
	const [drawn, setDrawn] = useState({ turn: 0, signature: "" })
	const latest = useRef(input)
	latest.current = input
	const waits = useRef(wait)
	waits.current = wait

	// What they say changed: once it has settled (and the sentence has taken its new shape), draw them again.
	useEffect(() => {
		if (!settled) return
		const timer = window.setTimeout(() => {
			const el = root.current
			setGeo(el ? measure(el, latest.current) : null)
			setDrawn((was) => ({ turn: was.turn + 1, signature }))
		}, waits.current)
		return () => window.clearTimeout(timer)
	}, [signature, settled, root])
	const pending = !settled || drawn.signature !== signature

	// A rail scrolled, the flow's width or the words' font changed: the same threads, where things stand now.
	const quiet = useRef(pending)
	quiet.current = pending
	useEffect(() => {
		const el = root.current
		if (!el) return
		let frame = 0
		const again = () => {
			frame = 0
			if (!quiet.current) setGeo(measure(el, latest.current))
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(again)
		}
		// A scroll doesn't bubble, but it can be caught on its way down: one listener for both rails.
		el.addEventListener("scroll", later, { capture: true, passive: true })
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later)
		watch?.observe(el)
		const read = el.querySelector("[data-z3-read]")
		if (read) watch?.observe(read)
		document.fonts?.ready.then(later).catch(() => {})
		return () => {
			el.removeEventListener("scroll", later, { capture: true })
			watch?.disconnect()
			cancelAnimationFrame(frame)
		}
	}, [root])

	if (!geo) return null
	const lit = (thread: Thread) =>
		hot.word !== null
			? hot.word === thread.word
			: hot.from !== null
				? thread.side === "up" && thread.from === hot.from
				: hot.at !== null && thread.side === "down" && thread.at === hot.at
	return (
		<svg
			className="z3-weave"
			width={geo.w}
			height={geo.h}
			viewBox={`0 0 ${geo.w} ${geo.h}`}
			aria-hidden
			data-z3-weave={drawn.turn}
			{...(pending ? { "data-z3-pending": "" } : {})}
			{...(away ? { "data-z3-away": "" } : {})}
		>
			{geo.threads.map((thread) => (
				<g
					key={`${drawn.turn}:${thread.id}`}
					className="z3-thread"
					style={{ "--z3-ink": thread.ink, "--z3-k": thread.k } as CSSProperties}
					data-z3-thread={thread.id}
					data-z3-side={thread.side}
					{...(thread.off ? { "data-z3-off": "" } : {})}
					{...(lit(thread) ? { "data-z3-lit": "" } : {})}
				>
					<path className="z3-th" d={thread.d} pathLength={1} />
					<path className="z3-th-lit" d={thread.d} />
					{thread.bead && <circle className="z3-bead" cx={thread.bead.x} cy={thread.bead.y} r={2.25} />}
				</g>
			))}
			{geo.ports.map((port) => (
				<circle
					key={`${drawn.turn}:${port.id}`}
					className="z3-port"
					cx={port.x}
					cy={port.y}
					r={3.5}
					style={{ "--z3-ink": port.ink } as CSSProperties}
				/>
			))}
		</svg>
	)
}

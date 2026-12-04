// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5, "Your taste card": the taste, set in type.
// The kit's round 7 read (always two or three traits) is one sentence. Here it is a lockup, one trait per line:
//
//     You go for            small, quiet
//     eerie,                very large, in the trait's own color
//     absurdly funny,
//     open-ended
//     stories               small again
//
// Read top to bottom it is the sentence, word for word (only the full stop is dropped).
// Every trait is set as large as its own words allow: a short one ("eerie") at the lockup's largest size, a longer
// one as wide as the card, a long phrase ("something to say about society") on one row or over two rows it breaks
// into evenly, whichever sets the whole lockup larger. So nothing is ever cut or squeezed, and long phrases step
// down gracefully. When the lines together would be taller than their room (the card's height is fixed), the
// largest traits step down to one size until all fit.
// The sizes are worked out from the words' real widths (a canvas measures them in the card's own face) before
// anything is painted. When the read changes, a line that stays glides to its new place and size, a new one comes
// up (transform and opacity only).
import { useEffect, useMemo, useRef, useState } from "react"
import type { TasteRead } from "~/prototype/start/kit"
import { reducedMotion, useLayout } from "./model"

export type SayLine =
	| { kind: "small"; id: string; text: string }
	| { kind: "trait"; id: string; key: string; ink: string; text: string; tail: string }

/**
 * The sentence cut into lines at its traits: "You go for dark, funny stories about money and class." becomes
 * You go for / dark, / funny / stories about / money and class. A comma right after a trait stays on its line.
 */
export function linesOf(read: Pick<TasteRead, "traits" | "sentence">): SayLine[] {
	const hue = new Map(read.traits.map((trait) => [trait.key, trait.hue]))
	const out: SayLine[] = []
	const seen = new Map<string, number>()
	let plain = ""
	const flush = (last: boolean) => {
		const before = out[out.length - 1]
		let words = plain
		plain = ""
		if (before?.kind === "trait") {
			const cut = /^([,.;:!]*)\s*([\s\S]*)$/.exec(words)
			before.tail = cut?.[1] ?? ""
			words = cut?.[2] ?? ""
		}
		// The lockup ends without its full stop.
		if (last) {
			words = words.replace(/[.\s]+$/, "")
			if (before?.kind === "trait" && before.tail === ".") before.tail = ""
		}
		words = words.replace(/\s+/g, " ").trim()
		if (!words) return
		const nth = seen.get(words) ?? 0
		seen.set(words, nth + 1)
		out.push({ kind: "small", id: `s:${words}:${nth}`, text: words })
	}
	for (const part of read.sentence.parts) {
		if (!part.trait || out.some((line) => line.kind === "trait" && line.key === part.trait)) {
			plain += part.text
			continue
		}
		flush(false)
		out.push({ kind: "trait", id: `t:${part.trait}`, key: part.trait, ink: hue.get(part.trait) ?? "#e5e7eb", text: part.text, tail: "" })
	}
	flush(true)
	return out
}

// ---------------------------------------------------------------------------------------------------------
// The sizes

/** A trait as it is set: its size in px and its words in one or two rows. */
type Set = { size: number; rows: string[] }
type Sets = Record<string, Set>

/** A trait's rows stand this close (a share of the size). */
const LEADING = 1.03
/** The smallest a trait is ever set. */
const FLOOR = 17

let pen: CanvasRenderingContext2D | null = null
/** A measure of words in the card's display face, in em. */
function measurer(el: HTMLElement): (text: string) => number {
	const style = getComputedStyle(el)
	const spacing = Number.parseFloat(style.letterSpacing) / Number.parseFloat(style.fontSize) || 0
	pen ??= document.createElement("canvas").getContext("2d")
	const ctx = pen
	if (!ctx) return (text) => text.length * 0.55
	const font = `${style.fontWeight} 100px ${style.fontFamily}`
	return (text) => {
		ctx.font = font
		return ctx.measureText(text).width / 100 + text.length * spacing
	}
}

/** One way to set a trait: its words in one or two rows, and the largest size at which the widest row still fits. */
type Way = { rows: string[]; cap: number }

/** The sizes of traits set in these ways when their rows may take `tall` px together: as even as their caps allow. */
function level(ways: readonly Way[], tall: number): number[] {
	const full = ways.reduce((sum, way) => sum + way.rows.length * way.cap, 0)
	if (full <= tall) return ways.map((way) => way.cap)
	// Too tall together: the largest step down to one common size (a trait held smaller by its width keeps its own).
	let low = 0
	let high = Math.max(...ways.map((way) => way.cap))
	for (let i = 0; i < 24; i++) {
		const mid = (low + high) / 2
		if (ways.reduce((sum, way) => sum + way.rows.length * Math.min(way.cap, mid), 0) > tall) high = mid
		else low = mid
	}
	return ways.map((way) => Math.min(way.cap, low))
}

/**
 * Every trait as large as its own words allow in a room `w` wide, and all of them together no taller than `h`.
 * `fixed` is what the small lines and the gaps take. A long phrase can stand on one row (smaller) or over two
 * (larger, but taller): every combination is tried, and the one that sets the traits largest on the whole wins
 * (their geometric mean), marked down when one of them ends up less than half the largest.
 */
function fit(lines: readonly SayLine[], w: number, h: number, fixed: number, em: (text: string) => number): Sets {
	const traits = lines.filter((line): line is Extract<SayLine, { kind: "trait" }> => line.kind === "trait")
	// The largest size: a share of the room's width; two traits have the room of three.
	const most = Math.max(34, Math.min(70, w * (traits.length <= 2 ? 0.178 : 0.16)))
	const room = w * 0.985
	// A little air is kept over the foot.
	const tall = Math.max(40, h - fixed - 8) / LEADING
	const choices: Way[][] = traits.map((line) => {
		const one: Way = { rows: [line.text], cap: Math.min(most, room / em(line.text + line.tail)) }
		const words = line.text.split(" ")
		if (one.cap >= most || words.length < 2) return [one]
		// Over two rows, broken where the rows come out most even.
		let two: Way | null = null
		for (let cut = 1; cut < words.length; cut++) {
			const rows = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")]
			const cap = Math.min(most, room / Math.max(em(rows[0]), em(rows[1] + line.tail)))
			if (!two || cap > two.cap) two = { rows, cap }
		}
		return two && two.cap > one.cap * 1.15 ? [one, two] : [one]
	})
	let best: { ways: Way[]; sizes: number[]; score: number } | null = null
	const combos = choices.reduce((n, ways) => n * ways.length, 1)
	for (let n = 0; n < combos; n++) {
		let rest = n
		const ways = choices.map((options) => {
			const way = options[rest % options.length]
			rest = Math.floor(rest / options.length)
			return way
		})
		const sizes = level(ways, tall)
		const mean = Math.exp(sizes.reduce((sum, size) => sum + Math.log(Math.max(1, size)), 0) / Math.max(1, sizes.length))
		const even = Math.min(...sizes) / Math.max(...sizes)
		const rows = ways.reduce((sum, way) => sum + way.rows.length, 0)
		// Among equals, the fewer rows.
		const score = mean * (even < 0.5 ? (even / 0.5) ** 1.5 : 1) * (1 - 0.004 * rows)
		if (!best || score > best.score) best = { ways, sizes, score }
	}
	const sets: Sets = {}
	traits.forEach((line, i) => {
		if (best) sets[line.key] = { rows: best.ways[i].rows, size: Math.max(FLOOR, Math.floor(best.sizes[i] * 2) / 2) }
	})
	return sets
}

const scaled = (sets: Sets, k: number): Sets =>
	Object.fromEntries(Object.entries(sets).map(([key, set]) => [key, { ...set, size: Math.max(12, Math.floor(set.size * k * 2) / 2) }]))

type Fitted = { sig: string; sets: Sets; tries: number }

export function Say({
	lines,
	says,
	lit,
	hot,
	onHot,
}: {
	lines: readonly SayLine[]
	/** The read's sentence: the lockup is set again when it changes. */
	says: string
	/** The traits to light. */
	lit: readonly string[]
	/** Something is pointed at: the traits that aren't lit step back. */
	hot: boolean
	onHot: (word: string | null) => void
}) {
	const box = useRef<HTMLDivElement>(null)
	const was = useRef(new Map<string, { x: number; y: number; size: number }>())
	const [room, setRoom] = useState({ w: 0, h: 0, font: 0 })
	const [fitted, setFitted] = useState<Fitted | null>(null)

	// The room's size (the card's width changes with the screen), and the face once it has loaded.
	useEffect(() => {
		const el = box.current?.parentElement
		if (!el || typeof ResizeObserver === "undefined") return
		const read = () => setRoom((now) => (now.w === el.clientWidth && now.h === el.clientHeight ? now : { ...now, w: el.clientWidth, h: el.clientHeight }))
		const watch = new ResizeObserver(read)
		watch.observe(el)
		document.fonts?.ready.then(() => setRoom((now) => ({ ...now, font: 1 }))).catch(() => {})
		return () => watch.disconnect()
	}, [])

	// biome-ignore lint/correctness/useExhaustiveDependencies: `says` is what the lines say
	useLayout(() => {
		const el = box.current
		const outer = el?.parentElement
		if (!el || !outer) return
		const w = outer.clientWidth
		const h = outer.clientHeight
		const sig = `${says}|${w}|${h}|${room.font}`
		if (fitted?.sig !== sig) {
			const big = el.querySelector<HTMLElement>(".z5-big")
			if (!big || !w || !h) return
			// What the small lines and the gaps take: the lockup's height without its traits.
			const fixed = el.offsetHeight - [...el.querySelectorAll<HTMLElement>(".z5-big")].reduce((sum, node) => sum + node.offsetHeight, 0)
			return setFitted({ sig, sets: fit(lines, w, h, fixed, measurer(big)), tries: 0 })
		}
		// The measure was a hair off (a face still loading, a wide letter): a notch down, at most a few times.
		const over =
			el.offsetHeight > h + 1 || [...el.querySelectorAll<HTMLElement>(".z5-row")].some((row) => row.scrollWidth > w + 1)
		if (over && fitted.tries < 8) return setFitted({ sig, sets: scaled(fitted.sets, 0.94), tries: fitted.tries + 1 })

		// The lines re-form: one that stays glides to its new place and size, a new one comes up.
		const now = new Map<string, { x: number; y: number; size: number }>()
		const move = !reducedMotion() && was.current.size > 0
		for (const piece of el.querySelectorAll<HTMLElement>("[data-z5-line]")) {
			const id = piece.dataset.z5Line ?? ""
			const at = { x: piece.offsetLeft, y: piece.offsetTop + el.offsetTop, size: Number.parseFloat(getComputedStyle(piece).fontSize) || 1 }
			now.set(id, at)
			if (!move || typeof piece.animate !== "function") continue
			const before = was.current.get(id)
			if (before && (before.x !== at.x || before.y !== at.y || before.size !== at.size))
				piece.animate(
					[{ transform: `translate(${before.x - at.x}px, ${before.y - at.y}px) scale(${before.size / at.size})` }, { transform: "none" }],
					{ duration: 520, easing: "cubic-bezier(0.3, 0.75, 0.2, 1)" },
				)
			else if (!before)
				piece.animate(
					[
						{ opacity: 0, transform: "translateY(12px)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 420, delay: 110, fill: "backwards", easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
				)
		}
		was.current = now
	}, [says, room, fitted])

	const sets = fitted?.sets
	// Until the first measure (one frame, before anything is painted) the lines keep their room without showing.
	const ready = useMemo(() => !!sets && lines.every((line) => line.kind !== "trait" || !!sets[line.key]), [sets, lines])

	return (
		<div ref={box} className="z5-say-in" data-z5-read={lines.filter((line) => line.kind === "trait").length} {...(ready ? {} : { "data-z5-unset": "" })} {...(hot ? { "data-z5-hot": "" } : {})}>
			{lines.map((line) => {
				if (line.kind === "small")
					return (
						<span key={line.id} className="z5-line z5-small" data-z5-line={line.id}>
							{line.text}
						</span>
					)
				const set = sets?.[line.key]
				const rows = set?.rows ?? [line.text]
				return (
					<span
						key={line.id}
						className="z5-line z5-big font-display"
						style={{ color: line.ink, fontSize: set ? `${set.size}px` : undefined }}
						data-z5-line={line.id}
						data-z5-cell={line.key}
					>
						{/* A trait can be pointed at and tabbed to: it lights the recommendations and the loved posters that have it. */}
						<b
							className="z5-q"
							// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the trait is tied to
							tabIndex={0}
							data-z5-q={line.key}
							{...(lit.includes(line.key) ? { "data-z5-lit": "" } : {})}
							onPointerEnter={(event) => event.pointerType === "mouse" && onHot(line.key)}
							onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
							onFocus={() => onHot(line.key)}
							onBlur={() => onHot(null)}
						>
							{rows.map((row, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a row is its place in the trait
								<span key={i} className="z5-row">
									{row}
									{i === rows.length - 1 && line.tail ? <i className="z5-tail">{line.tail}</i> : null}
									{i < rows.length - 1 ? " " : null}
								</span>
							))}
						</b>
					</span>
				)
			})}
		</div>
	)
}

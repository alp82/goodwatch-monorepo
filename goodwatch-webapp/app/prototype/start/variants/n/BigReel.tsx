// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: one big reel.
// A window on one tag: the word in the middle is the tag on show, the stops before and after it peek in faintly.
// The stops are a strip that moves under the window (transform only):
// - turned by hand: a mouse drags it (upright on a wide screen), a finger swipes it sideways where the reels lie down
//   (a phone; an upright swipe always scrolls the page), the arrows step it, and so do the arrow keys and the mouse
//   wheel while the reel has the focus. A tap on a neighbor steps to it; a tap on the word opens the reel's list.
// - spun: when the tag on show changes from outside (the dice, the list), the strip runs through a few of its stops
//   and lands on the new one, a little past its place and back.
// The wheel is drawn three times over, so it goes round; after every landing the strip is put back on the middle
// copy, which nobody sees. Reduced motion: every landing is an instant swap.
import {
	ChevronDownIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	ChevronUpIcon,
	XMarkIcon,
} from "@heroicons/react/20/solid"
import {
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useLayoutEffect,
	useReducer,
	useRef,
	useState,
} from "react"
import type { Spark, TagPart } from "~/prototype/start/kit"
import { KIND_NAME, lengthOf, reducedMotion } from "./model"

/** One stop of a reel: the tag, and the spark the other reels make with it. */
export type Stop = { key: string; part: TagPart; sparkId: string; spark: Spark }

/** How a change from outside lands: how many stops run past, and for how long. */
export type Spin = { rows: number; duration: number }

type Item = { id: string; stop: Stop }
type Strip = {
	/** Counts the strips: a new one is measured and placed. */
	n: number
	items: Item[]
	/** The item on show when the strip is at rest. */
	at: number
	/** The wheel this strip draws three times over; null for a strip that is spinning to a new tag. */
	source: readonly Stop[] | null
	/** A spin starts at this item. */
	from: number | null
}

/** A layout effect in the browser; nothing on the server (where there is no layout to read). */
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

function restStrip(stops: readonly Stop[], key: string, n: number): Strip {
	const at = Math.max(
		0,
		stops.findIndex((stop) => stop.key === key),
	)
	if (stops.length < 2)
		return { n, items: stops.map((stop) => ({ id: `${stop.key}:1`, stop })), at: 0, source: stops, from: null }
	const items = [0, 1, 2].flatMap((copy) => stops.map((stop) => ({ id: `${stop.key}:${copy}`, stop })))
	return { n, items, at: stops.length + at, source: stops, from: null }
}

/** A small padlock, drawn for 14 px: open while the reel can be kept, closed once it is. */
function Lock({ closed }: { closed: boolean }) {
	return (
		<svg viewBox="0 0 12 12" aria-hidden>
			<path
				d={closed ? "M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" : "M3.9 5.4V3.4a2.1 2.1 0 0 1 4.1-.6"}
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
			/>
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

type Drag = {
	id: number
	x: number
	y: number
	/** Whether this pointer may drag the strip (a finger only where the reels lie down). */
	can: boolean
	moved: boolean
	/** The pointer went too far for a tap. */
	far: boolean
	/** Where the strip stood when the drag began, and the pointer's travel at that moment. */
	at0: number
	main0: number
	px: number
	samples: [time: number, main: number][]
}

export function BigReel({
	seat,
	stop,
	stops,
	fresh,
	flat,
	spin,
	locked,
	open,
	isNew,
	onTurn,
	onOpen,
	onLock,
	onRemove,
}: {
	/** The reel's place, left to right. */
	seat: number
	/** The tag on show. */
	stop: Stop
	/** The wheel: every tag this reel can show with the other reels as they are (the tag on show among them). */
	stops: readonly Stop[]
	/** The wheel belongs to the spark on show (not one that is still being read). */
	fresh: boolean
	/** The reel lies down and turns sideways (a phone). */
	flat: boolean
	spin: Spin
	locked: boolean
	/** The reel's list is open. */
	open: boolean
	/** The reel came after the page did: it comes in. */
	isNew: boolean
	/** The reel was turned by hand to this stop. */
	onTurn: (stop: Stop) => void
	onOpen: () => void
	onLock: () => void
	/** Takes this reel away; null when it can't be (two reels, or the other two alone make no spark). */
	onRemove: (() => void) | null
}) {
	const key = stop.key
	const [strip, setStrip] = useState<Strip>(() =>
		restStrip(
			stops.some((s) => s.key === key) ? stops : [stop],
			key,
			0,
		),
	)
	const [tick, bump] = useReducer((n: number) => n + 1, 0)
	const win = useRef<HTMLDivElement>(null)
	const band = useRef<HTMLDivElement>(null)
	/** Each item's middle along the strip, in px. */
	const centers = useRef<number[]>([])
	/** Where the strip is heading (or resting). */
	const aim = useRef({ key, idx: strip.at })
	const lit = useRef(-1)
	/** The strip whose spin has been started. */
	const spun = useRef(-1)
	const anim = useRef<Animation | null>(null)
	const drag = useRef<Drag | null>(null)
	const frame = useRef(0)
	const latest = useRef({ strip, stop, stops, fresh, flat, spin, onTurn, onOpen })
	latest.current = { strip, stop, stops, fresh, flat, spin, onTurn, onOpen }

	// ------------------------------------------------------------------------------------------------------
	// The strip's place

	const shift = (px: number) =>
		latest.current.flat ? `translate3d(${-px}px, 0, 0)` : `translate3d(0, ${-px}px, 0)`
	const apply = (px: number) => {
		if (band.current) band.current.style.transform = shift(px)
	}
	/** Where the strip is right now, mid-motion included. */
	const visual = () => {
		const el = band.current
		if (!el) return 0
		const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
		return -(latest.current.flat ? matrix.m41 : matrix.m42)
	}
	/** Stops a running motion where it is; null when nothing was running. */
	const halt = () => {
		const running = anim.current
		if (!running) return null
		const px = visual()
		anim.current = null
		running.onfinish = null
		running.cancel()
		apply(px)
		return px
	}
	const measure = () => {
		const el = band.current
		const flatNow = latest.current.flat
		centers.current = el
			? Array.from(el.children, (child) => {
					const item = child as HTMLElement
					return flatNow ? item.offsetLeft + item.offsetWidth / 2 : item.offsetTop + item.offsetHeight / 2
				})
			: []
	}
	const nearest = (px: number) => {
		let best = 0
		let gap = Number.POSITIVE_INFINITY
		centers.current.forEach((center, i) => {
			const d = Math.abs(center - px)
			if (d < gap) {
				gap = d
				best = i
			}
		})
		return best
	}
	/** The stop in the middle is lit; the others are faint. */
	const light = (idx: number, all = false) => {
		const items = band.current?.children
		if (!items) return
		if (all) {
			for (let i = 0; i < items.length; i++) items[i].toggleAttribute("data-on", i === idx)
		} else if (lit.current !== idx) {
			items[lit.current]?.removeAttribute("data-on")
			items[idx]?.setAttribute("data-on", "")
		}
		lit.current = idx
	}
	/** Moves the strip from one place to another, then calls `done`. Reduced motion: at once. */
	const run = (
		from: number,
		to: number,
		how: { duration: number; easing: string; past?: number },
		done: () => void,
	) => {
		const el = band.current
		apply(to)
		if (!el || typeof el.animate !== "function" || reducedMotion() || Math.abs(to - from) < 0.5) {
			done()
			return
		}
		const frames: Keyframe[] = how.past
			? [
					{ transform: shift(from), easing: how.easing },
					{ transform: shift(to + how.past), offset: 0.82, easing: "cubic-bezier(0.3, 0, 0.4, 1)" },
					{ transform: shift(to) },
				]
			: [{ transform: shift(from) }, { transform: shift(to) }]
		const motion = el.animate(frames, { duration: how.duration, easing: how.past ? "linear" : how.easing })
		anim.current = motion
		motion.onfinish = () => {
			if (anim.current !== motion) return
			anim.current = null
			done()
		}
	}

	// ------------------------------------------------------------------------------------------------------
	// Turning by hand

	/** Whether there is anything to turn to right now. */
	const turnable = () => {
		const now = latest.current
		return now.fresh && now.strip.source !== null && now.strip.items.length > 1
	}
	/** Lands on an item of the strip; `from` is where the strip is when a drag lets go of it. */
	const go = (idx: number, from?: number) => {
		const items = latest.current.strip.items
		const to = Math.min(items.length - 1, Math.max(0, idx))
		const target = items[to]
		if (!target || centers.current[to] === undefined) return
		const start = from ?? halt() ?? centers.current[aim.current.idx] ?? centers.current[to]
		const changed = target.stop.key !== aim.current.key
		aim.current = { key: target.stop.key, idx: to }
		light(to)
		const far = Math.abs(centers.current[to] - start)
		run(
			start,
			centers.current[to],
			// A little past the stop and back: the reel clicks into place.
			{ duration: Math.min(440, 210 + far * 1.2), easing: "cubic-bezier(0.25, 1.3, 0.45, 1)" },
			bump,
		)
		if (changed) latest.current.onTurn(target.stop)
	}
	const step = (dir: 1 | -1) => {
		if (turnable()) go(aim.current.idx + dir)
	}

	// ------------------------------------------------------------------------------------------------------
	// What is on show, kept in step with the page

	// A new strip: measured, and placed (or set spinning) before it is painted.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a strip is placed once; `flat` turns it on its side
	useLayout(() => {
		measure()
		const at = centers.current[strip.at]
		if (at === undefined) return
		light(aim.current.idx, true)
		const from = strip.from === null ? undefined : centers.current[strip.from]
		if (from !== undefined && spun.current !== strip.n) {
			spun.current = strip.n
			run(
				from,
				at,
				{
					duration: latest.current.spin.duration,
					easing: "cubic-bezier(0.3, 0.12, 0.25, 1)",
					past: at > from ? 9 : -9,
				},
				bump,
			)
		} else if (!anim.current && !drag.current?.moved) {
			apply(centers.current[aim.current.idx] ?? at)
		}
	}, [strip.n, flat])

	// The tag on show changed from outside: spin to it. Otherwise, at rest: the strip is the page's wheel, on its
	// middle copy.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tick` runs it again when a motion has ended
	useLayout(() => {
		if (aim.current.key !== key) {
			const where = halt()
			if (drag.current) {
				if (drag.current.moved) win.current?.releasePointerCapture?.(drag.current.id)
				win.current?.removeAttribute("data-dragging")
				drag.current = null
			}
			const idx = where === null ? aim.current.idx : nearest(where)
			const here = strip.items[idx] ?? strip.items[strip.at]
			if (!here || here.stop.key === key) {
				// The strip already stands on it (a spin that was cut short): settle there.
				aim.current = { key, idx }
				light(idx)
				const to = centers.current[idx] ?? 0
				run(where ?? to, to, { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }, bump)
				return
			}
			// What runs past: the next stops of the wheel that was there.
			const used = new Set([here.stop.key, key])
			const past: Stop[] = []
			for (let i = 1; i < strip.items.length && past.length < spin.rows - 1; i++) {
				const next = strip.items[(idx + i) % strip.items.length].stop
				if (used.has(next.key)) continue
				used.add(next.key)
				past.push(next)
			}
			const above = strip.items[idx - 1]
			const items: Item[] = [
				...(above && !used.has(above.stop.key) ? [{ id: `b:${above.stop.key}`, stop: above.stop }] : []),
				here,
				...past.map((next, i) => ({ id: `f${i}:${next.key}`, stop: next })),
				{ id: `${key}:1`, stop },
			]
			aim.current = { key, idx: items.length - 1 }
			setStrip({ n: strip.n + 1, items, at: items.length - 1, source: null, from: items.indexOf(here) })
			return
		}
		if (anim.current || drag.current) return
		if (!stops.some((s) => s.key === key)) return
		if (strip.source !== stops) {
			const rest = restStrip(stops, key, strip.n + 1)
			aim.current = { key, idx: rest.at }
			setStrip(rest)
			return
		}
		// Back onto the middle copy: the same words in the same place.
		const size = stops.length
		if (size < 2) return
		const mid = size + (aim.current.idx % size)
		if (mid !== aim.current.idx && centers.current[mid] !== undefined) {
			aim.current.idx = mid
			apply(centers.current[mid])
			light(mid)
		}
	}, [key, stops, tick])

	// The words' own size can change under the strip (the font arriving, the window resized): it is placed again.
	useEffect(() => {
		const el = band.current
		if (!el || typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(() => {
			if (anim.current || drag.current?.moved) return
			measure()
			const at = centers.current[aim.current.idx]
			if (at !== undefined) apply(at)
		})
		observer.observe(el)
		return () => observer.disconnect()
	}, [])

	// The mouse wheel turns the reel while the reel has the focus (elsewhere it scrolls the page, as ever).
	useEffect(() => {
		const el = win.current
		if (!el) return
		let sum = 0
		let last = 0
		const onWheel = (event: WheelEvent) => {
			const reel = el.parentElement
			if (!reel || !reel.contains(document.activeElement) || event.ctrlKey) return
			event.preventDefault()
			sum += event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY
			if (Math.abs(sum) < 36 || event.timeStamp - last < 110) return
			last = event.timeStamp
			step(sum > 0 ? 1 : -1)
			sum = 0
		}
		el.addEventListener("wheel", onWheel, { passive: false })
		return () => el.removeEventListener("wheel", onWheel)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `step` reads the latest state
	}, [])

	useEffect(
		() => () => {
			cancelAnimationFrame(frame.current)
			anim.current?.cancel()
		},
		[],
	)

	// ------------------------------------------------------------------------------------------------------
	// The pointer

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || drag.current) return
		drag.current = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			// An upright swipe belongs to the page: a finger drags the reel only where it lies down.
			can: latest.current.flat || event.pointerType !== "touch",
			moved: false,
			far: false,
			at0: 0,
			main0: 0,
			px: 0,
			samples: [],
		}
	}
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const d = drag.current
		if (!d || d.id !== event.pointerId) return
		const flatNow = latest.current.flat
		const dx = event.clientX - d.x
		const dy = event.clientY - d.y
		const main = flatNow ? dx : dy
		const cross = flatNow ? dy : dx
		if (Math.abs(dx) > 10 || Math.abs(dy) > 10) d.far = true
		if (!d.moved) {
			if (!d.can || !turnable()) return
			if (Math.abs(main) < 6 || Math.abs(main) < Math.abs(cross)) return
			d.moved = true
			d.at0 = halt() ?? centers.current[aim.current.idx] ?? 0
			d.main0 = main
			d.px = d.at0
			win.current?.setPointerCapture?.(d.id)
			win.current?.setAttribute("data-dragging", "")
		}
		const first = centers.current[0] ?? 0
		const end = centers.current[centers.current.length - 1] ?? 0
		let px = d.at0 - (main - d.main0)
		// Past either end the strip gives a little and no more.
		if (px < first) px = first - (first - px) * 0.25
		if (px > end) px = end + (px - end) * 0.25
		d.px = px
		d.samples.push([event.timeStamp, main])
		if (d.samples.length > 5) d.samples.shift()
		if (!frame.current)
			frame.current = requestAnimationFrame(() => {
				frame.current = 0
				const now = drag.current
				if (!now?.moved) return
				apply(now.px)
				light(nearest(now.px))
			})
	}
	const endDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
		const d = drag.current
		if (!d || d.id !== event.pointerId) return
		drag.current = null
		win.current?.removeAttribute("data-dragging")
		cancelAnimationFrame(frame.current)
		frame.current = 0
		if (d.moved) {
			// Let go while moving: the strip runs on a little, to the stop it would reach.
			const [t0, m0] = d.samples[0] ?? [0, 0]
			const [t1, m1] = d.samples[d.samples.length - 1] ?? [0, 0]
			const speed = cancelled || t1 - t0 < 8 ? 0 : (m1 - m0) / (t1 - t0)
			apply(d.px)
			const near = nearest(d.px)
			const flung = nearest(d.px - speed * 110)
			go(Math.min(near + 2, Math.max(near - 2, flung)), d.px)
			return
		}
		if (cancelled || d.far) return
		// A tap: on the word, its list; on a neighbor, a step to it.
		const box = win.current?.getBoundingClientRect()
		const item = band.current?.children[aim.current.idx] as HTMLElement | undefined
		if (!box || !item) return
		const flatNow = latest.current.flat
		const off = flatNow
			? event.clientX - box.left - box.width / 2
			: event.clientY - box.top - box.height / 2
		const half = flatNow ? item.offsetWidth / 2 + 14 : item.offsetHeight / 2 + 1
		if (Math.abs(off) <= half) latest.current.onOpen()
		else step(off > 0 ? 1 : -1)
	}

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey) return
		const along = flat ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"]
		const across = flat ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"]
		if (along.includes(event.key)) {
			// The page's own arrow keys (the prototype's switcher) stay out of it.
			event.preventDefault()
			step(event.key === along[1] ? 1 : -1)
		} else if (across.includes(event.key)) {
			event.preventDefault()
			const all = Array.from(document.querySelectorAll<HTMLElement>("[data-n-win]"))
			all[all.indexOf(event.currentTarget) + (event.key === across[1] ? 1 : -1)]?.focus()
		} else if (event.key === "Enter" || event.key === " ") {
			event.preventDefault()
			onOpen()
		}
	}

	const part = stop.part
	const kind = KIND_NAME[part.kind]
	const alone = fresh && stops.length < 2
	return (
		<div
			className="n-reel"
			role="group"
			aria-label={`${kind}: ${part.name}`}
			data-n-reel={seat}
			style={{ "--n-hue": part.hue ?? undefined } as CSSProperties}
			{...(locked ? { "data-locked": "" } : {})}
			{...(isNew ? { "data-new": "" } : {})}
		>
			{/* biome-ignore lint/a11y/useSemanticElements: the window is dragged, wheeled and keyed, not only pressed */}
			<div
				ref={win}
				className="n-reel-win"
				role="button"
				tabIndex={0}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label={`${part.name}, ${kind.toLowerCase()}. Arrow keys turn this reel; Enter opens its list.`}
				data-n-win={seat}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={(event) => endDrag(event, false)}
				onPointerCancel={(event) => endDrag(event, true)}
				onKeyDown={onKeyDown}
			>
				<div ref={band} className="n-reel-strip" aria-hidden>
					{strip.items.map((item) => (
						<span
							key={item.id}
							className="n-stop"
							data-len={lengthOf(item.stop.part.name)}
							style={{ "--n-stop-hue": item.stop.part.hue ?? undefined } as CSSProperties}
							// The one stop the server draws is the tag on show; later the strip lights its own middle.
							{...(strip.items.length === 1 ? { "data-on": "" } : {})}
						>
							{item.stop.part.name}
						</span>
					))}
				</div>
			</div>
			<button
				type="button"
				className="n-reel-lock"
				aria-pressed={locked}
				aria-label={locked ? `${part.name} is kept while rolling. Press to let go.` : `Keep ${part.name} while rolling`}
				title={locked ? `Rolls keep ${part.name}. Press to let go.` : `Keep ${part.name}: the dice leaves this reel alone.`}
				data-n-lock={seat}
				onClick={onLock}
			>
				<Lock closed={locked} />
				<span>{locked ? "Kept" : "Keep"}</span>
			</button>
			<button
				type="button"
				className="n-reel-kind"
				aria-label={`${kind}: pick another from a list`}
				title="Pick from a list"
				data-n-kind={seat}
				onClick={onOpen}
			>
				{kind}
				<ChevronDownIcon aria-hidden />
			</button>
			<button
				type="button"
				className="n-reel-step"
				data-dir="-1"
				aria-label={`${part.name}: the one before`}
				data-n-step={`${seat}:-1`}
				{...(alone ? { "data-off": "", "aria-disabled": true } : {})}
				onClick={() => step(-1)}
			>
				<ChevronLeftIcon aria-hidden className="n-step-flat" />
				<ChevronUpIcon aria-hidden className="n-step-tall" />
			</button>
			<button
				type="button"
				className="n-reel-step"
				data-dir="1"
				aria-label={`${part.name}: the next one`}
				data-n-step={`${seat}:1`}
				{...(alone ? { "data-off": "", "aria-disabled": true } : {})}
				onClick={() => step(1)}
			>
				<ChevronRightIcon aria-hidden className="n-step-flat" />
				<ChevronDownIcon aria-hidden className="n-step-tall" />
			</button>
			{onRemove && (
				<button
					type="button"
					className="n-reel-drop"
					aria-label={`Take ${part.name} away`}
					title={`Take ${part.name} away`}
					data-n-drop={seat}
					onClick={onRemove}
				>
					<XMarkIcon aria-hidden />
				</button>
			)}
		</div>
	)
}

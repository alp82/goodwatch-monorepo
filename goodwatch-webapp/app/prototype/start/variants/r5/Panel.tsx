// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r5, "Point and see": the section in the page,
// directly under a guest's results. The dock at the foot of the screen (Dock.tsx) hands over to it.
// ONE surface, read left to right on a wide screen, on the results' own grid:
// 1. the loved posters as one small fan (the only place they stand here; an amber ring each, one heart);
// 2. the taste as two or three columns (the kit's read): the sentence's small words, the trait's own words large in
//    its color, and from the fan ONE short line per trait into its column's head;
// 3. "Recommended for you": one row of plain poster cards, a step smaller than the results, each with a thin bar
//    under it in the colors of the traits it has;
// 4. the closing element: the count to three, then "Keep this taste" with the site's light button.
// At rest no line leads from a trait to a recommendation. The explanation is the pointing: a trait's words are live
// (a dotted underline, a pointer's hand). Pointing at them (a mouse, the Tab key) or tapping them (a finger; again,
// or anywhere else, lets go) draws that ONE trait's line: from under its words along a track under the row and up
// as short stems into exactly the cards that have it; those posters lift a little and their bar thickens in that
// color. Pointing at a recommendation does the reverse: its traits' words light up and only its own stems are
// drawn. Once, when the section first stands on screen with a taste and its recommendations, it plays that by
// itself: each trait in turn, then rest (never again by itself; not at all under reduced motion).
// What tells these cards from the results above: they stand on this surface, under its heading, smaller, with the
// bars. The lines only ever touch them, never the results. No heart here but the fan's, no percentage.
// A phone: stacked. The fan and the columns (as in the dock's sheet), then the recommendations as a rail with a
// thin line over it for the stems (it scrolls with the cards), then the closing strip.
// The section's height is the same in every state. Only transform, opacity and stroke-dashoffset animate.
import { FingerPrintIcon, HeartIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, SparkPoster, type SparkTitle, TASTE_FACTS, recKey, useTasteFactsVersion } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import type { DockMode } from "./Dock"
import { Fan } from "./Fan"
import { segmentsOf } from "./Taste"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, RECS_RAIL, RECS_ROW, reducedMotion, useLayout } from "./model"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import type { Taste } from "./useTaste"
import { type Bar, type Col, FAN_HEAD, type LineSpec, NO_PLAN, type Plan, fanLines, railPlan, rowPlan } from "./wire"

/** Played once per browser session: the section's own demonstration; and the phone's hint is gone after a tap. */
const DEMO = "gw-proto-start-r5:demo"
const TAPPED = "gw-proto-start-r5:tapped"
/** ms a trait stays lit in the demonstration, and how long the section stands on screen before it starts. */
const DEMO_STEP = 700
const DEMO_WAIT = 650
/** ms a trait's line takes to its last card; a pointed-at card's own lines are shorter. */
const DRAW = 420
const DRAW_ONE = 300
/** ms between two recommendations coming up, left to right. */
const STAGGER = 60
/** A recommendation's card: the site's card size (r5.css `--r5-pc`). */
const SIZES: SizeRule[] = [[null, "120px"]]
/** The sizes a trait's words step down through until they fit their column (r5.css `[data-r5-size]`). */
const SMALLEST = 4
/** The lines over a phone's columns: 100 wide, this tall; stretched to the block (as in the dock's sheet). */
const H = 40

/** The section's shape: one row with four cards, with three (the closing strip under it), or stacked. */
type Shape = "row4" | "row3" | "stack"
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches ? "row4" : window.matchMedia("(min-width: 1024px)").matches ? "row3" : "stack"

/** What is pointed at. */
type Hot = { kind: "trait"; key: string } | { kind: "card"; key: RecKey }

/** What the browser measured: the columns and the cards' bars, in the section's px (a phone: in the rail's). */
type Geo = {
	shape: "row" | "stack"
	rowTop: number
	fanX: number
	cols: Col[]
	bars: Bar[]
	railW: number
}

const half = (n: number) => Math.round(n * 2) / 2

const countLine = (count: number) =>
	count === 0
		? "Three you loved make a taste worth keeping."
		: `${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`

const NO_TIED: readonly string[] = []

export function TastePanel({
	loved,
	taste,
	recs,
	dockMode,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	/** What the dock shows just now: while its tray is risen it covers this section. */
	dockMode: DockMode
	onRemove: (title: SparkTitle) => void
}) {
	const version = useTasteFactsVersion()
	const box = useRef<HTMLDivElement>(null)
	const colsBox = useRef<HTMLDivElement>(null)
	const rail = useRef<HTMLDivElement>(null)

	// --- The shape; null until the browser says (r5.css then shows what fits).
	const [shape, setShape] = useState<Shape | null>(null)
	useEffect(() => {
		const read = () => setShape(shapeNow())
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	const stack = shape === "stack"
	const places = shape === "row4" ? RECS_ROW : shape === "row3" ? RECS_ROW - 1 : RECS_RAIL

	// --- The taste as columns, and the cards with the traits each has (two at most).
	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const traitKeys = useMemo(() => segments.map((seg) => seg.key), [segments])
	const inkBy = useMemo(() => new Map(segments.map((seg) => [seg.key, seg.ink])), [segments])
	const lovedBy = useMemo(() => new Map(taste.read.traits.map((trait) => [trait.key, trait.titles])), [taste.read])
	const picks = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(() => tiesOf(picks, traitKeys, TASTE_FACTS), [picks, traitKeys, version])
	const said = segments.map((seg) => seg.key).join(",")
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	const tiesAre = picks.map((pick) => (ties.get(recKey(pick.title)) ?? NO_TIED).join("+")).join(",")

	const some = loved.length > 0
	const enough = loved.length >= LOVED_ENOUGH

	// --- The trait words step down in size until every one fits its column and the block its room.
	const fitFor = `${said}|${shape}`
	const [fit, setFit] = useState({ of: fitFor, size: 0, tick: 0 })
	const size = fit.of === fitFor ? fit.size : 0
	// biome-ignore lint/correctness/useExhaustiveDependencies: `fit.tick` asks again (fonts, a new width)
	useLayout(() => {
		const root = colsBox.current
		if (!root || !segments.length) return
		if (fit.of !== fitFor) return setFit((was) => ({ of: fitFor, size: 0, tick: was.tick }))
		if (size >= SMALLEST) return
		const room = root.clientHeight
		const tight = [...root.querySelectorAll<HTMLElement>(".r5-trait")].some((col) => {
			const word = col.querySelector<HTMLElement>(".r5-trait-word")
			if (!word) return false
			const lines = Math.round(word.offsetHeight / Number.parseFloat(getComputedStyle(word).lineHeight || "1"))
			// Two lines at most at the two largest sizes; a trait of three words may take three at the smaller ones.
			return word.scrollWidth > word.clientWidth + 1 || (lines > 2 && size < 2) || col.offsetTop + col.offsetHeight > room + 1
		})
		if (tight) setFit({ of: fitFor, size: size + 1, tick: fit.tick })
	}, [fitFor, fit.of, size, fit.tick, segments.length])
	useEffect(() => {
		const root = colsBox.current
		const again = () => setFit((was) => ({ of: was.of, size: 0, tick: was.tick + 1 }))
		let live = true
		document.fonts?.ready.then(() => live && again()).catch(() => {})
		let width = root?.clientWidth ?? 0
		const watch =
			typeof ResizeObserver === "undefined" || !root
				? null
				: new ResizeObserver(() => {
						if (Math.abs(root.clientWidth - width) < 2) return
						width = root.clientWidth
						again()
					})
		if (root) watch?.observe(root)
		return () => {
			live = false
			watch?.disconnect()
		}
	}, [])

	// --- Where things stand (the lines are drawn from it).
	const [geo, setGeo] = useState<Geo | null>(null)
	const measure = useCallback(() => {
		const root = box.current
		if (!root || !shape) return
		const frame = root.getBoundingClientRect()
		const rel = (el: Element) => {
			const r = el.getBoundingClientRect()
			return { left: r.left - frame.left, right: r.right - frame.left, top: r.top - frame.top, bottom: r.bottom - frame.top }
		}
		let next: Geo
		if (shape === "stack") {
			const bars = [...root.querySelectorAll<HTMLElement>("[data-r5-slot]")].map((li) => ({
				left: li.offsetLeft + 4,
				right: li.offsetLeft + li.offsetWidth - 4,
				top: 0,
			}))
			next = { shape: "stack", rowTop: 0, fanX: 0, cols: [], bars, railW: rail.current?.scrollWidth ?? 0 }
		} else {
			const fan = root.querySelector(".r5-pfan")
			const at = fan ? rel(fan) : null
			const cols = [...root.querySelectorAll("[data-r5-trait]")].map((el) => {
				const col = rel(el)
				const body = el.querySelector(".r5-trait-body")
				return { x: half((col.left + col.right) / 2), foot: half(body ? rel(body).bottom : col.bottom) }
			})
			const bars = [...root.querySelectorAll("[data-r5-bar]")]
				.filter((el) => el.getClientRects().length > 0)
				.map((el) => {
					const bar = rel(el)
					return { left: half(bar.left), right: half(bar.right), top: half(bar.top) }
				})
			next = { shape: "row", rowTop: half(at?.top ?? 0), fanX: half((at?.left ?? 0) + 28), cols, bars, railW: 0 }
		}
		setGeo((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next))
	}, [shape])
	// biome-ignore lint/correctness/useExhaustiveDependencies: whatever moves a column or a card
	useLayout(measure, [measure, said, size, fit.tick, places, picks.length, some])
	useEffect(() => {
		const root = box.current
		if (!root || typeof ResizeObserver === "undefined") return
		const watch = new ResizeObserver(measure)
		watch.observe(root)
		return () => watch.disconnect()
	}, [measure])

	// --- What is live: what a mouse or the Tab key points at, else the trait a finger tapped, else the demo's.
	const [hot, setHot] = useState<Hot | null>(null)
	const [pin, setPin] = useState<string | null>(null)
	const [demo, setDemo] = useState<string | null>(null)
	const live: Hot | null = useMemo(() => {
		const want: Hot | null = hot ?? (pin ? { kind: "trait", key: pin } : demo ? { kind: "trait", key: demo } : null)
		if (!want) return null
		if (want.kind === "trait") return traitKeys.includes(want.key) ? want : null
		return order.split(",").includes(want.key) ? want : null
	}, [hot, pin, demo, traitKeys, order])
	const liveIs = live ? `${live.kind}:${live.key}` : ""

	// One trait's line to every card that has it; or, for a card, only its own lines (two nest: the left trait
	// takes the lower lane and the card's right half).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tiesAre` and `liveIs` say what changed
	const lines = useMemo<LineSpec[]>(() => {
		if (!live) return []
		if (live.kind === "trait") {
			const slots = picks.flatMap((pick, slot) => ((ties.get(recKey(pick.title)) ?? NO_TIED).includes(live.key) ? [slot] : []))
			return [{ trait: live.key, ink: inkBy.get(live.key) ?? "#e5e7eb", col: traitKeys.indexOf(live.key), slots, lane: 0, at: "center" }]
		}
		const slot = picks.findIndex((pick) => recKey(pick.title) === live.key)
		const tied = ties.get(live.key) ?? NO_TIED
		if (slot < 0) return []
		return tied.map((trait, i) => ({
			trait,
			ink: inkBy.get(trait) ?? "#e5e7eb",
			col: traitKeys.indexOf(trait),
			slots: [slot],
			lane: tied.length - 1 - i,
			at: tied.length === 1 ? "center" : i === 0 ? "right" : "left",
		}))
	}, [liveIs, tiesAre, order, said, inkBy])
	// biome-ignore lint/correctness/useExhaustiveDependencies: `lines` changes with what is live
	const plan: Plan = useMemo(() => {
		if (!geo || !lines.length) return NO_PLAN
		const dur = live?.kind === "card" ? DRAW_ONE : DRAW
		// A phone draws a tapped trait's line only (nothing points at a card there).
		return geo.shape === "row" ? rowPlan(geo.cols, geo.bars, lines, dur) : railPlan(geo.bars, live?.kind === "trait" ? lines[0] : null, dur)
	}, [geo, lines])
	// A line that has just let go fades where it stood; a new one is drawn anew, however often the same one comes.
	const drawn = useRef({ is: "", turn: 0, plan: NO_PLAN })
	if (drawn.current.is !== liveIs) drawn.current = { is: liveIs, turn: drawn.current.turn + 1, plan: drawn.current.plan }
	if (plan.strokes.length) drawn.current.plan = plan
	const strokes = drawn.current.plan.strokes
	const turn = drawn.current.turn

	const litTraits = useMemo(() => new Set(lines.map((line) => line.trait)), [lines])
	// A pointed-at trait with no card in the row still lights its words.
	const litWord = (key: string) => litTraits.has(key) || (live?.kind === "trait" && live.key === key)
	const litLoved = useMemo(() => {
		if (live?.kind !== "trait") return null
		return new Set<RecKey>((lovedBy.get(live.key) ?? []) as RecKey[])
	}, [live, lovedBy])
	// A card is lit with its line; where nothing was measured yet, at once.
	const litAt = (slot: number): number | null => {
		const line = lines.find((spec) => spec.slots.includes(slot))
		return line ? (plan.lands.get(slot) ?? 0) : null
	}

	// --- The demonstration: once, when the row stands on screen with a taste and its cards.
	const [seen, setSeen] = useState(false)
	useEffect(() => {
		const row = rail.current
		if (!row || typeof IntersectionObserver === "undefined") return
		// Under the site's header and over what stands at the screen's foot (a phone's own dock and the pill).
		const watch = new IntersectionObserver((entries) => setSeen(entries[entries.length - 1].intersectionRatio >= 0.9), {
			rootMargin: stack ? "-64px 0px -150px 0px" : "-64px 0px -40px 0px",
			threshold: [0, 0.9, 1],
		})
		watch.observe(row)
		return () => watch.disconnect()
	}, [stack])
	const [played, setPlayed] = useState(true)
	useEffect(() => {
		try {
			setPlayed(window.sessionStorage.getItem(DEMO) === "1")
		} catch {
			setPlayed(false)
		}
	}, [])
	const settled = !recs.loading && !taste.reading
	const ready =
		!played && seen && dockMode !== "tray" && settled && !!geo && segments.length > 1 && picks.length > 0 && !hot && !pin
	const timers = useRef<number[]>([])
	const stopDemo = useCallback(() => {
		for (const timer of timers.current) window.clearTimeout(timer)
		timers.current = []
		setDemo(null)
	}, [])
	// biome-ignore lint/correctness/useExhaustiveDependencies: starts once, with what the read says then
	useEffect(() => {
		if (!ready) return
		setPlayed(true)
		try {
			window.sessionStorage.setItem(DEMO, "1")
		} catch {}
		if (reducedMotion()) return
		const keys = said.split(",")
		keys.forEach((key, i) => {
			timers.current.push(window.setTimeout(() => setDemo(key), DEMO_WAIT + i * DEMO_STEP))
		})
		timers.current.push(window.setTimeout(() => setDemo(null), DEMO_WAIT + keys.length * DEMO_STEP))
	}, [ready])
	useEffect(() => stopDemo, [stopDemo])
	// The taste changed under it: the demonstration ends.
	// biome-ignore lint/correctness/useExhaustiveDependencies: by what the read says
	useEffect(() => {
		if (timers.current.length) stopDemo()
	}, [said])

	// --- Pointing and tapping.
	const point = (next: Hot | null) => {
		if (next && timers.current.length) stopDemo()
		setHot(next)
	}
	const unpoint = (kind: Hot["kind"], key: string) => setHot((was) => (was?.kind === kind && was.key === key ? null : was))
	const touch = useRef(false)
	const [tapped, setTapped] = useState(true)
	useEffect(() => {
		try {
			setTapped(window.sessionStorage.getItem(TAPPED) === "1")
		} catch {
			setTapped(false)
		}
	}, [])
	const tap = (key: string) => {
		stopDemo()
		if (!tapped) {
			setTapped(true)
			try {
				window.sessionStorage.setItem(TAPPED, "1")
			} catch {}
		}
		setPin((was) => (was === key ? null : key))
	}
	// A tap anywhere else lets go (a swipe along the rail doesn't).
	useEffect(() => {
		if (!pin) return
		const off = (event: MouseEvent) => {
			if (!(event.target as Element | null)?.closest?.("[data-r5-trait]")) setPin(null)
		}
		document.addEventListener("click", off)
		return () => document.removeEventListener("click", off)
	}, [pin])
	// A tapped trait that is gone with the next read lets go too.
	useEffect(() => {
		if (pin && !traitKeys.includes(pin)) setPin(null)
	}, [pin, traitKeys])
	// A phone: the rail brings the tapped trait's first card into sight.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per tap
	useEffect(() => {
		const row = rail.current
		if (!pin || !stack || !row) return
		const slot = picks.findIndex((pick) => (ties.get(recKey(pick.title)) ?? NO_TIED).includes(pin))
		const card = slot < 0 ? null : row.querySelector<HTMLElement>(`[data-r5-slot="${slot}"]`)
		if (!card) return
		const left = card.offsetLeft
		const inSight = left >= row.scrollLeft && left + card.offsetWidth <= row.scrollLeft + row.clientWidth
		if (!inSight) row.scrollTo({ left: Math.max(0, left - 14), behavior: reducedMotion() ? "auto" : "smooth" })
	}, [pin])

	// --- Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let fresh = 0
	const waits = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : fresh++ * STAGGER))
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])

	const n = segments.length
	const mid = (n - 1) / 2
	/** A column's middle, in hundredths of the block's width (a phone's lines need no measuring). */
	const xOf = (i: number) => ((2 * i + 1) / (2 * n)) * 100
	const rowGeo = geo?.shape === "row" ? geo : null
	const lanes = rowGeo && n > 0 && rowGeo.cols.length === n ? fanLines(rowGeo.rowTop, rowGeo.fanX, rowGeo.cols, segments.map((seg) => seg.ink)) : []
	const showHint = stack && !tapped && n > 0 && picks.length > 0

	return (
		<section
			id="r5-panel"
			className="r5-wrap r5-picks"
			aria-label="Your taste and your recommendations"
			// "Full view" (the dock's tray) brings the focus here.
			tabIndex={-1}
			data-r5-panel={some ? "loved" : "empty"}
		>
			<div
				ref={box}
				className="r5-panel"
				data-r5-shape={shape ?? undefined}
				data-r5-traits={n || "none"}
				data-r5-recs={picks.length}
				data-r5-live={live ? live.kind : undefined}
				data-r5-demo={demo ?? undefined}
			>
				{/* A wide screen's lines: the short ones from the fan at rest, and the one that is live. */}
				<svg className="r5-wire" aria-hidden focusable="false">
					<g className="r5-wire-fan" {...(live ? { "data-r5-dim": "" } : {})}>
						{lanes.map((lane, i) => (
							<g key={segments[i].key} {...(litWord(segments[i].key) ? { "data-r5-on": "" } : {})} data-r5-lane={segments[i].key}>
								<path d={lane.d} stroke={lane.ink} />
								<circle cx={lane.dot.x} cy={lane.dot.y} r={3} fill={lane.ink} />
							</g>
						))}
					</g>
					{rowGeo && (
						<g key={turn} className="r5-wire-live" {...(live ? { "data-r5-on": "" } : {})} data-r5-drawn={liveIs || undefined}>
							{strokes.map((stroke) => (
								<path
									key={stroke.key}
									d={stroke.d}
									stroke={stroke.ink}
									pathLength={1}
									style={{ "--r5-dur": `${stroke.dur}ms`, "--r5-delay": `${stroke.delay}ms` } as CSSProperties}
									data-r5-stroke={stroke.key}
								/>
							))}
						</g>
					)}
				</svg>

				<h2 id="r5-panel-title" className="r5-ph r5-ph-taste font-display">
					<FingerPrintIcon aria-hidden />
					Your taste
				</h2>

				<div className="r5-pfan" data-r5-fan-zone="">
					<div className="r5-pfan-hand" style={{ "--r5-gn": Math.max(0, loved.length - 1) } as CSSProperties}>
						<Fan loved={loved} lit={litLoved} flight="panel" onRemove={onRemove} />
						{/* The hand's one heart. */}
						{some && <HeartIcon aria-hidden className="r5-pfan-heart" />}
					</div>
				</div>

				{/* A phone: the short lines down from the fan (the dock's sheet draws the same). */}
				<div className="r5-plines" aria-hidden {...(live ? { "data-r5-dim": "" } : {})}>
					{n > 0 && (
						<svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none">
							{segments.map((seg, i) => {
								const from = 50 + (i - mid) * 1.6
								const to = xOf(i)
								return (
									<path
										key={seg.key}
										d={`M${from} 0C${from} ${H * 0.62} ${to} ${H * 0.38} ${to} ${H}`}
										stroke={seg.ink}
										{...(litWord(seg.key) ? { "data-r5-on": "" } : {})}
									/>
								)
							})}
						</svg>
					)}
					{segments.map((seg, i) => (
						<i key={seg.key} style={{ left: `${xOf(i)}%`, background: seg.ink }} {...(litWord(seg.key) ? { "data-r5-on": "" } : {})} />
					))}
				</div>

				<div ref={colsBox} className="r5-ptaste" style={{ "--r5-head": `${FAN_HEAD}px` } as CSSProperties}>
					{n > 0 ? (
						// biome-ignore lint/a11y/useSemanticElements: the columns read as one sentence
						<div
							className="r5-pcols"
							role="group"
							aria-label={taste.read.sentence.text}
							style={{ "--r5-tn": n } as CSSProperties}
							data-r5-size={size}
							data-r5-say=""
							{...(taste.reading ? { "data-r5-reading": "" } : {})}
						>
							{segments.map((seg, i) => (
								<button
									key={seg.key}
									type="button"
									className="r5-trait"
									style={{ "--r5-ink": seg.ink, gridColumn: i + 1 } as CSSProperties}
									aria-pressed={pin === seg.key}
									aria-describedby="r5-live-help"
									data-r5-trait={seg.key}
									{...(litWord(seg.key) ? { "data-r5-on": "" } : {})}
									onPointerDown={(event) => {
										touch.current = event.pointerType !== "mouse"
									}}
									onPointerEnter={(event) => event.pointerType === "mouse" && point({ kind: "trait", key: seg.key })}
									onPointerLeave={(event) => event.pointerType === "mouse" && unpoint("trait", seg.key)}
									onFocus={(event) => event.currentTarget.matches(":focus-visible") && point({ kind: "trait", key: seg.key })}
									onBlur={() => unpoint("trait", seg.key)}
									onClick={() => {
										// A mouse and the Tab key point; a finger taps, and taps again to let go.
										if (touch.current) tap(seg.key)
										touch.current = false
									}}
								>
									<span className="r5-trait-pre">{seg.pre} </span>
									<span className="r5-trait-body">
										<b className="r5-trait-word font-display">{seg.word}</b>
										{seg.post ? <span className="r5-trait-post"> {seg.post}</span> : null}
									</span>
								</button>
							))}
						</div>
					) : (
						<p className="r5-pempty" {...(some ? { "data-r5-wait": "" } : {})}>
							{some ? "Reading your taste" : "Tap the ones you loved in the row above. What they share shows up here, with what to watch next."}
						</p>
					)}
					<span id="r5-live-help" className="sr-only">
						Shows which recommendations have it
					</span>
				</div>

				{/* A phone, once: the words are live. */}
				<p className="r5-phint" aria-hidden {...(showHint ? { "data-r5-on": "" } : {})}>
					Tap a word to see what it brought
				</p>

				<div className="r5-ph-row">
					<h2 id="r5-recs-title" className="r5-ph font-display">
						<SparklesIcon aria-hidden className="r5-ph-spark" />
						Recommended for you
					</h2>
					{recs.failed ? (
						<button type="button" className="r5-tray-link" onClick={recs.retry}>
							Couldn’t read them. Try again
						</button>
					) : null}
				</div>

				<div ref={rail} className="r5-prail" data-r5-rail="">
					{/* A phone's live line: over the cards, inside the rail, so it scrolls with them. */}
					{geo?.shape === "stack" && (
						<svg className="r5-rwire" aria-hidden focusable="false" style={{ width: geo.railW }}>
							<g key={turn} className="r5-wire-live" {...(live ? { "data-r5-on": "" } : {})} data-r5-drawn={liveIs || undefined}>
								{strokes.map((stroke) => (
									<path
										key={stroke.key}
										d={stroke.d}
										stroke={stroke.ink}
										pathLength={1}
										style={{ "--r5-dur": `${stroke.dur}ms`, "--r5-delay": `${stroke.delay}ms` } as CSSProperties}
										data-r5-stroke={stroke.key}
									/>
								))}
							</g>
						</svg>
					)}
					<ul className="r5-prow" aria-labelledby="r5-recs-title" aria-busy={recs.loading || undefined} data-r5-panel-recs={picks.length}>
						{Array.from({ length: places }, (_, slot) => {
							const pick = picks[slot]
							const key = pick ? recKey(pick.title) : null
							const tied = key ? (ties.get(key) ?? NO_TIED) : NO_TIED
							// The later trait first: so a card's two lines nest (wire.ts).
							const bars = [...tied].reverse()
							const lit = pick ? litAt(slot) : null
							const segOf = (trait: string) =>
								lit === null ? undefined : live?.kind === "card" ? "tall" : trait !== live?.key ? "off" : bars.length > 1 ? "wide" : "tall"
							return (
								// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
								<li
									key={key ?? `place-${slot}`}
									className="r5-rec"
									style={{ "--r5-at": `${lit ?? 0}ms` } as CSSProperties}
									data-r5-slot={slot}
									{...(key ? { "data-on": "", "data-r5-rec": key } : { "aria-hidden": true })}
									{...(lit !== null ? { "data-r5-lit": "" } : {})}
									onPointerEnter={(event) => key && event.pointerType === "mouse" && point({ kind: "card", key })}
									onPointerLeave={(event) => key && event.pointerType === "mouse" && unpoint("card", key)}
									onFocus={(event) => key && (event.target as Element).matches(":focus-visible") && point({ kind: "card", key })}
									onBlur={() => key && unpoint("card", key)}
								>
									<div className="r5-rec-card">
										<i aria-hidden className="r5-rec-ghost" />
										{pick && key && (
											<div key={key} className="r5-rec-in" style={{ "--r5-wait": `${waits[slot]}ms` } as CSSProperties}>
												<div className="r5-rec-lift">
													<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
												</div>
											</div>
										)}
									</div>
									{/* What the card has of the taste: a thin bar in those traits' colors (a pale one: it comes
									    straight from a title you loved). */}
									<span className="r5-rec-bar" aria-hidden data-r5-bar={pick ? tied.length : "none"}>
										{pick ? (
											bars.length ? (
												bars.map((trait) => <i key={trait} style={{ background: inkBy.get(trait) }} data-r5-seg={segOf(trait)} />)
											) : (
												<i className="r5-rec-bar-bare" />
											)
										) : null}
									</span>
									{pick && tied.length > 0 && (
										<span className="sr-only">
											{tied.map((trait) => segments.find((seg) => seg.key === trait)?.word ?? "").join(", ")}
										</span>
									)}
								</li>
							)
						})}
					</ul>
				</div>

				{/* The closing element: the count to three, then what keeps the taste. */}
				<div className="r5-pend" data-r5-end={enough ? "keep" : "count"}>
					{enough ? (
						<>
							<div className="r5-pend-say">
								<p className="r5-pend-title font-display">Keep this taste</p>
								<p className="r5-pend-line">A free account remembers what you love.</p>
							</div>
							<Link
								to="/sign-up"
								discover="none"
								className="r5-light r5-pend-btn"
								aria-label="Keep this taste: create a free account"
								data-r5-keep-btn=""
							>
								Create account
								<span aria-hidden className="r5-cap-arrow">
									→
								</span>
							</Link>
						</>
					) : (
						<div className="r5-pend-say r5-pend-wait" data-r5-count={loved.length}>
							<span className="r5-keep-count" aria-hidden>
								{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: one place per loved title
									<i key={i} {...(i < loved.length ? { "data-on": "" } : {})} />
								))}
							</span>
							<p className="r5-pend-line">{countLine(loved.length)}</p>
						</div>
					)}
				</div>
			</div>
		</section>
	)
}

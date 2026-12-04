// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": z4's dock, kept as it behaves.
// Round 8 changes here: one heart for the loved posters (on the newest; none on labels, none on the cap), and the
// count to three as quiet strokes (Pips.tsx). "The panel" below is this variant's taste row with its recommendations.
// The sticky thing of this variant: the visitor's taste, docked at the foot of the screen (over a phone's own dock)
// as one small object that grows with every loved title, and the short way to the recommendations.
// - Nothing loved: a slim pill, centered. Three tiny dashed places and "Tap what you loved": where taps go.
// - A loved title: its poster flies down into the pill (MiniFan.tsx), the pill widens (its skin stretches, a
//   transform), the taste stands in it as its two or three trait words in their colors, and a short glow in those
//   colors goes through it once the poster has landed.
// - The pill rises into a tray that holds the panel's whole flow in small, on one row: the loved posters as a fan
//   (a press takes one back), the sentence, a trait to a line, and the first recommendations as real poster cards
//   with their threads (DockThreads.tsx). "Open full view" scrolls to the real panel. It rises by itself with a
//   loved title where it stands clear of the results' row (if it would stand over the row's foot by a little, the
//   page moves up by that much, as long as the roll's name stays in sight; if by more, as on a phone or in a low
//   window, it waits for a tap), on a tap or a click on the pill, and for a look while a mouse rests on the pill.
//   Folding it is remembered for the session. A pill that would stand over the row that was tapped moves the page
//   the same way; an empty one that would is simply not shown.
// - From three loved the dock's right end is the cap that keeps the taste: "Keep this taste" and the button to an
//   account, on the pill and on the tray. So the moment travels with the visitor.
// - The hand-over: the dock and the real panel never say the same thing at once. The risen tray is on show while it
//   covers all the screen shows of the panel (the moment the panel's top edge reaches the tray's, the tray fades and
//   the panel stands there). The pill says the taste only while the panel is out of sight; while a part of the panel
//   shows, the pill is a handle (the tiny fan and the way up, no words, no cap); with the panel whole on screen the
//   dock is away. Below the panel the pill comes back, so the taste and the cap stay in reach down the page.
// It overlays (position: fixed, r1.css): nothing in the page moves when it changes. Only transform and opacity
// animate. In the document it comes after the stage; in the Tab key's order right after the results (the door).
import {
	ArrowDownIcon,
	ChevronDownIcon,
	ChevronUpIcon,
	FingerPrintIcon,
	HeartIcon,
	SparklesIcon,
} from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, type MouseEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, SparkPoster, type SparkTitle, TASTE_FACTS, recKey, useTasteFactsVersion } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import type { SizeRule } from "~/utils/tmdb-image"
import { DockThreads, type DockThreadsInput } from "./DockThreads"
import { Fan } from "./Fan"
import { MiniFan } from "./MiniFan"
import { Pips } from "./Pips"
import { setFlightHome, tappedJustNow } from "./flight"
import { LOVED_ENOUGH } from "./loved"
import { countLine, linesOf } from "./read"
import { GRID_MAX, reducedMotion, useLayout } from "./model"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import { type Taste, wordsOf } from "./useTaste"

/** The fold is kept for the browser session. */
const STORE = "gw-proto-start-r1:dock"
/** The site's header. */
const HEAD = 64
/** The most the page moves up so that the risen tray stands clear of the row that was tapped. */
const NUDGE_MOST = 96
/** ms a mouse rests on the pill before the tray rises for a look, and after it has left before it folds again. */
const DWELL = 180
const LINGER = 320
/** ms a tray that rose under a resting mouse ignores a press on its cards (the press was meant for the pill). */
const FRESH = 450
/** ms between two recommendations coming up, left to right. */
const STAGGER = 60
/** A recommendation's card in the tray: the site's card size (r1.css `--r1-tray-card`). */
const SIZES: SizeRule[] = [
	["(min-width: 640px)", "122px"],
	[null, "112px"],
]
/** The dock's heights before the browser has measured them (r1.css). */
const HEIGHTS = { pill: 46, tray: 232 }

/** The tray's shape: one row with four cards, with three, or stacked (the sentence beside the fan, the cards under). */
type Shape = "row4" | "row3" | "stack"
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches ? "row4" : window.matchMedia("(min-width: 1024px)").matches ? "row3" : "stack"

/** What the screen shows, as far as the dock cares. */
type Sight = {
	/** The results' row is on screen. */
	rail: boolean
	/** The pill would stand over the feet of the row's posters (a short screen). */
	cover: boolean
	/** A part of the panel is on screen (a strip of it, over the pill's place, at least). */
	part: boolean
	/** Less than that: only the panel's top edge shows, behind the pill or right over it. */
	near: boolean
	/** The panel is on screen whole, or all but: it says everything itself. */
	whole: boolean
	/** The panel has scrolled away upwards: the visitor is in the sections under it. */
	above: boolean
	/** The panel's top edge is under the risen tray's: the tray covers all the screen shows of the panel. */
	clear: boolean
}

/** What the dock is just now: away, the empty pill, the handle, the pill with the taste, or the risen tray. */
export type DockMode = "off" | "empty" | "handle" | "pill" | "tray"
/** What the page needs to know of the dock (index.tsx: the view's one amber fill, the switcher's readout). */
export type DockState = { mode: DockMode; cap: boolean }

/** A layer (or the whole dock) that is not on show: out of the tab order and of a screen reader's way. */
const away = (off: boolean) => (off ? ({ inert: "", "aria-hidden": true } as object) : {})

/** How far above the screen's foot the dock stands (a phone: over its own dock). */
const footOf = (dock: Element) => Number.parseFloat(getComputedStyle(dock).bottom) || 0

const panelBox = () => document.querySelector<HTMLElement>(".r1-panel")

/** To the real panel: its head under the site's header, the whole of it on screen where it fits. */
function toPanel() {
	const panel = panelBox()
	if (!panel) return
	const rect = panel.getBoundingClientRect()
	window.scrollBy({ top: rect.top - (HEAD + 56), behavior: reducedMotion() ? "auto" : "smooth" })
	document.getElementById("r1-panel")?.focus({ preventScroll: true })
}

const sizesOf = ["full", "small"] as const

export function Dock({
	loved,
	taste,
	recs,
	fill,
	onRemove,
	onState,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	/** The cap's button is the view's one amber fill (the dice is out of sight); else it is the outline. */
	fill: boolean
	onRemove: (title: SparkTitle) => void
	onState: (state: DockState) => void
}) {
	const box = useRef<HTMLElement>(null)
	const pillBox = useRef<HTMLDivElement>(null)
	const skin = useRef<HTMLElement>(null)
	const trayBox = useRef<HTMLDivElement>(null)
	const openButton = useRef<HTMLButtonElement>(null)
	const foldButton = useRef<HTMLButtonElement>(null)

	const some = loved.length > 0
	const enough = loved.length >= LOVED_ENOUGH
	const version = useTasteFactsVersion()

	// --- The tray's shape, and both layers' heights.
	const [shape, setShape] = useState<Shape>("row4")
	const [heights, setHeights] = useState(HEIGHTS)
	const sizes = useRef(HEIGHTS)
	sizes.current = heights
	useEffect(() => {
		const read = () => {
			setShape(shapeNow())
			const pill = pillBox.current?.offsetHeight ?? 0
			const tray = trayBox.current?.offsetHeight ?? 0
			if (pill && tray) setHeights((was) => (was.pill === pill && was.tray === tray ? was : { pill, tray }))
		}
		read()
		window.addEventListener("resize", read)
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read)
		for (const part of [pillBox.current, trayBox.current]) if (part) watch?.observe(part)
		return () => {
			window.removeEventListener("resize", read)
			watch?.disconnect()
		}
	}, [])
	const places = shape === "row3" ? 3 : 4

	// --- What the screen shows.
	const [sight, setSight] = useState<Sight | null>(null)
	useEffect(() => {
		const dock = box.current
		if (!dock) return
		let frame = 0
		const read = () => {
			frame = 0
			const panel = panelBox()?.getBoundingClientRect()
			if (!panel) return
			const view = window.innerHeight
			const foot = footOf(dock)
			const pillTop = view - foot - sizes.current.pill
			const trayTop = view - foot - sizes.current.tray
			// The screen's own foot: a phone's dock stands 30 px under this one, a wide screen's edge 12 px.
			const floor = view - foot + (window.matchMedia("(min-width: 1024px)").matches ? 12 : 30)
			const shown = Math.max(0, Math.min(panel.bottom, floor) - Math.max(panel.top, HEAD)) / Math.max(1, panel.height)
			const rail = document.querySelector(".r1-rail-box")?.getBoundingClientRect()
			const card = document.querySelector(".r1-rail-card")?.getBoundingClientRect()
			setSight((was) => {
				// A few pixels between one answer and the other, so an edge that rests on a line doesn't flicker.
				const above = panel.bottom < HEAD + (was?.above ? 68 : 52)
				const part = !above && panel.top < pillTop - (was?.part ? 52 : 68)
				const next: Sight = {
					rail: !!rail && rail.bottom > HEAD + 60 && rail.top < view - foot - 40,
					cover: !!card && card.top < pillTop && card.bottom > pillTop + (was?.cover ? 0 : 4),
					part,
					near: !above && !part && panel.top < floor - 4,
					whole: shown >= (was?.whole ? 0.86 : 0.9),
					above,
					clear: panel.top > trayTop + (was?.clear ? 0 : 8),
				}
				return was &&
					was.rail === next.rail &&
					was.cover === next.cover &&
					was.part === next.part &&
					was.near === next.near &&
					was.whole === next.whole &&
					was.above === next.above &&
					was.clear === next.clear
					? was
					: next
			})
		}
		const ask = () => {
			if (!frame) frame = window.requestAnimationFrame(read)
		}
		read()
		window.addEventListener("scroll", ask, { passive: true })
		window.addEventListener("resize", ask)
		// A roll, a sentence that changes, a tray that grows: things move without a scroll.
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(ask)
		for (const part of [document.querySelector(".r1-stage"), panelBox(), trayBox.current]) if (part) watch?.observe(part)
		return () => {
			window.cancelAnimationFrame(frame)
			window.removeEventListener("scroll", ask)
			window.removeEventListener("resize", ask)
			watch?.disconnect()
		}
	}, [])
	const said = taste.read.sentence.text

	// --- Risen or not.
	// Folded by the visitor: kept for the session, whatever they love next.
	const [folded, setFolded] = useState(false)
	useEffect(() => {
		try {
			if (window.sessionStorage.getItem(STORE) === "folded") setFolded(true)
		} catch {}
	}, [])
	const keepFold = (on: boolean) => {
		setFolded(on)
		try {
			if (on) window.sessionStorage.setItem(STORE, "folded")
			else window.sessionStorage.removeItem(STORE)
		} catch {}
	}
	/** Risen to stay (until folded, or the panel takes over). */
	const [open, setOpen] = useState(false)
	/** Risen for a look: on demand where it can't stay (it would stand over the row), or under a resting mouse. */
	const [peek, setPeek] = useState(false)

	/**
	 * Could the tray rise to stay, right now? The px the page has to move up for it to stand clear of the results'
	 * row (0: it stands clear as things are); null: it can't (the row would be covered by more than a nudge mends,
	 * or the real panel is in sight or would be, or has scrolled away).
	 */
	const planRise = (): number | null => {
		const dock = box.current
		const panel = panelBox()?.getBoundingClientRect()
		if (!dock || !panel || panel.bottom < HEAD + 40) return null
		const trayTop = window.innerHeight - footOf(dock) - sizes.current.tray
		const card = document.querySelector(".r1-rail-card")?.getBoundingClientRect()
		const by = card && card.bottom > HEAD ? Math.max(0, Math.ceil(card.bottom + 8 - trayTop)) : 0
		if (by > NUDGE_MOST) return null
		// The roll's name and the dice stay in sight, and the panel stays under the tray's edge (else the panel is what
		// answers).
		const name = document.getElementById("r1-name")?.getBoundingClientRect()
		if (by > 0 && name && name.top - by < HEAD + 6) return null
		if (panel.top - by <= trayTop + 10) return null
		// At the page's end there is nothing left to move.
		if (by > 0 && window.scrollY + window.innerHeight + by > document.documentElement.scrollHeight) return null
		return by
	}
	/** The px the page has to move up for the pill to stand clear of the row that was tapped (0: it does). */
	const planPill = (): number => {
		const dock = box.current
		const card = document.querySelector(".r1-rail-card")?.getBoundingClientRect()
		if (!dock || !card) return 0
		const pillTop = window.innerHeight - footOf(dock) - sizes.current.pill
		if (card.top >= pillTop || card.bottom <= pillTop) return 0
		const by = Math.ceil(card.bottom + 6 - pillTop)
		const dice = document.querySelector("[data-r1-dice]")?.getBoundingClientRect()
		if (by > NUDGE_MOST || (dice && dice.top - by < HEAD + 8)) return 0
		return window.scrollY + window.innerHeight + by > document.documentElement.scrollHeight ? 0 : by
	}
	const nudgeBy = (by: number) => {
		if (by > 2) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	}

	// A title was loved by a tap: the tray rises with it (unless the visitor folded it), in the same render, so the
	// poster that flies knows where it lands. Everything taken back: the pill is the empty one again.
	const [count, setCount] = useState(loved.length)
	const tapped = useRef(false)
	const nudge = useRef(0)
	if (loved.length !== count) {
		setCount(loved.length)
		if (loved.length === 0) {
			if (open) setOpen(false)
			if (peek) setPeek(false)
		} else if (loved.length > count && typeof window !== "undefined" && tappedJustNow()) {
			tapped.current = true
			const plan = folded || peek ? null : planRise()
			if (plan !== null) {
				nudge.current = plan
				if (!open) setOpen(true)
			} else if (!peek && !open) nudge.current = planPill()
		}
	}
	// The glow in the taste's colors: once the poster has landed.
	const [pulse, setPulse] = useState(0)
	// biome-ignore lint/correctness/useExhaustiveDependencies: after a title was loved
	useEffect(() => {
		if (!tapped.current) return
		tapped.current = false
		nudgeBy(nudge.current)
		nudge.current = 0
		const timer = window.setTimeout(() => setPulse((n) => n + 1), reducedMotion() ? 0 : 620)
		return () => window.clearTimeout(timer)
	}, [count])
	// The session's loved titles are back after a reload: the tray is risen again where it stands clear as things are.
	const restored = useRef(false)
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, when the session's titles arrive
	useEffect(() => {
		if (restored.current || !sight) return
		if (count === 0) return
		restored.current = true
		const plan = tapped.current || folded || open ? null : planRise()
		if (plan !== null && plan <= 2) setOpen(true)
	}, [count, sight])

	const mode: DockMode = !sight
		? "off"
		: !some
			? // Round 8: the empty pill also steps back while the taste row's top shows over its place (the row's own
				// first line says the same there).
				sight.rail && !sight.cover && !sight.above && !sight.whole && !sight.part
				? "empty"
				: "off"
			: peek
				? "tray"
				: sight.above
					? "pill"
					: open
						? sight.clear
							? "tray"
							: "off"
						: sight.whole
							? "off"
							: sight.part
								? "handle"
								: "pill"
	const on = mode !== "off"
	const risen = mode === "tray"
	// A loved poster flies to the dock while the dock is on show, else into the panel's fan. Said while rendering, so
	// the poster that appears with this very render knows.
	if (typeof window !== "undefined") setFlightHome(on ? "dock" : "panel")
	// A look ends when the panel takes over.
	const whole = !!sight?.whole
	useEffect(() => {
		if (peek && whole) setPeek(false)
	}, [peek, whole])

	// --- Rising and folding by hand.
	const focusNext = useRef<"open" | "fold" | null>(null)
	const hover = useRef({ rise: 0, fall: 0, by: false, at: 0 })
	const calm = () => {
		window.clearTimeout(hover.current.rise)
		window.clearTimeout(hover.current.fall)
	}
	useEffect(() => calm, [])
	const unfold = () => {
		calm()
		hover.current.by = false
		focusNext.current = "fold"
		if (folded) keepFold(false)
		const plan = planRise()
		if (plan === null) return setPeek(true)
		setPeek(false)
		setOpen(true)
		nudgeBy(plan)
	}
	const fold = () => {
		calm()
		hover.current.by = false
		focusNext.current = "open"
		if (peek) setPeek(false)
		if (open) {
			setOpen(false)
			keepFold(true)
		}
	}
	// The button that was pressed is in the layer that leaves: its counterpart takes the focus.
	// biome-ignore lint/correctness/useExhaustiveDependencies: after a fold or an unfold
	useEffect(() => {
		const next = focusNext.current
		focusNext.current = null
		if (next) (next === "open" ? openButton : foldButton).current?.focus({ preventScroll: true })
	}, [risen])
	// A mouse that rests on the pill has a look; the tray folds again a moment after the mouse has left the dock.
	const onPillEnter = (event: PointerEvent) => {
		if (event.pointerType !== "mouse" || !some || risen) return
		calm()
		hover.current.rise = window.setTimeout(() => {
			hover.current.by = true
			hover.current.at = performance.now()
			setPeek(true)
		}, DWELL)
	}
	const onDockEnter = (event: PointerEvent) => {
		if (event.pointerType === "mouse") window.clearTimeout(hover.current.fall)
	}
	const onDockLeave = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return
		calm()
		if (hover.current.by)
			hover.current.fall = window.setTimeout(() => {
				hover.current.by = false
				setPeek(false)
			}, LINGER)
	}
	// A press right after the tray rose under the mouse was meant for the pill: it makes the tray stay.
	const onTrayClick = (event: MouseEvent) => {
		if (!hover.current.by || performance.now() - hover.current.at > FRESH) return
		event.preventDefault()
		event.stopPropagation()
		unfold()
	}
	// A look ends with a press anywhere else, and with Escape.
	useEffect(() => {
		if (!peek) return
		const off = (event: Event) => {
			if (!box.current?.contains(event.target as Node)) {
				hover.current.by = false
				setPeek(false)
			}
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [peek])

	// --- What the rest of the page is told.
	const cap = enough && (mode === "pill" || mode === "tray")
	// biome-ignore lint/correctness/useExhaustiveDependencies: the page's setter is stable
	useEffect(() => {
		onState({ mode, cap })
	}, [mode, cap])
	// The prototype's switcher steps out of the dock's way (r1.css): it needs the dock's height.
	const height = risen ? heights.tray : heights.pill
	useEffect(() => {
		const root = document.documentElement
		root.style.setProperty("--r1-dock-h", `${height}px`)
		return () => {
			root.style.removeProperty("--r1-dock-h")
		}
	}, [height])

	// --- The pill widens: its skin stretches from the width it had (a transform; the words stand as they are).
	const widthWas = useRef(0)
	useEffect(() => {
		const pill = pillBox.current
		if (!pill || typeof ResizeObserver === "undefined") return
		const watch = new ResizeObserver(() => {
			const width = pill.offsetWidth
			const was = widthWas.current
			widthWas.current = width
			const el = skin.current
			if (!el || !was || !width || Math.abs(was - width) < 2 || reducedMotion() || typeof el.animate !== "function") return
			el.animate([{ transform: `scaleX(${was / width})` }, { transform: "none" }], {
				duration: 480,
				easing: "cubic-bezier(0.2, 0.9, 0.25, 1.12)",
			})
		})
		watch.observe(pill)
		return () => watch.disconnect()
	}, [])

	// --- The keyboard's order. In the document the dock comes after the stage (it can't stand fixed inside it), but
	// in the order of the Tab key it comes right after the results and before the panel: a door (index.tsx, an empty
	// stop between the two) hands the focus to the dock while the dock has something to press, and the dock's own
	// ends lead on to the panel and back to the results.
	const reach = on && some
	useEffect(() => {
		const dock = box.current
		const door = document.querySelector<HTMLElement>("[data-r1-dock-door]")
		if (!dock || !door) return
		door.tabIndex = reach ? 0 : -1
		if (!reach) return
		const tabbable = (root: Element) =>
			[...root.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")].filter(
				(stop) => stop.tabIndex >= 0 && !stop.closest("[inert]") && stop.getClientRects().length > 0,
			)
		const onDoor = (event: FocusEvent) => {
			const from = event.relatedTarget instanceof Node ? event.relatedTarget : null
			// Reached backwards (from the panel): the dock's last stop.
			const back = !!from && (door.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
			const stops = tabbable(dock)
			stops[back ? stops.length - 1 : 0]?.focus({ preventScroll: true })
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && dock.querySelector("[data-r1-tray]:not([inert])")) {
				event.preventDefault()
				return foldButton.current?.click()
			}
			if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return
			const stops = tabbable(dock)
			const at = stops.indexOf(document.activeElement as HTMLElement)
			const edge = event.shiftKey ? at === 0 : at === stops.length - 1
			const stage = door.closest(".r1-stage")
			if (!edge || !stage) return
			const side = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
			const around = tabbable(stage).filter((stop) => stop !== door && (door.compareDocumentPosition(stop) & side) !== 0)
			const next = event.shiftKey ? around[around.length - 1] : around[0]
			if (!next) return
			event.preventDefault()
			next.focus()
		}
		door.addEventListener("focus", onDoor)
		dock.addEventListener("keydown", onKey)
		return () => {
			door.removeEventListener("focus", onDoor)
			dock.removeEventListener("keydown", onKey)
			door.tabIndex = -1
		}
	}, [reach])

	// --- What the dock says.
	const words = useMemo(() => wordsOf(taste.read), [taste.read])
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	const lines = useMemo(() => linesOf(taste.read.sentence.parts), [taste.read])
	const picks = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	// Which traits each card is tied to (two at most: the ones it stands out for), as in the panel.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(
		() =>
			tiesOf(
				picks,
				words.map((word) => word.key),
				TASTE_FACTS,
			),
		[picks, words, version],
	)
	const input = useMemo<DockThreadsInput>(
		() => ({
			words: words.map((word) => ({ key: word.key, ink: word.ink })),
			ties: Array.from({ length: places }, (_, at) => (picks[at] ? (ties.get(recKey(picks[at].title)) ?? []) : null)),
			fan: loved.length,
		}),
		[words, ties, picks, places, loved.length],
	)
	const lovedKey = loved.map(recKey).join(",")
	const signature = `${shape}|${lovedKey}|${said}|${input.ties.map((tied) => (tied ? tied.join("+") : "-")).join(",")}`
	const settled = !taste.reading && !recs.loading

	// The sentence is set a size down where it is too tall for its place beside the cards.
	const say = useRef<HTMLParagraphElement>(null)
	const [fit, setFit] = useState({ said, shape, size: 0 })
	const size = fit.said === said && fit.shape === shape ? fit.size : 0
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said` is what the lines say
	useLayout(() => {
		const el = say.current
		const room = el?.parentElement
		if (!el || !room || shape === "stack" || size >= sizesOf.length - 1) return
		if (el.offsetHeight > room.clientHeight + 1) setFit({ said, shape, size: size + 1 })
	}, [said, shape, size])

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	let turn = 0
	const delays = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(risen ? order.split(",").filter(Boolean) : [])
	}, [order, risen])

	const saidShort = words.map((word) => word.words).join(", ")
	const glow = {
		"--r1-g1": words[0]?.ink ?? "#fbbf24",
		"--r1-g2": words[1]?.ink ?? words[0]?.ink ?? "#fbbf24",
		"--r1-g3": words[2]?.ink ?? words[1]?.ink ?? words[0]?.ink ?? "#fbbf24",
	} as CSSProperties
	const capButton = (short: boolean) => (
		<Link
			to="/sign-up"
			discover="none"
			className={primaryButtonClass(fill ? "pill" : "outline", "r1-cap-btn")}
			aria-label="Keep this taste: create a free account"
			data-r1-cap-btn={fill ? "fill" : "outline"}
		>
			{short ? (
				<>
					<span className="r1-cap-long">Create account</span>
					<span className="r1-cap-short">Keep it</span>
				</>
			) : (
				"Create account"
			)}
			<span aria-hidden className="r1-cap-arrow">
				→
			</span>
		</Link>
	)

	return (
		<>
			{/* Without scripts nothing can be loved and the dock could never hand over: the panel alone is the page's. */}
			<noscript>
				<style>{".r1-dock{display:none}"}</style>
			</noscript>
			<aside
				ref={box}
				className="r1-dock"
				aria-label="Your taste, kept in reach"
				style={glow}
				data-r1-dock={mode}
				data-r1-shape={shape}
				data-r1-loved={loved.length}
				{...(on ? { "data-r1-on": "" } : away(true))}
				{...(risen ? { "data-r1-risen": "" } : {})}
				{...(sight?.near && (mode === "pill" || mode === "empty") ? { "data-r1-near": "" } : {})}
				onPointerEnter={onDockEnter}
				onPointerLeave={onDockLeave}
			>
				{/* The floor the risen tray stands on: what scrolls under it goes into the night. */}
				<i aria-hidden className="r1-dock-floor" />

				{/* The pill. */}
				<div ref={pillBox} className="r1-pill-dock" data-r1-pill={some ? "loved" : "empty"} {...away(risen)}>
					<i ref={skin} aria-hidden className="r1-dock-skin" />
					{pulse > 0 && <i key={pulse} aria-hidden className="r1-dock-glow" />}
					{some ? (
						<>
							<button
								ref={openButton}
								type="button"
								className="r1-dock-main"
								aria-expanded={false}
								aria-controls="r1-tray"
								aria-label={`Your taste${saidShort ? `: ${saidShort}` : ""}. Show your recommendations`}
								data-r1-dock-open
								onClick={unfold}
								onPointerEnter={onPillEnter}
							>
								<MiniFan loved={loved} home={on && !risen} className="r1-dock-fan" />
								<span className="r1-dock-words" {...(taste.reading ? { "data-r1-reading": "" } : {})}>
									{words.length ? (
										words.map((word, i) => (
											<Fragment key={`${word.key}:${pulse}`}>
												{i ? <i aria-hidden>·</i> : null}
												<b style={{ color: word.ink, "--i": i } as CSSProperties} data-r1-dockword={word.key}>
													<span className="r1-dock-long">{word.words}</span>
													<span className="r1-dock-short">{word.label}</span>
												</b>
											</Fragment>
										))
									) : (
										<span className="r1-dock-wait">Reading your taste</span>
									)}
								</span>
								<span className="r1-dock-more">
									<span>Recommendations</span>
									<ChevronUpIcon aria-hidden />
								</span>
							</button>
							{cap && (
								<span className="r1-cap r1-cap-pill" data-r1-cap="pill">
									<span className="r1-cap-say font-display">Keep this taste</span>
									{capButton(true)}
								</span>
							)}
						</>
					) : (
						<p className="r1-dock-empty">
							<span className="r1-dock-slots" aria-hidden>
								<i />
								<i />
								<i />
							</span>
							<HeartIcon aria-hidden className="r1-dock-heart" />
							Tap what you loved
						</p>
					)}
				</div>

				{/* Risen: the panel's flow in small. */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: only catches a press that was meant for the pill */}
				<div
					ref={trayBox}
					id="r1-tray"
					className="r1-tray"
					role="group"
					aria-label="What you loved, your taste, and your first recommendations"
					data-r1-tray={risen ? "risen" : "folded"}
					{...(enough ? { "data-r1-enough": "" } : {})}
					{...away(!risen)}
					onClickCapture={onTrayClick}
				>
					<i aria-hidden className="r1-tray-skin" />
					{pulse > 0 && <i key={pulse} aria-hidden className="r1-tray-glow" />}
					{shape !== "stack" && <DockThreads root={trayBox} input={input} signature={signature} settled={settled} live={risen} />}

					<div className="r1-tray-zone r1-tray-fan">
						<p className="r1-tray-title">You loved</p>
						<Fan loved={loved} lit={null} flight={on && risen ? "dock" : null} onRemove={onRemove} />
					</div>

					<div className="r1-tray-zone r1-tray-read">
						<p className="r1-tray-title">
							<FingerPrintIcon aria-hidden />
							Your taste
						</p>
						<div className="r1-tray-say-box">
							{said ? (
								<p ref={say} className="r1-tray-say" data-r1-dsay="" data-r1-size={sizesOf[size]}>
									{lines.map((line) => (
										<Fragment key={line.id}>
											{line.key ? (
												<span className="r1-tl r1-tl-word" style={{ "--r1-ink": inkBy.get(line.key) } as CSSProperties} data-r1-dl={line.key}>
													{line.lead ? `${line.lead} ` : null}
													<b className="font-display" style={{ color: inkBy.get(line.key) }} data-r1-dw={line.key}>
														{line.text}
													</b>
													{line.tail ? <i>{line.tail}</i> : null}
												</span>
											) : (
												<span className="r1-tl">{line.text}</span>
											)}{" "}
										</Fragment>
									))}
								</p>
							) : (
								<p className="r1-tray-say r1-tray-wait">Reading your taste</p>
							)}
						</div>
					</div>

					<div className="r1-tray-zone r1-tray-recs">
						<div className="r1-tray-head">
							<p className="r1-tray-title">
								<SparklesIcon aria-hidden className="r1-tray-spark" />
								Recommended for you
							</p>
							{recs.failed ? (
								<button type="button" className="r1-tray-link" onClick={recs.retry}>
									Couldn’t read them. Try again
								</button>
							) : (
								<a
									href="#r1-panel"
									className="r1-tray-link"
									data-r1-dock-full
									onClick={(event) => {
										event.preventDefault()
										toPanel()
									}}
								>
									Open full view
									<ArrowDownIcon aria-hidden />
								</a>
							)}
						</div>
						<ul
							className="r1-tray-row"
							aria-label="Your first recommendations"
							aria-busy={recs.loading || undefined}
							data-r1-dock-recs={picks.length}
						>
							{Array.from({ length: places }, (_, i) => {
								const pick = picks[i]
								const tied = pick ? (ties.get(recKey(pick.title) as RecKey) ?? []) : []
								return (
									// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
									<li key={pick ? recKey(pick.title) : `place-${i}`} className="r1-tray-place" {...(pick ? { "data-on": "" } : {})}>
										<div className="r1-tray-card" data-r1-dc="">
											<i aria-hidden className="r1-tray-ghost" />
											{/* The cards are drawn while the tray is risen only: folded, the real panel has them. */}
											{pick && risen && (
												<div
													key={recKey(pick.title)}
													className="r1-tray-pick"
													style={{ "--r1-wait": `${delays[i]}ms` } as CSSProperties}
													data-r1-dock-pick={recKey(pick.title)}
												>
													{/* The short view: the card and its score; a card's own actions are the full view's. */}
													<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
												</div>
											)}
										</div>
										{/* Stacked: the card's traits as dots of their colors (the row draws the threads). */}
										<span className="r1-tray-dots" aria-hidden>
											{pick ? (
												tied.length ? (
													tied.map((word) => <i key={word} style={{ background: inkBy.get(word) }} />)
												) : (
													<i className="r1-tray-dot-bare" />
												)
											) : null}
										</span>
									</li>
								)
							})}
						</ul>
					</div>

					{/* The right end: the count to three, then the cap that keeps the taste. */}
					<div className="r1-tray-end" data-r1-cap={enough ? "tray" : "wait"}>
						{enough ? (
							<div className="r1-cap r1-cap-tray">
								<span className="r1-cap-say font-display">Keep this taste</span>
								<span className="r1-cap-line">A free account remembers what you love.</span>
								{capButton(false)}
							</div>
						) : (
							<div className="r1-tray-count">
								<Pips count={loved.length} />
								<p>{countLine(loved.length)}</p>
							</div>
						)}
					</div>
					<button
						ref={foldButton}
						type="button"
						className="r1-tray-fold"
						aria-label="Fold your taste away"
						title="Fold away"
						aria-expanded
						aria-controls="r1-tray"
						data-r1-dock-fold
						onClick={fold}
					>
						<ChevronDownIcon aria-hidden />
					</button>
				</div>
			</aside>
		</>
	)
}

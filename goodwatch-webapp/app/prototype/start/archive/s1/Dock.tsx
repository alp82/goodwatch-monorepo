// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r4, "Warm above, cool below".
// r3's dock, as it behaves (the owner on round 7's dock, z4: "the dock + expansion are great"), with the hand-over
// z4 had: the page has a section of its own again (Horizon.tsx: the taste band and, under it, the recommendations),
// and the dock and that section never say the same thing at once.
// - While the band is out of sight (a phone's first screen, a low window) the dock is r3's: the pill, the tray.
// - The risen tray stays while it covers all the screen shows of the band; the moment the band's top edge reaches
//   the tray's, the tray goes and the band stands there. With the band on screen the dock is away, and a loved
//   poster flies into the band's own row. Nothing rises over a band that is in sight.
// - Below the section (How it works, Where to start, the footer) the pill is back, with the tray for a look.
// What follows is r3's description of the dock itself.
// - Nothing loved: a slim pill, centered. Three tiny dashed places and "Tap what you loved": where taps go.
// - A loved title: its poster flies down into the pill (MiniFan.tsx), the pill widens (its skin stretches, a
//   transform) and the taste stands in it as its two or three trait words in their colors. Until the tray has been
//   seen once, the pill's right end says "See what fits"; from three loved it carries the small light button that
//   keeps the taste.
// - The pill rises into a tray, on its own surface, under the heading "Recommended for you": the loved posters as a
//   small fan (a press takes one back), ONE short line per trait down to the taste as columns (Taste.tsx), the
//   recommendations as plain poster cards with a thin bar under each in the colors of the traits it has, and the
//   right end: the count to three, then "Keep this taste" with the site's light button.
//   On a wide screen it rises by itself with a loved title where it stands clear of the results' row (if it would
//   stand over the row's foot by a little, the page moves up by that much, as long as the roll's name stays in sight),
//   on a click on the pill, and for a look while a mouse rests on the pill. Folding it is remembered for the session.
//   On a phone it is a sheet over the page, on demand: it comes up on a tap on the pill, stands clear of the phone's
//   own dock, and goes with a swipe down, a tap outside, Escape, or its own button.
// - Scrolling on: the tray belongs to the results' row. Once the row has gone up the screen the dock is the slim pill
//   again and stays that all the way down the page (How it works, Where to start, the footer); a tap or a resting
//   mouse shows the tray for a look.
// It overlays (position: fixed, s.css): nothing in the page moves when it changes. Only transform and opacity
// animate. In the document it comes after the stage; in the Tab key's order right after the results (the door).
import { ChevronDownIcon, ChevronUpIcon, FingerPrintIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import {
	type CSSProperties,
	Fragment,
	type MouseEvent,
	type PointerEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { SparkPoster, type SparkTitle, TASTE_FACTS, recKey, traitsOf, useTasteFactsVersion } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import { ScrollCue } from "./Cue"
import { KEEP_TITLE, KeepButton, KeepSay } from "./Keep"
import { MiniFan } from "./MiniFan"
import { TrayTaste, segmentsOf } from "./Taste"
import { setFlightHome, tappedJustNow } from "./flight"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, type Options, RECS_RAIL, RECS_ROW, reducedMotion, useLayout } from "./model"
import { type Wire, useTrait, wireOf } from "./useTrait"
import type { RankedRecs } from "./useRanked"
import { type Taste, wordsOf } from "./useTaste"

/** The fold, and whether the tray has been seen, are kept for the browser session. */
const STORE = "gw-proto-start-s:dock"
const SEEN = "gw-proto-start-s:seen"
/** The site's header. */
const HEAD = 64
/** The most the page moves up so that the risen tray stands clear of the row that was tapped. */
const NUDGE_MOST = 96
/** The air kept between the row's foot and the risen tray. */
const CLEAR = 6
/** The row has gone this far up from the tray's top edge: the tray folds (and comes back a little sooner). */
const PAST = 150
const PAST_BACK = 104
/** ms a mouse rests on the pill before the tray rises for a look, and after it has left before it folds again. */
const DWELL = 180
const LINGER = 320
/** ms a tray that rose under a resting mouse ignores a press on its cards (the press was meant for the pill). */
const FRESH = 450
/** ms between two recommendations coming up, left to right. */
const STAGGER = 60
/** px a finger pulls the sheet down before it lets go of it. */
const PULL = 64
/** A recommendation's card in the tray: the site's card size (s.css `--s-tray-card`). */
const SIZES: SizeRule[] = [[null, "120px"]]
/** The dock's heights before the browser has measured them (s.css). */
const HEIGHTS = { pill: 46, tray: 225 }

/** The tray's shape: one row with four cards, with three, or a phone's sheet (stacked, the cards a rail). */
type Shape = "row4" | "row3" | "stack"
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches ? "row4" : window.matchMedia("(min-width: 1024px)").matches ? "row3" : "stack"

/** What the screen shows, as far as the dock cares. */
type Sight = {
	/** The results' row is on screen. */
	rail: boolean
	/** The pill would stand over the feet of the row's posters (a short screen). */
	cover: boolean
	/** The row has gone up the screen (or away): the visitor is on the rest of the page. */
	past: boolean
	/** The page's own taste band shows over the screen's foot: it says what the dock would. */
	band: boolean
	/** The page's own section has scrolled away upwards: the visitor is in what follows it. */
	above: boolean
	/** The band's top edge is under the risen tray's: the tray covers all the screen shows of the band. */
	clear: boolean
	/** A strip of the band shows at the screen's foot, too little to take over: the pill stands over it. */
	under: boolean
}
/**
 * px of the band that show over the screen's foot before it takes over (and a little less before it lets go): enough
 * for its words to be read. A wide screen's band is one row; stacked, the words stand under the loved posters.
 */
const bandOn = () => (window.matchMedia("(min-width: 1024px)").matches ? 76 : 150)
const BAND_SLACK = 20

/** What the dock is just now: away, the empty pill, the pill with the taste, or the risen tray. */
export type DockMode = "off" | "empty" | "pill" | "tray"
/** What the page needs to know of the dock (index.tsx: the switcher's readout). */
export type DockState = { mode: DockMode; cap: boolean }

/** A layer (or the whole dock) that is not on show: out of the tab order and of a screen reader's way. */
const away = (off: boolean) => (off ? ({ inert: "", "aria-hidden": true } as object) : {})

/** How far above the screen's foot the dock stands (a phone: over its own dock). */
const footOf = (dock: Element) => Number.parseFloat(getComputedStyle(dock).bottom) || 0

const firstCard = () => document.querySelector(".s-rail-card")?.getBoundingClientRect()
const bandBox = () => document.querySelector(".s-hz-band")?.getBoundingClientRect()
const sectBox = () => document.querySelector(".s-hz")?.getBoundingClientRect()
/** The screen's own foot: a phone's dock stands 30 px under this one, a wide screen's edge 12 px. */
const floorOf = (dock: Element) =>
	window.innerHeight - footOf(dock) + (window.matchMedia("(min-width: 1024px)").matches ? 12 : 30)

const countLine = (count: number) =>
	`${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`

export function Dock({
	loved,
	taste,
	recs,
	onRemove,
	onState,
	options,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	onRemove: (title: SparkTitle) => void
	onState: (state: DockState) => void
	options: Options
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
	const shapeIs = useRef<Shape>("row4")
	const [heights, setHeights] = useState(HEIGHTS)
	const sizes = useRef(HEIGHTS)
	sizes.current = heights
	useEffect(() => {
		const read = () => {
			shapeIs.current = shapeNow()
			setShape(shapeIs.current)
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
	const sheet = shape === "stack"
	const places = shape === "row3" ? RECS_ROW - 1 : shape === "row4" ? RECS_ROW : RECS_RAIL

	// --- What the screen shows.
	const [sight, setSight] = useState<Sight | null>(null)
	useEffect(() => {
		const dock = box.current
		if (!dock) return
		let frame = 0
		const read = () => {
			frame = 0
			const view = window.innerHeight
			const foot = footOf(dock)
			const pillTop = view - foot - sizes.current.pill
			const trayTop = view - foot - sizes.current.tray
			const rail = document.querySelector(".s-rail-box")?.getBoundingClientRect()
			const card = firstCard()
			const band = bandBox()
			const sect = sectBox()
			const floor = floorOf(dock)
			setSight((was) => {
				// A few pixels between one answer and the other, so an edge that rests on a line doesn't flicker.
				const above = !!sect && sect.bottom < HEAD + (was?.above ? 68 : 52)
				const next: Sight = {
					rail: !!rail && rail.bottom > HEAD + 60 && rail.top < view - foot - 40,
					cover: !!card && card.top < pillTop && card.bottom > pillTop + (was?.cover ? 0 : 4),
					past: !card || card.bottom < trayTop - (was?.past ? PAST_BACK : PAST),
					band: !above && !!band && band.top < floor - bandOn() + (was?.band ? BAND_SLACK : 0),
					above,
					clear: !band || band.top > trayTop + (was?.clear ? 0 : 8),
					under: !above && !!band && band.top < floor - 2 && band.bottom > pillTop,
				}
				return was &&
					was.rail === next.rail &&
					was.cover === next.cover &&
					was.past === next.past &&
					was.band === next.band &&
					was.above === next.above &&
					was.clear === next.clear &&
					was.under === next.under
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
		// A roll, a tray that grows: things move without a scroll.
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(ask)
		for (const part of [document.querySelector(".s-stage"), document.querySelector(".s-hz"), trayBox.current, pillBox.current])
			if (part) watch?.observe(part)
		return () => {
			window.cancelAnimationFrame(frame)
			window.removeEventListener("scroll", ask)
			window.removeEventListener("resize", ask)
			watch?.disconnect()
		}
	}, [])
	const said = taste.read.sentence.text

	// --- Risen or not.
	// Folded by the visitor: kept for the session, whatever they love next. Seen: the tray has been on show once.
	const [folded, setFolded] = useState(false)
	const [seen, setSeen] = useState(false)
	useEffect(() => {
		try {
			if (window.sessionStorage.getItem(STORE) === "folded") setFolded(true)
			if (window.sessionStorage.getItem(SEEN) === "1") setSeen(true)
		} catch {}
	}, [])
	const keepFold = (on: boolean) => {
		setFolded(on)
		try {
			if (on) window.sessionStorage.setItem(STORE, "folded")
			else window.sessionStorage.removeItem(STORE)
		} catch {}
	}
	/** Risen to stay (until folded, or the row has gone up the screen). */
	const [open, setOpen] = useState(false)
	/** Risen for a look: a phone's sheet, a tray over the rest of the page, or one under a resting mouse. */
	const [peek, setPeek] = useState(false)

	/**
	 * Could the tray rise to stay, right now? The px the page has to move up for it to stand clear of the results'
	 * row (0: it stands clear as things are); null: it can't (a phone's sheet; the row would be covered by more than
	 * a nudge mends; or the row has gone up the screen).
	 */
	const planRise = (): number | null => {
		const dock = box.current
		const card = firstCard()
		if (!dock || !card || shapeIs.current === "stack") return null
		const trayTop = window.innerHeight - footOf(dock) - sizes.current.tray
		if (card.bottom < trayTop - PAST) return null
		// The page's own band is in sight: it answers, and nothing rises over it.
		const band = bandBox()
		if (band && band.top < floorOf(dock) - bandOn() + BAND_SLACK) return null
		const by = Math.max(0, Math.ceil(card.bottom + CLEAR - trayTop))
		if (by > NUDGE_MOST) return null
		// The band stays under the tray's edge (else the band is what answers).
		if (band && band.top - by <= trayTop + 10) return null
		// The roll's tags stay in sight.
		const name = document.querySelector("[data-s-tags]")?.getBoundingClientRect()
		if (by > 0 && name && name.top - by < HEAD - 2) return null
		// At the page's end there is nothing left to move.
		if (by > 0 && window.scrollY + window.innerHeight + by > document.documentElement.scrollHeight) return null
		return by
	}
	/** The px the page has to move up for the pill to stand clear of the row that was tapped (0: it does). */
	const planPill = (): number => {
		const dock = box.current
		const card = firstCard()
		if (!dock || !card) return 0
		const pillTop = window.innerHeight - footOf(dock) - sizes.current.pill
		if (card.top >= pillTop || card.bottom <= pillTop) return 0
		const by = Math.ceil(card.bottom + 6 - pillTop)
		const dice = document.querySelector("[data-s-dice]")?.getBoundingClientRect()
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
	// The words come in anew with what was loved.
	const [pulse, setPulse] = useState(0)
	// biome-ignore lint/correctness/useExhaustiveDependencies: after a title was loved
	useEffect(() => {
		if (!tapped.current) return
		tapped.current = false
		nudgeBy(nudge.current)
		nudge.current = 0
		setPulse((n) => n + 1)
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
			? sight.rail && !sight.cover && !sight.band && !sight.above
				? "empty"
				: "off"
			: peek
				? "tray"
				: sight.above
					? "pill"
					: open && !sight.past && !sheet
						? sight.clear
							? "tray"
							: "off"
						: sight.band
							? "off"
							: "pill"
	const on = mode !== "off"
	const risen = mode === "tray"
	// A loved poster flies to the dock while the dock is on show, else into the band's own row. Said while rendering,
	// so the poster that appears with this very render knows.
	if (typeof window !== "undefined") setFlightHome(on ? "dock" : "panel")
	// A look (on a wide screen) ends when the band takes over.
	const handed = !!sight?.band && !sight.above && !sheet
	useEffect(() => {
		if (peek && handed) setPeek(false)
	}, [peek, handed])
	// The tray has been seen: the pill stops saying "See what fits".
	useEffect(() => {
		if (!risen || seen) return
		setSeen(true)
		try {
			window.sessionStorage.setItem(SEEN, "1")
		} catch {}
	}, [risen, seen])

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
		if (open && !sight?.past && !sheet) {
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
	const pulled = useRef(0)
	const onTrayClick = (event: MouseEvent) => {
		// The end of a pull on the sheet is not a press on what was under the finger.
		if (performance.now() - pulled.current < 350) {
			event.preventDefault()
			event.stopPropagation()
			return
		}
		if (!hover.current.by || performance.now() - hover.current.at > FRESH) return
		event.preventDefault()
		event.stopPropagation()
		unfold()
	}
	// A look ends with a press anywhere else; any risen tray folds with Escape.
	const foldNow = useRef(fold)
	foldNow.current = fold
	useEffect(() => {
		if (!risen) return
		const off = (event: Event) => {
			if (peek && !box.current?.contains(event.target as Node)) {
				hover.current.by = false
				setPeek(false)
			}
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return
			// A tag's choices, the intro film: whatever is open over the page closes first.
			if (document.querySelector("[role='dialog']:not([aria-hidden='true'])")) return
			event.preventDefault()
			foldNow.current()
		}
		document.addEventListener("pointerdown", off)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", off)
			document.removeEventListener("keydown", onKey)
		}
	}, [risen, peek])

	// --- A phone's sheet goes with a pull down (a transform under the finger; let go past PULL px and it folds).
	const pull = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null)
	const settle = () => {
		const tray = trayBox.current
		if (!tray) return
		tray.style.transition = ""
		tray.style.transform = ""
	}
	const onPullStart = (event: PointerEvent) => {
		if (!sheet || event.pointerType === "mouse") return
		pull.current = { id: event.pointerId, x: event.clientX, y: event.clientY, on: false }
	}
	const onPullMove = (event: PointerEvent) => {
		const now = pull.current
		const tray = trayBox.current
		if (!now || now.id !== event.pointerId || !tray) return
		const dx = event.clientX - now.x
		const dy = event.clientY - now.y
		if (!now.on) {
			if (dy > 8 && dy > Math.abs(dx) * 1.2) now.on = true
			else if (Math.abs(dx) > 12 || dy < -12) pull.current = null
			if (!now.on) return
		}
		tray.style.transition = "none"
		tray.style.transform = `translateY(${Math.max(0, dy)}px)`
	}
	const onPullEnd = (event: PointerEvent) => {
		const now = pull.current
		pull.current = null
		if (!now?.on) return
		pulled.current = performance.now()
		settle()
		if (event.type === "pointerup" && event.clientY - now.y > PULL) fold()
	}

	// --- What the rest of the page is told.
	const cap = enough && (mode === "pill" || mode === "tray")
	// biome-ignore lint/correctness/useExhaustiveDependencies: the page's setter is stable
	useEffect(() => {
		onState({ mode, cap })
	}, [mode, cap])
	// The prototype's switcher steps out of the dock's way (s.css): it needs the dock's height.
	const height = risen ? heights.tray : heights.pill
	useEffect(() => {
		const root = document.documentElement
		root.style.setProperty("--s-dock-h", `${height}px`)
		return () => {
			root.style.removeProperty("--s-dock-h")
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
	// in the order of the Tab key it comes right after the results: a door (index.tsx, an empty stop after them) hands
	// the focus to the dock while the dock has something to press, and the dock's own ends lead on and back.
	const reach = on && some
	useEffect(() => {
		const dock = box.current
		const door = document.querySelector<HTMLElement>("[data-s-dock-door]")
		if (!dock || !door) return
		door.tabIndex = reach ? 0 : -1
		if (!reach) return
		const tabbable = (root: Element) =>
			[...root.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")].filter(
				(stop) => stop.tabIndex >= 0 && !stop.closest("[inert]") && stop.getClientRects().length > 0,
			)
		const onDoor = (event: FocusEvent) => {
			const from = event.relatedTarget instanceof Node ? event.relatedTarget : null
			// Reached backwards (from what follows the results): the dock's last stop.
			const back = !!from && (door.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
			const stops = tabbable(dock)
			stops[back ? stops.length - 1 : 0]?.focus({ preventScroll: true })
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return
			const stops = tabbable(dock)
			const at = stops.indexOf(document.activeElement as HTMLElement)
			const edge = event.shiftKey ? at === 0 : at === stops.length - 1
			const stage = door.closest(".s-stage")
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
	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const picks = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	// Which of the taste's traits each card has itself: a card's bar has one place per trait, as in the page's own
	// section (Horizon.tsx).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const has = useMemo(
		() => new Map(picks.map((pick) => [recKey(pick.title), new Set(traitsOf(taste.read, TASTE_FACTS, recKey(pick.title)))])),
		[picks, taste.read, version],
	)

	// --- The one trait that is pointed at (round 9, point 5): a tap on its words in a phone's sheet, a mouse over them
	// in a wide screen's tray. Its cards rise; in the sheet its line runs to them (useTrait.ts: the wire).
	const traitKeys = useMemo(() => segments.map((seg) => seg.key), [segments])
	const sayBox = useRef<HTMLDivElement>(null)
	const trait = useTrait(traitKeys, sayBox)
	const active = risen ? trait.active : null
	const release = trait.release
	useEffect(() => {
		if (!risen) release()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [risen])
	const hitKeys = active ? picks.map((pick) => recKey(pick.title)).filter((key) => has.get(key)?.has(active)) : []
	const hitKey = hitKeys.join(",")
	const recsRow = useRef<HTMLUListElement>(null)
	const [wire, setWire] = useState<Wire | null>(null)
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `order` and `hitKey` say what the row shows
	useLayout(() => {
		const read = () => {
			const tray = trayBox.current
			const list = recsRow.current
			const mark = active ? tray?.querySelector<HTMLElement>(`[data-s-mark="${active}"]`) : null
			const cards = list ? [...list.querySelectorAll<HTMLElement>("[data-s-hit]")] : []
			setWire(sheet && tray && list && mark ? wireOf(tray, mark, list, cards, 2) : null)
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, sheet, order, hitKey])
	// The sheet's rail: the first card that has the trait comes into sight.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per trait that is pointed at
	useEffect(() => {
		const list = recsRow.current
		if (!active || !sheet || !list) return
		const first = list.querySelector<HTMLElement>("[data-s-hit]")
		if (!first) return
		const pad = Number.parseFloat(getComputedStyle(list).paddingLeft) || 0
		const seen = first.offsetLeft >= list.scrollLeft && first.offsetLeft + first.offsetWidth <= list.scrollLeft + list.clientWidth
		if (!seen) list.scrollTo({ left: Math.max(0, first.offsetLeft - pad), behavior: reducedMotion() ? "auto" : "smooth" })
	}, [active, sheet])

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const delays = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(risen ? order.split(",").filter(Boolean) : [])
	}, [order, risen])

	const saidShort = words.map((word) => word.words).join(", ")
	// On the pill: the site's primary amber pill, small (the tray and the band have the showy one).
	const capLink = (
		<Link
			to="/sign-up"
			discover="none"
			className={primaryButtonClass("pill", "s-cap-btn")}
			aria-label={`${KEEP_TITLE}: create a free account`}
			data-s-cap-btn="pill"
		>
			<span className="s-cap-long">{KEEP_TITLE}</span>
			<span className="s-cap-short">Save it</span>
		</Link>
	)
	const activeInk = active ? segments.find((seg) => seg.key === active)?.ink : undefined

	return (
		<>
			{/* Without scripts nothing can be loved: no dock. */}
			<noscript>
				<style>{".s-dock{display:none}"}</style>
			</noscript>
			<aside
				ref={box}
				className="s-dock"
				aria-label="Your taste and your recommendations"
				data-s-dock={mode}
				data-s-shape={shape}
				data-s-loved={loved.length}
				{...(on ? { "data-s-on": "" } : away(true))}
				{...(risen ? { "data-s-risen": "" } : {})}
				{...(seen ? { "data-s-seen": "" } : {})}
				{...(sight?.under && !sight.band ? { "data-s-under": "" } : {})}
				{...(said ? {} : { "data-s-unread": "" })}
				onPointerEnter={onDockEnter}
				onPointerLeave={onDockLeave}
			>
				{/* A phone's sheet: the page steps back behind it, and a tap there folds it. */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: the sheet's own button and Escape do the same */}
				<i aria-hidden className="s-dock-scrim" data-s-scrim="" onClick={fold} />

				{/* The pill. */}
				<div ref={pillBox} className="s-pill-dock" data-s-pill={some ? "loved" : "empty"} {...away(risen)}>
					<i ref={skin} aria-hidden className="s-dock-skin" />
					{some ? (
						<>
							<button
								ref={openButton}
								type="button"
								className="s-dock-main"
								aria-expanded={false}
								aria-controls="s-tray"
								aria-label={`Your taste${saidShort ? `: ${saidShort}` : ""}. Show your recommendations`}
								data-s-dock-open
								onClick={unfold}
								onPointerEnter={onPillEnter}
							>
								<MiniFan loved={loved} home={on && !risen} className="s-dock-fan" />
								<span className="s-dock-words" {...(taste.reading ? { "data-s-reading": "" } : {})}>
									{words.length ? (
										words.map((word, i) => (
											<Fragment key={`${word.key}:${pulse}`}>
												{i ? <i aria-hidden>·</i> : null}
												<b style={{ color: word.ink, "--i": i } as CSSProperties} data-s-dockword={word.key}>
													<span className="s-dock-long">{word.words}</span>
													<span className="s-dock-short">{word.label}</span>
												</b>
											</Fragment>
										))
									) : (
										<span className="s-dock-wait">Reading your taste</span>
									)}
								</span>
								<span className="s-dock-more" data-s-more={seen ? "seen" : "new"}>
									<span className="s-dock-more-new">See what fits</span>
									<span className="s-dock-more-seen">Recommendations</span>
									<ChevronUpIcon aria-hidden />
								</span>
							</button>
							{cap && <span className="s-cap-pill" data-s-cap="pill">{capLink}</span>}
						</>
					) : (
						<p className="s-dock-empty">
							<span className="s-dock-slots" aria-hidden>
								<i />
								<i />
								<i />
							</span>
							Tap what you loved
						</p>
					)}
				</div>

				{/* Risen: the taste, and the recommendations on their own surface. */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: only catches a press that was meant for the pill */}
				<div
					ref={trayBox}
					id="s-tray"
					className="s-tray"
					role="group"
					aria-label="What you loved, your taste, and your recommendations"
					data-s-tray={risen ? "risen" : "folded"}
					{...(enough ? { "data-s-enough": "" } : {})}
					{...(active ? { "data-s-active": active } : {})}
					style={activeInk ? ({ "--s-act": activeInk } as CSSProperties) : undefined}
					{...away(!risen)}
					onClickCapture={onTrayClick}
					onPointerDown={onPullStart}
					onPointerMove={onPullMove}
					onPointerUp={onPullEnd}
					onPointerCancel={onPullEnd}
				>
					<i aria-hidden className="s-tray-skin" />
					<i aria-hidden className="s-tray-grip" />

					<div ref={sayBox} className="s-tray-zone s-tray-taste">
						<p className="s-tray-title">
							<FingerPrintIcon aria-hidden />
							Your taste
						</p>
						<TrayTaste
							loved={loved}
							segments={segments}
							reading={taste.reading}
							flight={on && risen ? "dock" : null}
							onRemove={onRemove}
							active={active}
							bind={trait.bind}
							onLeave={trait.leave}
						/>
					</div>

					<div className="s-tray-zone s-tray-recs">
						<div className="s-tray-head">
							<p className="s-tray-title" id="s-tray-recs">
								<SparklesIcon aria-hidden className="s-tray-spark" />
								Recommended for you
							</p>
							{recs.failed ? (
								<button type="button" className="s-tray-link" onClick={recs.retry}>
									Couldn’t read them. Try again
								</button>
							) : null}
						</div>
						<div className="s-tray-rail">
						<ul
							ref={recsRow}
							className="s-tray-row"
							aria-labelledby="s-tray-recs"
							aria-busy={recs.loading || undefined}
							data-s-dock-recs={picks.length}
						>
							{Array.from({ length: places }, (_, i) => {
								const pick = picks[i]
								const own = pick ? has.get(recKey(pick.title)) : undefined
								const hit = !!pick && !!active && !!own?.has(active)
								return (
									// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
									<li
										key={pick ? recKey(pick.title) : `place-${i}`}
										className="s-tray-place"
										{...(pick ? { "data-on": "" } : {})}
										{...(hit ? { "data-s-hit": "" } : {})}
									>
										<i aria-hidden className="s-tray-drop" />
										<div className="s-tray-card">
											<i aria-hidden className="s-tray-ghost" />
											{/* The cards are drawn while the tray is risen only. */}
											{pick && risen && (
												<div
													key={recKey(pick.title)}
													className="s-tray-pick"
													style={{ "--s-wait": `${delays[i]}ms` } as CSSProperties}
													data-s-dock-pick={recKey(pick.title)}
												>
													<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
												</div>
											)}
										</div>
										{/* What the card has of the taste: a thin bar with one place per trait, in the trait's color
										    where the card has it. */}
										<span className="s-tray-bar" aria-hidden data-s-bar={pick ? (own?.size ?? 0) : "none"}>
											{pick
												? words.map((word) => (
														<i
															key={word.key}
															style={own?.has(word.key) ? { background: word.ink } : undefined}
															{...(own?.has(word.key) ? { "data-s-has": "" } : {})}
															{...(word.key === active ? { "data-s-on": "" } : {})}
														/>
													))
												: null}
										</span>
									</li>
								)
							})}
							{/* A phone's sheet: the wire's last stretch, over the cards that have the trait. */}
							{wire ? (
								<li
									key={`bus-${active}`}
									aria-hidden
									role="presentation"
									className="s-tray-bus"
									style={{ left: wire.bus.left, width: wire.bus.width }}
									data-s-bus={active}
								/>
							) : null}
						</ul>
						{/* A phone's sheet: the rail says that it scrolls. */}
						<ScrollCue scroller={recsRow} mode={options.cue} name="Recommended for you" watch={`${order}:${risen}`} className="s-tray-cue" />
						</div>
					</div>

					{/* A phone's sheet: the wire from the trait's mark to the rail (useTrait.ts). */}
					{wire ? (
						<>
							<i
								key={`run-${active}`}
								aria-hidden
								className="s-wire s-wire-run"
								style={{ left: wire.run.left, top: wire.run.top, width: wire.run.width }}
								data-s-wire={active}
							/>
							<i
								key={`riser-${active}`}
								aria-hidden
								className="s-wire s-wire-riser"
								style={{ left: wire.riser.left, top: wire.riser.top, height: wire.riser.height }}
							/>
						</>
					) : null}

					{/* The right end (a phone: the foot): the count to three, then what saves the taste. */}
					<div className="s-tray-end" data-s-cap={enough ? "tray" : "wait"}>
						{enough ? (
							<KeepSay className="s-keep-say" />
						) : (
							<div className="s-keep-say s-keep-wait">
								<span className="s-keep-count" aria-hidden>
									{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: one place per loved title
										<i key={i} {...(i < loved.length ? { "data-on": "" } : {})} />
									))}
								</span>
								<p className="s-keep-line">{countLine(loved.length)}</p>
							</div>
						)}
						{enough && <KeepButton look={options.cta} label={options.ctaLabel} className="s-keep-btn" />}
					</div>
					<button
						ref={foldButton}
						type="button"
						className="s-tray-fold"
						aria-label="Fold your taste away"
						title="Fold away"
						aria-expanded
						aria-controls="s-tray"
						data-s-dock-fold
						onClick={fold}
					>
						<ChevronDownIcon aria-hidden />
					</button>
				</div>
			</aside>
		</>
	)
}

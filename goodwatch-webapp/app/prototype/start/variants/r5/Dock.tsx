// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r5, "Point and see": the dock.
// r3's dock (the pill and its tray: the fan, one short line per trait, the taste as columns, plain cards with a thin
// bar in their traits' colors, the light button), with z4's hand-over back: this variant has a section in the page
// again (Panel.tsx), directly under the results, and the dock and that section never say the same thing at once.
// - Nothing loved: a slim pill, centered ("Tap what you loved"), while the section is out of sight.
// - A loved title: its poster flies down into the pill (MiniFan.tsx), the pill widens and the taste stands in it as
//   its two or three trait words. From three loved it carries the small light button that keeps the taste.
// - The pill rises into the tray. On a wide screen by itself with a loved title where it stands clear of the
//   results' row (the page moves up a little for that, if it must) and covers what the screen shows of the section;
//   on a click; and for a look while a mouse rests on the pill. On a phone it is a sheet, on a tap.
// - The hand-over (z4's): the risen tray is on show while it covers all the screen shows of the section; the moment
//   the section's top edge reaches the tray's, the tray fades and the section stands there. The pill says the taste
//   only while the section is out of sight; while the section shows (a strip of it over the pill's place is enough)
//   the dock is away, and a loved poster flies into the section's own fan (z4 kept a small handle there: over this
//   section's cards it was in the way). Below the section the pill comes back and stays down the rest of the page.
// It overlays (position: fixed, r5.css): nothing in the page moves when it changes. Only transform and opacity
// animate. In the document it comes after the stage; in the Tab key's order right after the results (the door).
import { ArrowDownIcon, ChevronDownIcon, ChevronUpIcon, FingerPrintIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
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
import { type RecKey, SparkPoster, type SparkTitle, TASTE_FACTS, recKey, useTasteFactsVersion } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import { MiniFan } from "./MiniFan"
import { TrayTaste, segmentsOf } from "./Taste"
import { setFlightHome, tappedJustNow } from "./flight"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, RECS_RAIL, RECS_ROW, reducedMotion } from "./model"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import { type Taste, wordsOf } from "./useTaste"

/** The fold, and whether the tray has been seen, are kept for the browser session. */
const STORE = "gw-proto-start-r5:dock"
const SEEN = "gw-proto-start-r5:seen"
/** The site's header. */
const HEAD = 64
/** The most the page moves up so that the risen tray stands clear of the row that was tapped. */
const NUDGE_MOST = 96
/** The air kept between the row's foot and the risen tray. */
const CLEAR = 6
/** ms a mouse rests on the pill before the tray rises for a look, and after it has left before it folds again. */
const DWELL = 180
const LINGER = 320
/** ms a tray that rose under a resting mouse ignores a press on its cards (the press was meant for the pill). */
const FRESH = 450
/** ms between two recommendations coming up, left to right. */
const STAGGER = 60
/** px a finger pulls the sheet down before it lets go of it. */
const PULL = 64
/** A recommendation's card in the tray: the site's card size (r5.css `--r5-tray-card`). */
const SIZES: SizeRule[] = [[null, "120px"]]
/** The dock's heights before the browser has measured them (r5.css). */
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
	/** A part of the section is on screen (a strip of it, over the pill's place, at least). */
	part: boolean
	/** Less than that: only the section's top edge shows, behind the pill or right over it. */
	near: boolean
	/** The section is on screen whole, or all but: it says everything itself. */
	whole: boolean
	/** The section has scrolled away upwards: the visitor is on the rest of the page. */
	above: boolean
	/** The section's top edge is under the risen tray's: the tray covers all the screen shows of the section. */
	clear: boolean
}

/** What the dock is just now: away, the empty pill, the pill with the taste, or the risen tray. */
export type DockMode = "off" | "empty" | "pill" | "tray"
/** What the page needs to know of the dock (index.tsx: the switcher's readout). */
export type DockState = { mode: DockMode; cap: boolean }

/** A layer (or the whole dock) that is not on show: out of the tab order and of a screen reader's way. */
const away = (off: boolean) => (off ? ({ inert: "", "aria-hidden": true } as object) : {})

/** How far above the screen's foot the dock stands (a phone: over its own dock). */
const footOf = (dock: Element) => Number.parseFloat(getComputedStyle(dock).bottom) || 0

const firstCard = () => document.querySelector(".r5-rail-card")?.getBoundingClientRect()
const panelBox = () => document.querySelector<HTMLElement>(".r5-panel")

/** To the section in the page: its head under the site's header, the whole of it on screen where it fits. */
function toPanel() {
	const panel = panelBox()
	if (!panel) return
	const rect = panel.getBoundingClientRect()
	const room = window.innerHeight - HEAD - rect.height
	window.scrollBy({ top: rect.top - HEAD - Math.max(16, Math.min(96, room / 2)), behavior: reducedMotion() ? "auto" : "smooth" })
	document.getElementById("r5-panel")?.focus({ preventScroll: true })
}

const countLine = (count: number) =>
	`${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`

export function Dock({
	loved,
	taste,
	recs,
	onRemove,
	onState,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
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
			const panel = panelBox()?.getBoundingClientRect()
			if (!panel) return
			// The screen's own foot: a phone's dock stands 30 px under this one, a wide screen's edge 12 px.
			const floor = view - foot + (window.matchMedia("(min-width: 1024px)").matches ? 12 : 30)
			const shown = Math.max(0, Math.min(panel.bottom, floor) - Math.max(panel.top, HEAD)) / Math.max(1, panel.height)
			const rail = document.querySelector(".r5-rail-box")?.getBoundingClientRect()
			const card = firstCard()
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
		// A roll, a tray that grows: things move without a scroll.
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(ask)
		for (const part of [document.querySelector(".r5-stage"), panelBox(), trayBox.current, pillBox.current])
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
	/** Risen to stay (until folded, or the section takes over). */
	const [open, setOpen] = useState(false)
	/** Risen for a look: a phone's sheet, a tray where it can't stay, or one under a resting mouse. */
	const [peek, setPeek] = useState(false)

	/**
	 * Could the tray rise to stay, right now? The px the page has to move up for it to stand clear of the results'
	 * row (0: it stands clear as things are); null: it can't (a phone's sheet; the row would be covered by more than
	 * a nudge mends; or the section in the page is in sight or would be, or has scrolled away).
	 */
	const planRise = (): number | null => {
		const dock = box.current
		const card = firstCard()
		const panel = panelBox()?.getBoundingClientRect()
		if (!dock || !panel || panel.bottom < HEAD + 40 || shapeIs.current === "stack") return null
		const trayTop = window.innerHeight - footOf(dock) - sizes.current.tray
		const by = card && card.bottom > HEAD ? Math.max(0, Math.ceil(card.bottom + CLEAR - trayTop)) : 0
		if (by > NUDGE_MOST) return null
		// The roll's name stays in sight (its letters begin a few px under its box's top edge), and the section stays
		// under the tray's edge (else the section is what answers).
		const name = document.getElementById("r5-name")?.getBoundingClientRect()
		if (by > 0 && name && name.top - by < HEAD - 2) return null
		if (panel.top - by <= trayTop + 10) return null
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
		const dice = document.querySelector("[data-r5-dice]")?.getBoundingClientRect()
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
			? // The section's own empty state says where taps go: no pill over it.
				sight.rail && !sight.cover && !sight.above && !sight.whole && !sight.part
				? "empty"
				: "off"
			: peek
				? "tray"
				: sight.above
					? "pill"
					: open && !sheet
						? sight.clear
							? "tray"
							: "off"
						: sight.whole || sight.part
							? "off"
							: "pill"
	const on = mode !== "off"
	const risen = mode === "tray"
	// A loved poster flies to the dock while the dock is on show, else into the section's fan. Said while rendering,
	// so the poster that appears with this very render knows.
	if (typeof window !== "undefined") setFlightHome(on ? "dock" : "panel")
	// A look ends when the section takes over.
	const whole = !!sight?.whole
	useEffect(() => {
		if (peek && whole) setPeek(false)
	}, [peek, whole])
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
		if (open && !sheet) {
			setOpen(false)
			keepFold(true)
		}
	}
	/** "Full view": the tray steps back and the page goes to its own section. */
	const fullView = () => {
		calm()
		hover.current.by = false
		if (peek) setPeek(false)
		toPanel()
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
	// The prototype's switcher steps out of the dock's way (r5.css): it needs the dock's height.
	const height = risen ? heights.tray : heights.pill
	useEffect(() => {
		const root = document.documentElement
		root.style.setProperty("--r5-dock-h", `${height}px`)
		return () => {
			root.style.removeProperty("--r5-dock-h")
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
		const door = document.querySelector<HTMLElement>("[data-r5-dock-door]")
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
			const stage = door.closest(".r5-stage")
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
	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const picks = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	// Which traits each card has (two at most: the ones it stands out for).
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

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	let turn = 0
	const delays = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(risen ? order.split(",").filter(Boolean) : [])
	}, [order, risen])

	const saidShort = words.map((word) => word.words).join(", ")
	const keepLink = (className: string, label: string, short?: string) => (
		<Link
			to="/sign-up"
			discover="none"
			className={`r5-light ${className}`}
			aria-label="Keep this taste: create a free account"
			data-r5-cap-btn=""
		>
			{short ? (
				<>
					<span className="r5-cap-long">{label}</span>
					<span className="r5-cap-short">{short}</span>
				</>
			) : (
				label
			)}
			<span aria-hidden className="r5-cap-arrow">
				→
			</span>
		</Link>
	)

	return (
		<>
			{/* Without scripts nothing can be loved: no dock. */}
			<noscript>
				<style>{".r5-dock{display:none}"}</style>
			</noscript>
			<aside
				ref={box}
				className="r5-dock"
				aria-label="Your taste and your recommendations"
				data-r5-dock={mode}
				data-r5-shape={shape}
				data-r5-loved={loved.length}
				{...(on ? { "data-r5-on": "" } : away(true))}
				{...(risen ? { "data-r5-risen": "" } : {})}
				{...(seen ? { "data-r5-seen": "" } : {})}
				{...(said ? {} : { "data-r5-unread": "" })}
				{...(sight?.near && (mode === "pill" || mode === "empty") ? { "data-r5-near": "" } : {})}
				onPointerEnter={onDockEnter}
				onPointerLeave={onDockLeave}
			>
				{/* A phone's sheet: the page steps back behind it, and a tap there folds it. */}
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: the sheet's own button and Escape do the same */}
				<i aria-hidden className="r5-dock-scrim" data-r5-scrim="" onClick={fold} />

				{/* The pill. */}
				<div ref={pillBox} className="r5-pill-dock" data-r5-pill={some ? "loved" : "empty"} {...away(risen)}>
					<i ref={skin} aria-hidden className="r5-dock-skin" />
					{some ? (
						<>
							<button
								ref={openButton}
								type="button"
								className="r5-dock-main"
								aria-expanded={false}
								aria-controls="r5-tray"
								aria-label={`Your taste${saidShort ? `: ${saidShort}` : ""}. Show your recommendations`}
								data-r5-dock-open
								onClick={unfold}
								onPointerEnter={onPillEnter}
							>
								<MiniFan loved={loved} home={on && !risen} className="r5-dock-fan" />
								<span className="r5-dock-words" {...(taste.reading ? { "data-r5-reading": "" } : {})}>
									{words.length ? (
										words.map((word, i) => (
											<Fragment key={`${word.key}:${pulse}`}>
												{i ? <i aria-hidden>·</i> : null}
												<b style={{ color: word.ink, "--i": i } as CSSProperties} data-r5-dockword={word.key}>
													<span className="r5-dock-long">{word.words}</span>
													<span className="r5-dock-short">{word.label}</span>
												</b>
											</Fragment>
										))
									) : (
										<span className="r5-dock-wait">Reading your taste</span>
									)}
								</span>
								<span className="r5-dock-more" data-r5-more={seen ? "seen" : "new"}>
									<span className="r5-dock-more-new">See what fits</span>
									<span className="r5-dock-more-seen">Recommendations</span>
									<ChevronUpIcon aria-hidden />
								</span>
							</button>
							{cap && <span className="r5-cap-pill" data-r5-cap="pill">{keepLink("r5-cap-btn", "Keep this taste", "Keep it")}</span>}
						</>
					) : (
						<p className="r5-dock-empty">
							<span className="r5-dock-slots" aria-hidden>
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
					id="r5-tray"
					className="r5-tray"
					role="group"
					aria-label="What you loved, your taste, and your recommendations"
					data-r5-tray={risen ? "risen" : "folded"}
					{...(enough ? { "data-r5-enough": "" } : {})}
					{...away(!risen)}
					onClickCapture={onTrayClick}
					onPointerDown={onPullStart}
					onPointerMove={onPullMove}
					onPointerUp={onPullEnd}
					onPointerCancel={onPullEnd}
				>
					<i aria-hidden className="r5-tray-skin" />
					<i aria-hidden className="r5-tray-grip" />

					<div className="r5-tray-zone r5-tray-taste">
						<p className="r5-tray-title">
							<FingerPrintIcon aria-hidden />
							Your taste
						</p>
						<TrayTaste
							loved={loved}
							segments={segments}
							reading={taste.reading}
							flight={on && risen ? "dock" : null}
							onRemove={onRemove}
						/>
					</div>

					<div className="r5-tray-zone r5-tray-recs">
						<div className="r5-tray-head">
							<p className="r5-tray-title" id="r5-tray-recs">
								<SparklesIcon aria-hidden className="r5-tray-spark" />
								Recommended for you
							</p>
							{recs.failed ? (
								<button type="button" className="r5-tray-link" onClick={recs.retry}>
									Couldn’t read them. Try again
								</button>
							) : (
								<a
									href="#r5-panel"
									className="r5-tray-link"
									data-r5-dock-full
									onClick={(event) => {
										event.preventDefault()
										fullView()
									}}
								>
									Full view
									<ArrowDownIcon aria-hidden />
								</a>
							)}
						</div>
						<ul
							className="r5-tray-row"
							aria-labelledby="r5-tray-recs"
							aria-busy={recs.loading || undefined}
							data-r5-dock-recs={picks.length}
						>
							{Array.from({ length: places }, (_, i) => {
								const pick = picks[i]
								const tied = pick ? (ties.get(recKey(pick.title) as RecKey) ?? []) : []
								return (
									// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
									<li key={pick ? recKey(pick.title) : `place-${i}`} className="r5-tray-place" {...(pick ? { "data-on": "" } : {})}>
										<div className="r5-tray-card">
											<i aria-hidden className="r5-tray-ghost" />
											{/* The cards are drawn while the tray is risen only. */}
											{pick && risen && (
												<div
													key={recKey(pick.title)}
													className="r5-tray-pick"
													style={{ "--r5-wait": `${delays[i]}ms` } as CSSProperties}
													data-r5-dock-pick={recKey(pick.title)}
												>
													<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
												</div>
											)}
										</div>
										{/* What the card has of the taste: a thin bar in those traits' colors, in the section's order
										    (Panel.tsx: the later trait first); a pale one: it comes straight from a title you loved. */}
										<span className="r5-tray-bar" aria-hidden data-r5-bar={pick ? tied.length : "none"}>
											{pick ? (
												tied.length ? (
													[...tied].reverse().map((word) => <i key={word} style={{ background: inkBy.get(word) }} />)
												) : (
													<i className="r5-tray-bar-bare" />
												)
											) : null}
										</span>
									</li>
								)
							})}
						</ul>
					</div>

					{/* The right end (a phone: the foot): the count to three, then what keeps the taste. */}
					<div className="r5-tray-end" data-r5-cap={enough ? "tray" : "wait"}>
						{enough ? (
							<div className="r5-keep-say">
								<p className="r5-keep-title font-display">Keep this taste</p>
								<p className="r5-keep-line">A free account remembers what you love.</p>
							</div>
						) : (
							<div className="r5-keep-say r5-keep-wait">
								<span className="r5-keep-count" aria-hidden>
									{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: one place per loved title
										<i key={i} {...(i < loved.length ? { "data-on": "" } : {})} />
									))}
								</span>
								<p className="r5-keep-line">{countLine(loved.length)}</p>
							</div>
						)}
						{enough && keepLink("r5-keep-btn", "Create account")}
					</div>
					<button
						ref={foldButton}
						type="button"
						className="r5-tray-fold"
						aria-label="Fold your taste away"
						title="Fold away"
						aria-expanded
						aria-controls="r5-tray"
						data-r5-dock-fold
						onClick={fold}
					>
						<ChevronDownIcon aria-hidden />
					</button>
				</div>
			</aside>
		</>
	)
}

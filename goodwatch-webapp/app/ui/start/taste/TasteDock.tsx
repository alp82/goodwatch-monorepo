// The taste dock at the foot of a guest's start page: where loved posters go, what they say about the visitor, and
// what GoodWatch recommends for it. It overlays (position: fixed, taste.css): nothing in the page moves when it
// changes, and only transform and opacity animate. dock-sight.ts says when it shows and when the page's own taste
// section (TasteSection.tsx) has the word instead.
// - Nothing loved: a slim pill, centered. Three tiny dashed places and "Tap what you loved": where taps go.
// - A loved title: its poster flies down into the pill (TinyFan.tsx), the pill widens (its skin stretches, a
//   transform) and the taste stands in it as its two or three trait words in their colors. Until the tray has been
//   seen once, the pill's right end says "See what fits"; from three loved it carries the small button that saves the
//   taste.
// - The pill rises into a tray, on its own surface: the loved posters (a press takes one back), the taste as columns
//   (TrayTaste.tsx), the recommendations as plain poster cards with a thin bar under each in the colors of the traits
//   it has, and the end: the count to three, then what saves the taste.
//   On a wide screen it is one row, and it rises by itself with a loved title where it stands clear of the results'
//   row (if it would stand over the row's foot by a little, the page moves up by that much, as long as the roll's
//   tags stay in sight), on a click on the pill, and for a look while a mouse rests on the pill. Folding it is
//   remembered for the session.
//   On a phone it is a sheet over the page, on demand: it comes up on a tap on the pill, stands clear of the phone's
//   own dock, and goes with a swipe down, a tap outside, Escape, or its own button. Its recommendations are the small
//   grid of eight (SmallRecommendations.tsx).
// - Scrolling on: the tray belongs to the results' row. Once the row has gone up the screen the dock is the slim pill
//   again and stays that all the way down the page; a tap or a resting mouse shows the tray for a look.
// In the document it comes after the stage; in the Tab key's order right after the results (the door).
import {
	ChevronDownIcon,
	ChevronUpIcon,
	FingerPrintIcon,
	SparklesIcon,
} from "@heroicons/react/20/solid"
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
import { type RollTitle, titleRef } from "~/domain/start-roll/roll"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { PagePills } from "~/ui/start/roll/PagePills"
import { RollPoster } from "~/ui/start/roll/RollPoster"
import { reducedMotion } from "~/ui/start/roll/browser"
import type { SizeRule } from "~/utils/tmdb-image"
import {
	SAVE_LABEL,
	SAVE_LINE,
	SAVE_TITLE,
	SIGN_UP_PATH,
	SaveButton,
	SaveWords,
	waitLine,
} from "./SaveTaste"
import { SMALL_PAGE, SmallRecommendations } from "./SmallRecommendations"
import { TinyFan } from "./TinyFan"
import { TraitBar, useTraitsHad } from "./TraitBar"
import { SheetColumns, SheetHand, TrayRead } from "./TrayTaste"
import {
	type DockHeights,
	type DockShape,
	type Sight,
	dockMode,
	planPill,
	planRise,
	observeSight,
	sightAt,
	sameSight,
	shapeNow,
} from "./dock-sight"
import { setFlightHome, tappedJustNow } from "./flight"
import { LOVED_ENOUGH } from "./loved-titles"
import { segmentsOf, wordsOf } from "./segments"
import { usePages } from "./usePages"
import type { RankedRecommendations } from "./useRecommendations"
import type { Taste } from "./useTaste"
import { useTrait } from "./useTrait"

/** The fold, and whether the tray has been seen, are kept for the browser session. */
export const DOCK_FOLDED_KEY = "gw-start-dock-folded"
export const DOCK_SEEN_KEY = "gw-start-dock-seen"
/** ms a mouse rests on the pill before the tray rises for a look, and after it has left before it folds again. */
const DWELL_MS = 180
const LINGER_MS = 320
/** ms a tray that rose under a resting mouse ignores a press on its cards (the press was meant for the pill). */
const FRESH_MS = 450
/** ms after a pull on the sheet in which a click is the pull's end, not a press. */
const PULL_END_MS = 350
/** ms between two recommendations coming up, left to right. */
const STAGGER_MS = 60
/** px a finger pulls the sheet down before it lets go of it. */
const PULL = 64
/** The recommendations a wide screen's tray holds in its row: four, three from 1024 px. */
const TRAY_ROW = 4
/** A recommendation's card in the tray: the site's card size (taste.css `--roll-tray-card`). */
const SIZES: SizeRule[] = [[null, "120px"]]
/** The dock's heights before the browser has measured them (taste.css). */
const HEIGHTS: DockHeights = { pill: 46, tray: 225 }
const TRAY_ID = "taste-tray"
const TRAY_HEADING_ID = "taste-tray-recommended"

/** A layer (or the whole dock) that is not on show: out of the tab order and of a screen reader's way. */
const away = (off: boolean) => (off ? ({ inert: "", "aria-hidden": true } as object) : {})

const nudgeBy = (by: number) => {
	if (by > 2) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
}

const readSession = (key: string) => {
	try {
		return window.sessionStorage.getItem(key)
	} catch {
		return null
	}
}
const writeSession = (key: string, value: string | null) => {
	try {
		if (value === null) window.sessionStorage.removeItem(key)
		else window.sessionStorage.setItem(key, value)
	} catch {
		// A window without storage: remembered as long as the page.
	}
}

const tabbable = (root: Element) =>
	[...root.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")].filter(
		(stop) => stop.tabIndex >= 0 && !stop.closest("[inert]") && stop.getClientRects().length > 0,
	)

export function TasteDock({
	loved,
	taste,
	recs,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly RollTitle[]
	taste: Taste
	recs: RankedRecommendations
	onRemove: (title: RollTitle) => void
}) {
	const box = useRef<HTMLElement>(null)
	const baseline = useRef<HTMLSpanElement>(null)
	const pillBox = useRef<HTMLDivElement>(null)
	const skin = useRef<HTMLElement>(null)
	const trayBox = useRef<HTMLDivElement>(null)
	const openButton = useRef<HTMLButtonElement>(null)
	const foldButton = useRef<HTMLButtonElement>(null)

	const some = loved.length > 0
	const enough = loved.length >= LOVED_ENOUGH

	// --- The tray's shape, and both layers' heights.
	const [shape, setShape] = useState<DockShape>("row4")
	const shapeIs = useRef<DockShape>("row4")
	const [heights, setHeights] = useState(HEIGHTS)
	const sizes = useRef(HEIGHTS)
	sizes.current = heights
	useEffect(() => {
		const readShape = () => {
			shapeIs.current = shapeNow()
			setShape(shapeIs.current)
		}
		const saveHeights = (pill?: number, tray?: number) => {
			setHeights((was) => {
				const next = { pill: pill || was.pill, tray: tray || was.tray }
				return was.pill === next.pill && was.tray === next.tray ? was : next
			})
		}
		const pill = pillBox.current
		const tray = trayBox.current
		const watch =
			typeof ResizeObserver === "undefined"
				? null
				: new ResizeObserver((entries) => {
						const heightOf = (element: HTMLElement | null) => {
							const entry = entries.find(({ target }) => target === element)
							if (entry) return entry.borderBoxSize?.[0]?.blockSize ?? element?.offsetHeight
						}
						saveHeights(heightOf(pill), heightOf(tray))
					})
		const read = () => {
			readShape()
			if (!watch) saveHeights(pill?.offsetHeight, tray?.offsetHeight)
		}
		read()
		window.addEventListener("resize", read)
		for (const part of [pill, tray]) if (part) watch?.observe(part, { box: "border-box" })
		return () => {
			window.removeEventListener("resize", read)
			watch?.disconnect()
		}
	}, [])
	const sheet = shape === "stack"
	const places = shape === "row3" ? TRAY_ROW - 1 : TRAY_ROW

	// --- What the screen shows.
	const [sight, setSight] = useState<Sight | null>(null)
	useEffect(() => {
		const anchor = baseline.current
		if (!anchor) return
		let pending: IntersectionObserver | null = null
		let previous: Sight | null = null
		const ask = () => {
			if (pending) return
			pending = observeSight(anchor, (snapshot) => {
				pending = null
				const next = sightAt(snapshot, sizes.current, previous)
				if (previous && sameSight(previous, next)) return
				previous = next
				setSight(next)
			})
		}
		window.addEventListener("scroll", ask, { passive: true })
		window.addEventListener("resize", ask)
		// A roll, a tray that grows: things move without a scroll.
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(ask)
		for (const part of [
			document.querySelector(".roll-stage"),
			document.querySelector(".taste"),
			trayBox.current,
			pillBox.current,
		])
			if (part) watch?.observe(part)
		if (!watch) ask()
		return () => {
			pending?.disconnect()
			window.removeEventListener("scroll", ask)
			window.removeEventListener("resize", ask)
			watch?.disconnect()
		}
	}, [])

	// --- Risen or not.
	// Folded by the visitor: kept for the session, whatever they love next. Seen: the tray has been on show once.
	const [folded, setFolded] = useState(false)
	const [seen, setSeen] = useState(false)
	useEffect(() => {
		if (readSession(DOCK_FOLDED_KEY) === "1") setFolded(true)
		if (readSession(DOCK_SEEN_KEY) === "1") setSeen(true)
	}, [])
	const keepFold = (on: boolean) => {
		setFolded(on)
		writeSession(DOCK_FOLDED_KEY, on ? "1" : null)
	}
	/** Risen to stay (until folded, or the row has gone up the screen). */
	const [open, setOpen] = useState(false)
	/** Risen for a look: a phone's sheet, a tray over the rest of the page, or one under a resting mouse. */
	const [peek, setPeek] = useState(false)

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
			const plan = folded || peek ? null : planRise(box.current, sizes.current, shapeIs.current)
			if (plan !== null) {
				nudge.current = plan
				if (!open) setOpen(true)
			} else if (!peek && !open) nudge.current = planPill(box.current, sizes.current)
		}
	}
	// The words come in anew with what was loved.
	const [pulse, setPulse] = useState(0)
	useEffect(() => {
		if (!tapped.current) return
		tapped.current = false
		nudgeBy(nudge.current)
		nudge.current = 0
		setPulse((n) => n + 1)
	}, [count])
	// The session's loved titles are back after a reload: the tray is risen again where it stands clear as things are.
	const restored = useRef(false)
	useEffect(() => {
		if (restored.current || !sight || count === 0) return
		restored.current = true
		const plan =
			tapped.current || folded || open
				? null
				: planRise(box.current, sizes.current, shapeIs.current)
		if (plan !== null && plan <= 2) setOpen(true)
	}, [count, sight, folded, open])

	const mode = dockMode({ sight, some, peek, open, sheet })
	const on = mode !== "off"
	const risen = mode === "tray"
	// A loved poster flies to the dock while the dock is on show, else into the band's own row. Said while rendering,
	// so the poster that appears with this very render knows.
	if (typeof window !== "undefined") setFlightHome(on ? "dock" : "band")
	// A look (on a wide screen) ends when the band takes over.
	const handed = !!sight?.band && !sight.above && !sheet
	useEffect(() => {
		if (peek && handed) setPeek(false)
	}, [peek, handed])
	// The tray has been seen: the pill stops saying "See what fits".
	useEffect(() => {
		if (!risen || seen) return
		setSeen(true)
		writeSession(DOCK_SEEN_KEY, "1")
	}, [risen, seen])

	// --- Rising and folding by hand.
	const focusNext = useRef<"open" | "fold" | null>(null)
	const hover = useRef({ rise: 0, fall: 0, by: false, at: 0 })
	const calm = () => {
		window.clearTimeout(hover.current.rise)
		window.clearTimeout(hover.current.fall)
	}
	useEffect(() => {
		const timers = hover.current
		return () => {
			window.clearTimeout(timers.rise)
			window.clearTimeout(timers.fall)
		}
	}, [])
	const unfold = () => {
		calm()
		hover.current.by = false
		focusNext.current = "fold"
		if (folded) keepFold(false)
		const plan = planRise(box.current, sizes.current, shapeIs.current)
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
		}, DWELL_MS)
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
			}, LINGER_MS)
	}
	// A press right after the tray rose under the mouse was meant for the pill: it makes the tray stay.
	const pulled = useRef(0)
	const onTrayClick = (event: MouseEvent) => {
		// The end of a pull on the sheet is not a press on what was under the finger.
		if (performance.now() - pulled.current < PULL_END_MS) {
			event.preventDefault()
			event.stopPropagation()
			return
		}
		if (!hover.current.by || performance.now() - hover.current.at > FRESH_MS) return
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

	// --- The dock's height as it shows, for the page: what takes the keyboard's focus in the results scrolls clear of
	// it (roll.css), and the night under the risen tray is as tall as the tray (taste.css).
	useEffect(() => {
		if (!risen) return
		const page = box.current?.closest<HTMLElement>(".roll-page")
		page?.style.setProperty("--roll-dock-h", `${heights.tray}px`)
		return () => {
			page?.style.removeProperty("--roll-dock-h")
		}
	}, [risen, heights.tray])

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
			if (
				!el ||
				!was ||
				!width ||
				Math.abs(was - width) < 2 ||
				reducedMotion() ||
				typeof el.animate !== "function"
			)
				return
			el.animate([{ transform: `scaleX(${was / width})` }, { transform: "none" }], {
				duration: 480,
				easing: "cubic-bezier(0.2, 0.9, 0.25, 1.12)",
			})
		})
		watch.observe(pill)
		return () => watch.disconnect()
	}, [])

	// --- The keyboard's order. In the document the dock comes after the stage (it can't stand fixed inside it), but
	// in the order of the Tab key it comes right after the results: a door (an empty stop after them, the page's)
	// hands the focus to the dock while the dock has something to press, and the dock's own ends lead on and back.
	const reach = on && some
	useEffect(() => {
		const dock = box.current
		const door = document.querySelector<HTMLElement>("[data-start-dock-door]")
		if (!dock || !door) return
		door.tabIndex = reach ? 0 : -1
		if (!reach) return
		const onDoor = (event: FocusEvent) => {
			const from = event.relatedTarget instanceof Node ? event.relatedTarget : null
			// Reached backwards (from what follows the results): the dock's last stop.
			const back =
				!!from && (door.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
			const stops = tabbable(dock)
			stops[back ? stops.length - 1 : 0]?.focus({ preventScroll: true })
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return
			const stops = tabbable(dock)
			const at = stops.indexOf(document.activeElement as HTMLElement)
			const edge = event.shiftKey ? at === 0 : at === stops.length - 1
			const stage = door.closest(".roll-stage")
			if (!edge || !stage) return
			const side = event.shiftKey
				? Node.DOCUMENT_POSITION_PRECEDING
				: Node.DOCUMENT_POSITION_FOLLOWING
			const around = tabbable(stage).filter(
				(stop) => stop !== door && (door.compareDocumentPosition(stop) & side) !== 0,
			)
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
	const row = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	// Which of the taste's traits each card has itself: a card's bar has one place per trait, as in the page's own
	// section.
	const had = useTraitsHad(recs.ranked, taste.read)

	// --- The one trait that is pointed at: a tap on its words in a phone's sheet, a mouse over them in a wide
	// screen's tray. Its cards rise; in the sheet its line runs to them.
	const traitKeys = useMemo(() => segments.map((segment) => segment.key), [segments])
	const sayBox = useRef<HTMLDivElement>(null)
	const trait = useTrait(traitKeys, sayBox)
	const active = risen ? trait.active : null
	const release = trait.release
	useEffect(() => {
		if (!risen) release()
	}, [risen, release])
	const order = row.map((rec) => titleRef(rec.title)).join(",")
	// A phone's sheet: every recommendation that was read, as a grid of eight that pages.
	const all = recs.ranked.map((rec) => titleRef(rec.title)).join(",")
	const pages = usePages(all, recs.ranked.length, SMALL_PAGE)

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const delays = row.map((rec) =>
		before.current.has(titleRef(rec.title)) ? 0 : turn++ * STAGGER_MS,
	)
	useEffect(() => {
		before.current = new Set(risen ? order.split(",").filter(Boolean) : [])
	}, [order, risen])

	const saidShort = words.map((word) => word.words).join(", ")
	const savesOnPill = enough && on
	const activeInk = active ? segments.find((segment) => segment.key === active)?.ink : undefined
	const flight = on && risen ? "dock" : null
	const pointing = { active, bind: trait.bind, onLeave: trait.leave }

	return (
		<>
			{/* Without scripts nothing can be loved: no dock. */}
			<noscript>
				<style>{".taste-dock{display:none}"}</style>
			</noscript>
			<span
				ref={baseline}
				aria-hidden
				className="pointer-events-none fixed bottom-[var(--roll-foot)]"
			/>
			<aside
				ref={box}
				className="taste-dock"
				aria-label="Your taste and your recommendations"
				data-start-dock={mode}
				data-start-shape={shape}
				{...(on ? { "data-start-on": "" } : away(true))}
				{...(risen ? { "data-start-risen": "" } : {})}
				{...(seen ? { "data-start-seen": "" } : {})}
				{...(sight?.under && !sight.band ? { "data-start-under": "" } : {})}
				onPointerEnter={onDockEnter}
				onPointerLeave={onDockLeave}
			>
				{/* A phone's sheet: the page steps back behind it, and a tap there folds it. */}
				{/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the sheet's own button and Escape do the same for the keyboard */}
				<i aria-hidden className="taste-dock-scrim" onClick={fold} />

				{/* The pill. */}
				<div ref={pillBox} className="taste-dock-pill" {...away(risen)}>
					<i ref={skin} aria-hidden className="taste-dock-skin" />
					{some ? (
						<>
							<button
								ref={openButton}
								type="button"
								className="taste-dock-main"
								aria-expanded={false}
								aria-controls={TRAY_ID}
								aria-label={`Your taste${saidShort ? `: ${saidShort}` : ""}. Show your recommendations`}
								data-start-dock-open=""
								onClick={unfold}
								onPointerEnter={onPillEnter}
							>
								<TinyFan loved={loved} home={on && !risen} className="taste-dock-fan" />
								<span
									className="taste-dock-words"
									{...(taste.reading ? { "data-start-reading": "" } : {})}
								>
									{words.length ? (
										words.map((word, i) => (
											<Fragment key={`${word.key}:${pulse}`}>
												{i ? <i aria-hidden>·</i> : null}
												<b style={{ color: word.ink, "--i": i } as CSSProperties}>
													<span className="taste-dock-long">{word.words}</span>
													<span className="taste-dock-short">{word.label}</span>
												</b>
											</Fragment>
										))
									) : (
										<span className="taste-dock-wait">Reading your taste</span>
									)}
								</span>
								<span className="taste-dock-more" data-start-more={seen ? "seen" : "new"}>
									<span className="taste-dock-more-new">See what fits</span>
									<span className="taste-dock-more-seen">Recommendations</span>
									<ChevronUpIcon aria-hidden />
								</span>
							</button>
							{savesOnPill && (
								<span className="taste-cap-pill">
									{/* On the pill: the site's primary amber pill, small (the tray and the band have the showy one). */}
									<Link
										to={SIGN_UP_PATH}
										discover="none"
										className={primaryButtonClass("pill", "taste-cap-btn")}
										aria-label={SAVE_LABEL}
										data-start-save="pill"
									>
										<span className="taste-cap-long">{SAVE_TITLE}</span>
										<span className="taste-cap-short">Save it</span>
									</Link>
								</span>
							)}
						</>
					) : (
						<p className="taste-dock-empty">
							<span className="taste-dock-slots" aria-hidden>
								<i />
								<i />
								<i />
							</span>
							Tap what you loved
						</p>
					)}
				</div>

				{/* Risen: the taste, and the recommendations on their own surface. */}
				<div
					ref={trayBox}
					id={TRAY_ID}
					className="taste-tray"
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a labelled group of the tray's parts, not a form's fieldset
					role="group"
					aria-label="What you loved, your taste, and your recommendations"
					{...(active ? { "data-start-active": active } : {})}
					style={activeInk ? ({ "--roll-act": activeInk } as CSSProperties) : undefined}
					{...away(!risen)}
					onClickCapture={onTrayClick}
					onPointerDown={onPullStart}
					onPointerMove={onPullMove}
					onPointerUp={onPullEnd}
					onPointerCancel={onPullEnd}
				>
					<i aria-hidden className="taste-tray-skin" />
					<i aria-hidden className="taste-tray-grip" />

					<div ref={sayBox} className="taste-tray-zone taste-tray-taste">
						{sheet ? (
							<>
								{/* The sheet's head: the loved posters stand small in the heading's own line. */}
								<div className="taste-tray-line">
									<p className="taste-tray-title">
										<FingerPrintIcon aria-hidden />
										Your taste
									</p>
									<SheetHand loved={loved} flight={flight} onRemove={onRemove} />
								</div>
								<SheetColumns segments={segments} reading={taste.reading} {...pointing} />
							</>
						) : (
							<>
								<p className="taste-tray-title">
									<FingerPrintIcon aria-hidden />
									Your taste
								</p>
								<TrayRead
									loved={loved}
									segments={segments}
									reading={taste.reading}
									flight={flight}
									onRemove={onRemove}
									{...pointing}
								/>
							</>
						)}
					</div>

					<div className="taste-tray-zone taste-tray-recs">
						<div className="taste-tray-head">
							<p className="taste-tray-title" id={TRAY_HEADING_ID}>
								<SparklesIcon aria-hidden className="taste-tray-recs-icon" />
								Recommended for you
							</p>
							{recs.failed ? (
								<button type="button" className="taste-tray-link" onClick={recs.retry}>
									Couldn’t read them. Try again
								</button>
							) : sheet && pages.pages > 1 ? (
								<PagePills
									name="your recommendations"
									atStart={pages.atStart}
									atEnd={pages.atEnd}
									onStep={pages.step}
									className="taste-tray-pager"
								/>
							) : null}
						</div>
						{sheet ? (
							<SmallRecommendations
								recommendations={recs.ranked}
								page={pages.page}
								traits={words}
								had={had}
								active={active}
								busy={recs.loading}
								drawn={risen}
								base={trayBox}
								labelledBy={TRAY_HEADING_ID}
							/>
						) : (
							<ul
								className="taste-tray-row"
								aria-labelledby={TRAY_HEADING_ID}
								aria-busy={recs.loading || undefined}
							>
								{Array.from({ length: places }, (_, i) => {
									const rec = row[i]
									const ref = rec ? titleRef(rec.title) : null
									const own = ref ? had.get(ref) : undefined
									return (
										// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
										<li
											key={ref ?? `place-${i}`}
											className="taste-tray-place"
											{...(rec ? { "data-on": "" } : {})}
											{...(active && own?.has(active) ? { "data-start-hit": "" } : {})}
										>
											<div className="taste-tray-card">
												<i aria-hidden className="taste-tray-ghost" />
												{/* The cards are drawn while the tray is risen only. */}
												{rec && ref && risen ? (
													<div
														key={ref}
														className="taste-tray-pick"
														style={{ "--roll-wait": `${delays[i]}ms` } as CSSProperties}
														data-start-recommended={ref}
													>
														<RollPoster title={rec.title} sizes={SIZES} actions={false} />
													</div>
												) : null}
											</div>
											<TraitBar
												className="taste-tray-bar"
												traits={words}
												own={own}
												active={active}
												empty={!rec}
											/>
										</li>
									)
								})}
							</ul>
						)}
					</div>

					{/* The right end (a phone: the foot): the count to three, then what saves the taste. */}
					<div
						className="taste-tray-end"
						data-start-cap={enough ? "save" : "wait"}
						{...(sheet ? { "data-start-strip": "" } : {})}
					>
						{enough ? (
							sheet ? (
								// The sheet's foot: one slim line.
								<p className="taste-strip-say">
									<b className="font-display">{SAVE_TITLE}</b>
									<i aria-hidden>·</i>
									<span>{SAVE_LINE}</span>
								</p>
							) : (
								<SaveWords className="taste-save-say" />
							)
						) : (
							<div className="taste-save-say taste-save-wait">
								<span className="taste-save-count" aria-hidden>
									{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
										// oxlint-disable-next-line react/no-array-index-key -- one place per loved title, in order
										<i key={i} {...(i < loved.length ? { "data-on": "" } : {})} />
									))}
								</span>
								<p className="taste-save-line">{waitLine(loved.length, LOVED_ENOUGH)}</p>
							</div>
						)}
						{enough && <SaveButton />}
					</div>
					<button
						ref={foldButton}
						type="button"
						className="taste-tray-fold"
						aria-label="Fold your taste away"
						title="Fold away"
						aria-expanded
						aria-controls={TRAY_ID}
						data-start-dock-fold=""
						onClick={fold}
					>
						<ChevronDownIcon aria-hidden />
					</button>
				</div>
			</aside>
		</>
	)
}

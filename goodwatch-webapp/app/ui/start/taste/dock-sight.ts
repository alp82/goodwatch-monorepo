// What the screen shows, as far as the taste dock cares (TasteDock.tsx), and what the dock is for it.
//
// The dock and the page's own taste section (TasteSection.tsx) never say the same thing at once:
// - while the section's band is out of sight (a phone's first screen, a low window) the dock is the pill, or its tray;
// - the risen tray stays while it covers all the screen shows of the band; the moment the band's top edge reaches
//   the tray's, the tray goes and the band stands there. With the band on screen the dock is away;
// - below the section (How it works, Where to start, the footer) the pill is back, with the tray for a look.
// `dockMode` is that rule, pure; the rest reads the page.

/** The tray's shape: one row with four cards, with three, or a phone's sheet (stacked). */
export type DockShape = "row4" | "row3" | "stack"
export const shapeNow = (): DockShape =>
	window.matchMedia("(min-width: 1280px)").matches
		? "row4"
		: window.matchMedia("(min-width: 1024px)").matches
			? "row3"
			: "stack"

export type Sight = {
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

/** What the dock is just now: away, the empty pill, the pill with the taste, or the risen tray. */
export type DockMode = "off" | "empty" | "pill" | "tray"

export function dockMode({
	sight,
	some,
	peek,
	open,
	sheet,
}: {
	/** Null until the page has been read. */
	sight: Sight | null
	/** A title is loved. */
	some: boolean
	/** Risen for a look: a phone's sheet, a tray over the rest of the page, or one under a resting mouse. */
	peek: boolean
	/** Risen to stay (until folded, or the row has gone up the screen). */
	open: boolean
	/** A phone: the tray is a sheet, on demand only. */
	sheet: boolean
}): DockMode {
	if (!sight) return "off"
	if (!some) return sight.rail && !sight.cover && !sight.band && !sight.above ? "empty" : "off"
	if (peek) return "tray"
	if (sight.above) return "pill"
	if (open && !sight.past && !sheet) return sight.clear ? "tray" : "off"
	return sight.band ? "off" : "pill"
}

export const sameSight = (a: Sight, b: Sight) =>
	a.rail === b.rail &&
	a.cover === b.cover &&
	a.past === b.past &&
	a.band === b.band &&
	a.above === b.above &&
	a.clear === b.clear &&
	a.under === b.under

/** The dock's two layers' heights. */
export type DockHeights = { pill: number; tray: number }

/** The site's header. */
const HEADER = 64
/** The most the page moves up so that the risen tray stands clear of the row that was tapped. */
const NUDGE_MOST = 96
/** The air kept between the row's foot and the risen tray. */
const CLEAR = 6
/** The row has gone this far up from the tray's top edge: the tray folds (and comes back a little sooner). */
const PAST = 150
const PAST_BACK = 104
/**
 * px of the band that show over the screen's foot before it takes over (and a little less before it lets go): enough
 * for its words to be read. A wide screen's band is one row; stacked, the words stand under the loved posters.
 */
const bandOn = () => (window.matchMedia("(min-width: 1024px)").matches ? 76 : 150)
const BAND_SLACK = 20

/** How far above the screen's foot the dock stands (a phone: over the phone's own dock). */
const footOf = (dock: Element) => Number.parseFloat(getComputedStyle(dock).bottom) || 0
/** The screen's own foot: a phone's dock stands 30 px under this one, a wide screen's edge 12 px. */
const floorOf = (dock: Element) =>
	window.innerHeight - footOf(dock) + (window.matchMedia("(min-width: 1024px)").matches ? 12 : 30)

const boxOf = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
const firstCard = () => boxOf(".roll-rail-card")
const bandBox = () => boxOf(".taste-band")

/** Sample all four landmarks and the dock's fixed baseline from the same browser layout. */
export function observeSight(baseline: HTMLElement, receive: (snapshot: SightSnapshot) => void) {
	const targets = [".roll-rail-box", ".roll-rail-card", ".taste-band", ".taste"].map((selector) =>
		document.querySelector(selector),
	)
	const observer = new IntersectionObserver((entries) => {
		observer.disconnect()
		const rect = (el: Element | null) =>
			entries.find((entry) => entry.target === el)?.boundingClientRect
		const base = rect(baseline)
		if (!base) return
		receive({
			baseline: base.top,
			wide: window.matchMedia("(min-width: 1024px)").matches,
			rail: rect(targets[0]),
			card: rect(targets[1]),
			band: rect(targets[2]),
			section: rect(targets[3]),
		})
	})
	for (const el of [baseline, ...targets]) if (el) observer.observe(el)
	return observer
}

interface SightSnapshot {
	baseline: number
	wide: boolean
	rail?: Pick<DOMRectReadOnly, "top" | "bottom">
	card?: Pick<DOMRectReadOnly, "top" | "bottom">
	band?: Pick<DOMRectReadOnly, "top" | "bottom">
	section?: Pick<DOMRectReadOnly, "top" | "bottom">
}

/** The state at these positions, with hysteresis at edges that the last measurement reached. */
export function sightAt(
	{ baseline, wide, rail, card, band, section }: SightSnapshot,
	heights: DockHeights,
	was: Sight | null,
): Sight {
	const pillTop = baseline - heights.pill
	const trayTop = baseline - heights.tray
	const floor = baseline + (wide ? 12 : 30)
	const above = !!section && section.bottom < HEADER + (was?.above ? 68 : 52)
	return {
		rail: !!rail && rail.bottom > HEADER + 60 && rail.top < baseline - 40,
		cover: !!card && card.top < pillTop && card.bottom > pillTop + (was?.cover ? 0 : 4),
		past: !card || card.bottom < trayTop - (was?.past ? PAST_BACK : PAST),
		band: !above && !!band && band.top < floor - (wide ? 76 : 150) + (was?.band ? BAND_SLACK : 0),
		above,
		clear: !band || band.top > trayTop + (was?.clear ? 0 : 8),
		under: !above && !!band && band.top < floor - 2 && band.bottom > pillTop,
	}
}

/**
 * Could the tray rise to stay, right now? The px the page has to move up for it to stand clear of the results' row
 * (0: it stands clear as things are); null: it can't (a phone's sheet; the row would be covered by more than a nudge
 * mends; or the row has gone up the screen).
 */
export function planRise(
	dock: Element | null,
	heights: DockHeights,
	shape: DockShape,
): number | null {
	const card = firstCard()
	if (!dock || !card || shape === "stack") return null
	const trayTop = window.innerHeight - footOf(dock) - heights.tray
	if (card.bottom < trayTop - PAST) return null
	// The page's own band is in sight: it answers, and nothing rises over it.
	const band = bandBox()
	if (band && band.top < floorOf(dock) - bandOn() + BAND_SLACK) return null
	const by = Math.max(0, Math.ceil(card.bottom + CLEAR - trayTop))
	if (by > NUDGE_MOST) return null
	// The band stays under the tray's edge (else the band is what answers).
	if (band && band.top - by <= trayTop + 10) return null
	// The roll's tags stay in sight.
	const tags = boxOf("[data-start-tags]")
	if (by > 0 && tags && tags.top - by < HEADER - 2) return null
	// At the page's end there is nothing left to move.
	if (by > 0 && window.scrollY + window.innerHeight + by > document.documentElement.scrollHeight)
		return null
	return by
}

/** The px the page has to move up for the pill to stand clear of the row that was tapped (0: it does). */
export function planPill(dock: Element | null, heights: DockHeights): number {
	const card = firstCard()
	if (!dock || !card) return 0
	const pillTop = window.innerHeight - footOf(dock) - heights.pill
	if (card.top >= pillTop || card.bottom <= pillTop) return 0
	const by = Math.ceil(card.bottom + 6 - pillTop)
	const dice = boxOf("[data-start-dice]")
	if (by > NUDGE_MOST || (dice && dice.top - by < HEADER + 8)) return 0
	return window.scrollY + window.innerHeight + by > document.documentElement.scrollHeight ? 0 : by
}

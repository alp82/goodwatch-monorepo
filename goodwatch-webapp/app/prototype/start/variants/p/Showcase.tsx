// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p, "One tap": the recommendations showcase.
// One panel under the spark's short list, for guests:
// - "Loved one of these?": one row of famous, varied titles (taste.ts `dealRow`), each a whole-poster love toggle
//   (the kit's LovePoster). "Others" deals the next row.
// - One tap is enough: the answer slides out from under the row, "Because you loved <title>", with real picks (one
//   read per loved title, usePicks.ts), each with the site's match pill. Another tap refines it in place: the new
//   title's picks take every other place from the first, the rest stay where they are. The loved titles stand in the
//   heading as small posters; a press on one takes it back.
// - Under the picks, today's sign-up nudge (ui/start/spotlight/ForYouPanel's `.fy-save`), as an outline: the dice
//   is the page's one amber button.
// Nothing here animates a height. The answer's box takes its room at once; the box and everything under the panel
// then move by transform, as one sheet, from where they were to where they are (FLIP): the answer slides out from
// under the row and the page slides down with it, instead of jumping.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { ChevronLeftIcon } from "@heroicons/react/24/outline"
import { ChevronRightIcon } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import {
	LovePoster,
	type RecKey,
	SparkPoster,
	type SparkTitle,
	type StartVariantProps,
	recKey,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { useRailNav } from "~/ui/start/browse/Rail"
import { DieIcon } from "~/ui/start/spotlight/card-parts"
import { reasonLabel } from "~/ui/title-card/ReasonChips"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { PICK_SIZES, reducedMotion } from "./model"
import { MAX_LOVED, type Pick, type Slots, dealRow, headingOf, pageRows, shortTitle } from "./taste"
import { type Picks, warmPicks } from "./usePicks"

/** The layout effect, where there is a layout (the server has none and says so). */
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)"
const OPEN_MS = 460
const CLOSE_MS = 380

type Phase = "closed" | "open" | "closing"

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"]

// ---------------------------------------------------------------------------------------------------------
// One place of the answer

/** What stands under a pick: the loved title that brought it (several are loved), or what it has in common. */
function whyOf(slot: Pick, named: boolean, nameOf: (key: RecKey) => string | null): string {
	const from = named ? nameOf(slot.from) : null
	if (from) return `Like ${shortTitle(from)}`
	const [first, second] = slot.title.reasons.map(reasonLabel)
	if (!first) return ""
	return second && first.length + second.length <= 19 ? `${first} · ${second}` : first
}

function Card({
	slot,
	why,
	old,
	onGone,
}: {
	slot: Pick
	why: string
	/** The pick this place showed before: it stays under the new one until that has come in, then goes. */
	old?: boolean
	onGone?: () => void
}) {
	return (
		<div
			className={old ? "p-pick-card p-pick-old" : "p-pick-card p-pick-in"}
			{...(old ? { inert: "", "aria-hidden": true } : {})}
			onAnimationEnd={old ? (event) => event.target === event.currentTarget && onGone?.() : undefined}
		>
			<SparkPoster
				title={slot.title}
				sizes={PICK_SIZES}
				maxWidth={200}
				match={slot.title.match}
				matchReasons={slot.title.reasons}
			/>
			<p className="p-pick-why" title={why}>
				{why}
			</p>
		</div>
	)
}

/**
 * A place shows one pick. When its pick changes, the new card comes up over the old one, which stays whole under it
 * until the new one is in (p.css `p-pick-in`, `p-pick-old`: transform and opacity), so the place is never empty. The
 * old card keeps its element (the same key), so nothing is drawn twice. A pick that stays is never drawn again.
 */
function Place({
	slot,
	index,
	named,
	nameOf,
}: {
	slot: Pick | null
	index: number
	/** Several titles are loved: the line under a pick names the one that brought it. */
	named: boolean
	nameOf: (key: RecKey) => string | null
}) {
	const [shown, setShown] = useState<{ slot: Pick | null; old: Pick | null }>({ slot, old: null })
	// A new pick for this place (set while rendering, so no frame shows it at rest before it comes in).
	if (shown.slot?.title !== slot?.title) setShown({ slot, old: shown.slot })
	const old = shown.slot?.title === slot?.title ? shown.old : shown.slot
	const gone = useCallback(() => setShown((was) => (was.old ? { ...was, old: null } : was)), [])
	// Should the animation's end never come (a tab in the background), the old card still goes.
	useEffect(() => {
		if (!shown.old) return
		const timer = window.setTimeout(gone, 1200)
		return () => window.clearTimeout(timer)
	}, [shown.old, gone])
	return (
		<li className="p-pick" style={{ "--i": index } as CSSProperties} data-p-pick={slot ? recKey(slot.title) : ""}>
			{old ? <Card key={recKey(old.title)} slot={old} why="" old onGone={gone} /> : null}
			{slot ? (
				<Card key={recKey(slot.title)} slot={slot} why={whyOf(slot, named, nameOf)} />
			) : old ? null : (
				<div className="p-pick-wait" aria-hidden>
					<div className="p-blank" />
					<p className="p-pick-why">&nbsp;</p>
				</div>
			)}
		</li>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The panel

export function Showcase({
	titles,
	browse,
	above,
	loved,
	onLoved,
	picks,
	below,
}: {
	titles: StartVariantProps["titles"]
	browse: StartVariantProps["browse"]
	/** The titles of the short list above: never dealt here, never picked. */
	above: ReadonlySet<RecKey>
	/** The loved titles, oldest first (the page holds them: the list above shows their match too). */
	loved: readonly SparkTitle[]
	onLoved: (next: SparkTitle[]) => void
	picks: Picks
	/** What follows the panel in the page: it slides with the answer's box. */
	below: RefObject<HTMLElement | null>
}) {
	// The row to tap. A new deal also leaves out what the answer shows at that moment.
	const own = useMemo(() => pageRows(titles, browse), [titles, browse])
	const [deal, setDeal] = useState<{ turn: number; avoid: readonly RecKey[] }>({ turn: 0, avoid: [] })
	const row = useMemo(
		() => dealRow(deal.turn, own, new Set([...above, ...deal.avoid])),
		[deal, own, above],
	)
	const nav = useRailNav()
	const lovedKeys = useMemo(() => new Set(loved.map(recKey)), [loved])

	const toggle = (title: SparkTitle) => {
		const key = recKey(title)
		onLoved(lovedKeys.has(key) ? loved.filter((t) => recKey(t) !== key) : [...loved, title].slice(-MAX_LOVED))
	}
	const others = () => {
		setDeal((was) => ({
			turn: was.turn + 1,
			avoid: picks.slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])),
		}))
	}
	// A title's picks are read while the pointer rests on it, so the tap that follows is answered at once.
	const warm = useRef(0)
	const rest = (title: SparkTitle) => {
		window.clearTimeout(warm.current)
		warm.current = window.setTimeout(() => warmPicks(title), 140)
	}

	// The answer's box: there while anything is loved, and for a moment after the last one was taken back.
	const open = loved.length > 0
	const [phase, setPhase] = useState<Phase>("closed")
	if (open && phase !== "open") setPhase("open")
	if (!open && phase === "open") setPhase("closing")
	useEffect(() => {
		if (phase !== "closing") return
		const timer = window.setTimeout(() => setPhase("closed"), reducedMotion() ? 0 : CLOSE_MS)
		return () => window.clearTimeout(timer)
	}, [phase])

	// While it closes, it shows what it showed.
	const last = useRef<{ loved: readonly SparkTitle[]; slots: Slots }>({ loved, slots: picks.slots })
	if (open) last.current = { loved, slots: picks.slots }
	const shown = open ? { loved, slots: picks.slots } : last.current

	// The slide: the panel's height changes at once, and the answer's box and the page under the panel move by
	// transform from where they were to where they are.
	const panel = useRef<HTMLDivElement>(null)
	const tray = useRef<HTMLDivElement>(null)
	const rail = useRef<HTMLUListElement | null>(null)
	const height = useRef(0)
	const was = useRef<Phase>(phase)
	// After every render: the panel's height now, and what a change of phase did to it.
	useLayout(() => {
		const box = panel.current
		if (!box) return
		const moved = box.offsetHeight - height.current
		height.current = box.offsetHeight
		if (was.current === phase) return
		was.current = phase
		if (!moved || reducedMotion() || phase === "closed") return
		// The box and the page under it travel together, as one sheet: out from under the row, or back under it. What
		// of the box is above the row's foot is cut off (p.css `.p-tray-clip`).
		const from = `translateY(${-moved}px)`
		const options = { duration: phase === "open" ? OPEN_MS : CLOSE_MS, easing: EASE }
		// A slide that was still running (opened again while closing) gives way.
		for (const el of [below.current, tray.current]) for (const running of el?.getAnimations() ?? []) running.cancel()
		below.current?.animate([{ transform: from }, { transform: "translateY(0)" }], options)
		if (phase === "open") tray.current?.animate([{ transform: from }, { transform: "translateY(0)" }], options)
		else
			tray.current?.animate([{ transform: "translateY(0)" }, { transform: `translateY(${moved}px)` }], {
				...options,
				fill: "forwards",
			})
	})

	// The answer comes into view when it opens under the fold: the whole panel where the screen holds it, else as much
	// as fits under the site's header (the row stays in sight: it is what the visitor taps next).
	useEffect(() => {
		if (phase !== "open") return
		const box = panel.current
		if (!box) return
		// The panel stands still while its box slides, so it is read as it will be.
		const { top, bottom } = box.getBoundingClientRect()
		const by = Math.min(bottom + 16 - window.innerHeight, top - 76)
		if (by > 8) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [phase])

	// A new loved title leads the row: a phone's rail goes back to its start to show it.
	const count = loved.length
	useEffect(() => {
		if (count > 1 && rail.current && rail.current.scrollLeft > 0)
			rail.current.scrollTo({ left: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [count])

	const nameOf = useCallback(
		(key: RecKey) => shown.loved.find((title) => recKey(title) === key)?.title ?? null,
		[shown.loved],
	)
	const heading = headingOf(shown.loved)
	const empty = open && !picks.loading && !picks.failed && shown.slots.every((slot) => !slot)

	return (
		<section className="p-wrap p-case" aria-labelledby="p-ask-title" data-p-case="">
			<div ref={panel} className="p-panel" data-phase={phase}>
				<div className="p-ask">
					<div className="p-ask-head">
						<div className="p-ask-row">
							<h2 id="p-ask-title" className="p-ask-title">
								Loved one of these?
							</h2>
							<button type="button" className="p-others" data-p-others="" onClick={others}>
								<DieIcon className="h-[18px] w-[18px]" />
								Others
							</button>
						</div>
						<p className="p-ask-line">Tap it. Picks made from it show up right here.</p>
					</div>
					<div className="p-rail">
						<ul
							ref={nav.ref}
							key={deal.turn}
							className="p-row"
							aria-label="Titles you may have loved"
							{...(deal.turn > 0 ? { "data-deal": deal.turn } : {})}
						>
							{row.map((title, i) => (
								<li
									key={recKey(title)}
									style={{ "--i": i } as CSSProperties}
									onPointerEnter={(event) => event.pointerType === "mouse" && rest(title)}
									onPointerLeave={() => window.clearTimeout(warm.current)}
									onPointerDown={() => warmPicks(title)}
								>
									<LovePoster title={title} loved={lovedKeys.has(recKey(title))} onToggle={() => toggle(title)} />
								</li>
							))}
						</ul>
						<button
							type="button"
							aria-label="Previous titles"
							disabled={nav.atStart}
							onClick={() => nav.step(-1)}
							className="sb-arrow sb-edge sb-prev"
						>
							<ChevronLeftIcon aria-hidden />
						</button>
						<button
							type="button"
							aria-label="Next titles"
							disabled={nav.atEnd}
							onClick={() => nav.step(1)}
							className="sb-arrow sb-edge sb-next"
						>
							<ChevronRightIcon aria-hidden />
						</button>
					</div>
				</div>

				{phase !== "closed" && (
					<div className="p-tray-clip">
					<div ref={tray} className="p-tray" data-p-tray="" {...(phase === "closing" ? { inert: "" } : {})}>
						<div className="p-tray-head">
							<ul className="p-chips" aria-label="Titles you loved">
								{shown.loved.map((title) => (
									<li key={recKey(title)}>
										<button
											type="button"
											className="p-chip"
											aria-label={`Remove ${title.title}`}
											title={`Remove ${title.title}`}
											data-p-chip={recKey(title)}
											onClick={() => toggle(title)}
										>
											{title.poster_path ? (
												<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
											) : null}
											<span className="p-chip-x">
												<XMarkIcon aria-hidden />
											</span>
										</button>
									</li>
								))}
							</ul>
							<h3 className="p-tray-title" aria-live="polite" data-p-heading="">
								{heading.wide === heading.narrow ? (
									heading.wide
								) : (
									<>
										<span className="p-wide">{heading.wide}</span>
										<span className="p-narrow">{heading.narrow}</span>
									</>
								)}
							</h3>
							<p className="p-tray-note">The amber number says how well each one fits.</p>
						</div>

						{picks.failed ? (
							<div className="p-tray-say">
								<p>Couldn't load your picks.</p>
								<button type="button" className={primaryButtonClass("outline", "p-tray-again")} onClick={picks.retry}>
									Try again
								</button>
							</div>
						) : empty ? (
							<div className="p-tray-say">
								<p>Nothing close enough to that one yet. Try another title.</p>
							</div>
						) : (
							<ul
								ref={rail}
								className="p-picks"
								aria-label="Picks for you"
								aria-busy={picks.loading || undefined}
								data-p-picks=""
							>
								{shown.slots.map((slot, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed; their picks change
									<Place key={i} slot={slot} index={i} named={shown.loved.length > 1} nameOf={nameOf} />
								))}
							</ul>
						)}

						<p className="p-tray-more">
							{COUNT[shown.loved.length] ?? "A few"} {shown.loved.length === 1 ? "title" : "titles"} got you these. Rate a
							few more with an account, and every page of GoodWatch sorts itself for you.
						</p>
						<Link to="/sign-up" discover="none" className="fy-save p-nudge" data-p-nudge="">
							<div>
								<h3>Make these recommendations yours</h3>
								<p>Save your taste and the titles you loved.</p>
							</div>
							<span className={primaryButtonClass("outline", "p-nudge-cta")}>
								Create an account <span aria-hidden>→</span>
							</span>
						</Link>
					</div>
					</div>
				)}
			</div>
		</section>
	)
}

// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant s, "Try on a taste": the recommendations showcase.
// One framed module under the spark's short list, for guests. It shows a finished answer before anything is asked:
// - "If you loved these three…": three loved titles everybody knows (one of the kit's demo tastes, chosen by the
//   seed), an arrow, "you'd get", and a row of real picks with the site's match pill. The server draws all of it.
// - "Try on another taste": the other tastes, each as its name with its three. A tap hands the three and the picks
//   over to that taste, and the taste that was on show takes its place in the row.
// - Making it theirs: a tap on one of the three takes it out, and the row turns into famous titles to put in its
//   place (whole posters, the kit's LovePoster); "Now yours" empties all three. The picks follow every change: a new
//   loved title's picks come in front, the ones that are still right stay where they are (usePicks.ts, taste.ts).
// - When all three are the visitor's own, the heading says so and the row gives way to today's sign-up nudge.
// The module's height never changes: the heading has one line, the three and the picks keep their boxes, and the
// row's three faces (tastes, famous titles, the nudge) share one. Only transform and opacity animate.
import { ArrowDownIcon, ArrowRightIcon, HeartIcon } from "@heroicons/react/20/solid"
import { ChevronLeftIcon } from "@heroicons/react/24/outline"
import { ChevronRightIcon } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DEMO_TASTES,
	type DemoTaste,
	LovePoster,
	type ProtoState,
	type RecKey,
	SparkPoster,
	type SparkTitle,
	recKey,
	useProtoState,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { useRailNav } from "~/ui/start/browse/Rail"
import { reasonLabel } from "~/ui/title-card/ReasonChips"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { DEMO_PICKS } from "./demo-picks"
import { PICK_SIZES, loadPosters } from "./model"
import {
	EMPTY_TRIO,
	type Entry,
	type Pick,
	type Row,
	type Trio,
	dealRow,
	demoSource,
	filledOf,
	firstTaste,
	headingOf,
	isWhole,
	likeOf,
	trioOf,
	withLoved,
	without,
} from "./taste"
import { usePicks, warmPicks } from "./usePicks"

const TASTE_BY_KEY = new Map(DEMO_TASTES.map((taste) => [taste.key, taste]))

/** What the row under the three offers: ready tastes, or famous titles to put in. */
type Face = "tastes" | "titles"

type State = {
	/** The demo taste tried on last. */
	taste: DemoTaste
	trio: Trio
	face: Face
	/** The tastes' order in the row: a taste tried on trades places with the one it replaces. */
	order: readonly string[]
}

// ---------------------------------------------------------------------------------------------------------
// A place that hands over

/**
 * A place shows one thing. When that changes, the new one comes up over the old one, which stays whole under it until
 * the new one is in (s.css `s-hand-in`, `s-hand-old`), so the place is never empty between the two. A place that
 * empties shows `blank` while the old one leaves. What the server drew, and whatever stays, is never drawn again.
 */
function Handover<T>({
	value,
	id,
	index,
	render,
	blank,
}: {
	value: T | null
	id: string | null
	/** Its turn among its neighbors: they come in one after another. */
	index: number
	render: (value: T, old: boolean) => ReactNode
	blank: ReactNode
}) {
	type Shown = { id: string | null; value: T | null; old: { id: string; value: T } | null; moved: boolean }
	const [shown, setShown] = useState<Shown>({ id, value, old: null, moved: false })
	const before = shown.id !== null && shown.value !== null ? { id: shown.id, value: shown.value } : null
	// A change (set while rendering, so no frame shows the new one at rest before it comes in).
	if (shown.id !== id) setShown({ id, value, old: before, moved: true })
	else if (shown.value !== value) setShown({ ...shown, value })
	const old = shown.id === id ? shown.old : before
	const moved = shown.moved || shown.id !== id
	const gone = useCallback(() => setShown((was) => (was.old ? { ...was, old: null } : was)), [])
	// Should the animation's end never come (a tab in the background), the old one still goes.
	const leaving = shown.old?.id
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(gone, 1200)
		return () => window.clearTimeout(timer)
	}, [leaving, gone])
	return (
		<div className="s-hand" style={{ "--i": index } as CSSProperties}>
			{old ? (
				<div
					key={old.id}
					className={value === null ? "s-hand-old s-hand-out" : "s-hand-old"}
					aria-hidden
					{...{ inert: "" }}
					onAnimationEnd={(event) => event.target === event.currentTarget && gone()}
				>
					{render(old.value, true)}
				</div>
			) : null}
			{value !== null && id !== null ? (
				<div key={id} className={moved ? "s-hand-new s-hand-in" : "s-hand-new"}>
					{render(value, false)}
				</div>
			) : (
				blank
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------
// Pictures ahead of a hand-over

/**
 * Loads the three's posters of a taste as the cards on show ask for theirs (the same files: a card's own srcset with
 * the poster's name changed); done when they are there, or after `wait` ms.
 */
function loadTrio(box: HTMLElement | null, taste: DemoTaste, wait: number): Promise<void> {
	const model = box?.querySelector<HTMLElement>(".s-slot[data-s-poster]:not([data-s-poster=''])")
	const image = model?.querySelector("img")
	const from = model?.dataset.sPoster?.replace(/^\/+/, "")
	if (!image || !from) return Promise.resolve()
	const loads = taste.loved.map(
		(title) =>
			new Promise<void>((resolve) => {
				const to = title.poster_path.replace(/^\/+/, "")
				const next = new Image()
				next.onload = () => resolve()
				next.onerror = () => resolve()
				next.decoding = "async"
				if (image.sizes) next.sizes = image.sizes
				if (image.srcset) next.srcset = image.srcset.split(from).join(to)
				next.src = (image.currentSrc || image.src).split(from).join(to)
			}),
	)
	return Promise.race([
		Promise.all(loads).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}

// ---------------------------------------------------------------------------------------------------------
// Parts

function PickCard({ pick, why }: { pick: Pick; why: string }) {
	return (
		<>
			<div className="s-pick-box">
				<SparkPoster
					title={pick.title}
					sizes={PICK_SIZES}
					maxWidth={200}
					match={pick.title.match}
					matchReasons={pick.title.reasons}
				/>
			</div>
			<p className="s-why" title={why || undefined}>
				{why || " "}
			</p>
		</>
	)
}

/** A taste to try on: its three, small, and its name in words. */
function TasteCard({
	taste,
	fresh,
	pending,
	onTry,
	onWarm,
}: {
	taste: DemoTaste
	/** It arrived after the page did (it traded places): it fades in. */
	fresh: boolean
	pending: boolean
	onTry: () => void
	onWarm: () => void
}) {
	const [came] = useState(fresh)
	return (
		<button
			type="button"
			className={came ? "s-taste s-taste-in" : "s-taste"}
			aria-label={`Try on ${taste.name}: ${taste.loved.map((title) => title.title).join(", ")}`}
			data-s-taste={taste.key}
			{...(pending ? { "data-pending": "" } : {})}
			onPointerEnter={(event) => event.pointerType === "mouse" && onWarm()}
			onPointerDown={onWarm}
			onFocus={onWarm}
			onClick={onTry}
		>
			<span className="s-taste-trio" aria-hidden>
				{taste.loved.map((title) => (
					<img
						key={recKey(title)}
						src={tmdbImageUrl(title.poster_path, "w154")}
						alt=""
						loading="lazy"
						decoding="async"
						draggable={false}
					/>
				))}
			</span>
			<span className="s-taste-name font-display">{taste.name}</span>
		</button>
	)
}

/** The switcher's readout, a moment after the page has started (see index.tsx `Readout`). */
function Report({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const MORE = ["", "One more you loved", "Two more you loved", "Tap three you loved"]

// ---------------------------------------------------------------------------------------------------------
// The module

export function Showcase({
	seed,
	above,
	settled,
}: {
	seed: string
	/** The titles of the short list above: never a pick, never offered. */
	above: ReadonlySet<RecKey>
	/** The page has been up for a moment: the readout may report. */
	settled: boolean
}) {
	const [state, setState] = useState<State>(() => {
		const taste = firstTaste(seed, above)
		return { taste, trio: trioOf(taste), face: "tastes", order: DEMO_TASTES.map((t) => t.key) }
	})
	const { taste, trio, order } = state
	const filled = filledOf(trio)
	const whole = isWhole(trio, taste)
	const allOwn = filled.length === 3 && filled.every((entry) => entry.own)
	const face: Face | "nudge" = state.face === "tastes" ? "tastes" : allOwn ? "nudge" : "titles"

	// The picks: never one of the three, never a title of the results above.
	const lovedKey = filled.map((entry) => recKey(entry.title)).join(",")
	const loved = useMemo(() => filledOf(trio).map((entry) => entry.title), [trio])
	const blocked = useMemo(
		() => new Set<RecKey>([...above, ...(lovedKey ? lovedKey.split(",") : [])]),
		[above, lovedKey],
	)
	const picks = usePicks(whole ? demoSource(taste) : null, loved, blocked)
	const slots = picks.slots
	const shownPicks = slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])).join(",")

	// What stands on the screen already (the three, the picks, the results above) is never offered again below.
	const onShow = useMemo(
		() => new Set<RecKey>([...blocked, ...(shownPicks ? shownPicks.split(",") : [])]),
		[blocked, shownPicks],
	)
	const tastes = order.flatMap((key) => {
		const other = TASTE_BY_KEY.get(key)
		return other && !other.loved.some((title) => onShow.has(recKey(title))) ? [other] : []
	})
	const [row, setRow] = useState<Row>(() => dealRow(null, onShow))
	const dealt = dealRow(row, onShow)
	if (dealt !== row) setRow(dealt)

	const panel = useRef<HTMLDivElement>(null)
	const tasteNav = useRailNav()
	const titleNav = useRailNav()

	// What the server drew stands; a face of the row that comes back later, and a taste that trades places, come in.
	const [live, setLive] = useState(false)
	useEffect(() => setLive(true), [])
	const turned = useRef(false)
	if (face !== "tastes") turned.current = true

	// A taste's pictures are fetched while the pointer rests on it, and before it is shown.
	const warmTaste = useCallback(
		(next: DemoTaste, wait: number) =>
			Promise.all([
				loadTrio(panel.current, next, wait),
				loadPosters(
					(DEMO_PICKS[next.key] ?? []).filter((title) => !above.has(recKey(title))).slice(0, 6),
					PICK_SIZES,
					wait,
				),
			]),
		[above],
	)
	// A press can take away the very thing that was pressed (a taste tried on, a poster taken out, a title put in).
	// The keyboard's focus then goes to what stands in its place: the first of these that is there after the change.
	const refocus = useRef<string[] | null>(null)
	useEffect(() => {
		const wanted = refocus.current
		if (!wanted) return
		const at = document.activeElement
		// Only once the focus is really lost (while a taste's pictures load, the pressed card still has it).
		if (at && at !== document.body && at.isConnected && !at.closest("[inert]")) return
		refocus.current = null
		for (const selector of wanted) {
			const next = panel.current?.querySelector<HTMLElement>(selector)
			if (!next) continue
			next.focus({ preventScroll: true })
			break
		}
	})
	/** The place among its siblings of the `li` that holds the focus, from 1; 0 when the focus is elsewhere. */
	const focusedPlace = (list: string) => {
		const li = document.activeElement?.closest("li")
		const ul = li?.parentElement
		return li && ul?.matches(list) ? [...ul.children].indexOf(li) + 1 : 0
	}

	const asked = useRef<string | null>(null)
	const [pending, setPending] = useState<string | null>(null)
	const tryOn = (next: DemoTaste) => {
		if (asked.current === next.key) return
		asked.current = next.key
		setPending(next.key)
		warmTaste(next, 450).then(() => {
			if (asked.current !== next.key) return
			asked.current = null
			setPending(null)
			const place = focusedPlace(".s-tastes")
			if (place) refocus.current = [`.s-tastes > li:nth-child(${place}) .s-taste`, ".s-taste"]
			setState((was) => {
				// The taste on show takes the place of the one that is tried on.
				const from = was.order.indexOf(was.taste.key)
				const to = was.order.indexOf(next.key)
				const order = [...was.order]
				if (isWhole(was.trio, was.taste) && from >= 0 && to >= 0) {
					order[from] = next.key
					order[to] = was.taste.key
				}
				return { taste: next, trio: trioOf(next), face: "tastes", order }
			})
		})
	}
	const cancelTry = () => {
		asked.current = null
		setPending(null)
	}

	// The three's own picks are read once the module is near (taking one of them out then answers at once), and a
	// famous title's while the pointer rests on it.
	const [near, setNear] = useState(false)
	useEffect(() => {
		const box = panel.current
		if (!box || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return
				observer.disconnect()
				setNear(true)
			},
			{ rootMargin: "200px 0px" },
		)
		observer.observe(box)
		return () => observer.disconnect()
	}, [])
	useEffect(() => {
		if (!near || !lovedKey) return
		const timer = window.setTimeout(() => {
			for (const key of lovedKey.split(",")) {
				const [media_type, id] = key.split(":")
				warmPicks({ media_type: media_type as SparkTitle["media_type"], tmdb_id: Number(id) })
			}
		}, 600)
		return () => window.clearTimeout(timer)
	}, [near, lovedKey])
	const rest = useRef(0)
	const warmSoon = (title: SparkTitle) => {
		window.clearTimeout(rest.current)
		rest.current = window.setTimeout(() => warmPicks(title), 140)
	}

	const remove = (at: number) => {
		cancelTry()
		if (focusedPlace(".s-trio")) refocus.current = [`.s-trio > li:nth-child(${at + 1}) .s-hole`]
		setState((was) => ({ ...was, trio: without(was.trio, at), face: "titles" }))
	}
	const love = (title: SparkTitle) => {
		cancelTry()
		const place = focusedPlace(".s-row")
		if (place) refocus.current = [`.s-row > li:nth-child(${place}) .loved-tap`, ".s-row .loved-tap", "[data-s-nudge]"]
		setState((was) => ({ ...was, trio: withLoved(was.trio, title) }))
	}
	const yours = () => {
		cancelTry()
		if (panel.current?.contains(document.activeElement)) refocus.current = [".s-row .loved-tap"]
		setState((was) => ({ ...was, trio: EMPTY_TRIO, face: "titles" }))
	}
	const ready = () => {
		if (panel.current?.contains(document.activeElement)) refocus.current = [".s-taste"]
		setState((was) => ({
			...was,
			face: "tastes",
			// With nothing chosen, the taste that was on show comes back.
			trio: filledOf(was.trio).length ? was.trio : trioOf(was.taste),
		}))
	}

	// The arrow gives a small push whenever the picks change.
	const [beat, setBeat] = useState(0)
	const beatFor = useRef(shownPicks)
	useEffect(() => {
		if (beatFor.current === shownPicks) return
		beatFor.current = shownPicks
		if (shownPicks) setBeat((n) => n + 1)
	}, [shownPicks])

	const heading = headingOf(trio)
	const empties = 3 - filled.length
	const firstEmpty = trio.findIndex((entry) => !entry)
	const none = slots.every((slot) => !slot)
	const say =
		filled.length === 0
			? "Your picks land here with the first tap."
			: picks.failed
				? "Couldn't load these picks."
				: none && !picks.loading
					? "Nothing close enough to these yet. Try another title."
					: null

	// Under a pick: the loved title it is close to; with one loved title alone, what the two have in common.
	const whyOf = (pick: Pick) => {
		if (filled.length > 1) return likeOf(pick.title)
		const [a, b] = pick.title.reasons.map(reasonLabel)
		if (!a) return likeOf(pick.title)
		return b && a.length + b.length <= 19 ? `${a} · ${b}` : a
	}

	const foot = whole
		? { lead: taste.name, rest: taste.line, hint: "tap one to swap in yours" }
		: empties > 0
			? {
					lead: empties === 3 ? "Now yours" : empties === 2 ? "Two more to go" : "One more to go",
					rest: "Tap one you loved below.",
					hint: "tap one you loved below",
				}
			: {
					lead: allOwn ? "Your three" : "Your mix",
					rest: "Tap any poster to change it.",
					hint: "tap a poster to change it",
				}

	const readout: ProtoState = {
		taste: whole ? taste.name : allOwn ? "the visitor's own" : `a mix (was ${taste.name})`,
		three: filled.map((entry) => `${entry.title.title}${entry.own ? " (theirs)" : ""}`).join(", ") || "empty",
		row: face,
		picks: `${slots.filter(Boolean).length}${picks.loading ? ", loading" : ""} (${whole ? "the taste's three together" : "each loved title's own, taking turns"})`,
	}

	return (
		<section className="s-wrap s-case" aria-labelledby="s-case-title" data-s-case="">
			<div
				ref={panel}
				className="s-panel"
				data-face={face}
				data-s-state={whole ? "demo" : allOwn ? "own" : "mix"}
			>
				<div className="s-demo">
					<div className="s-demo-head">
						<h2 id="s-case-title" className="s-demo-title" aria-live="polite" data-s-heading="">
							{heading.wide === heading.narrow ? (
								heading.wide
							) : (
								<>
									<span className="s-wide">{heading.wide}</span>
									<span className="s-narrow">{heading.narrow}</span>
								</>
							)}
						</h2>
						<p className="s-demo-note">The amber number says how well each one fits.</p>
					</div>

					<div className="s-three">
						<ul className="s-trio" aria-label="Three loved titles">
							{trio.map((entry, i) => (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: the three places are fixed; their titles change
									key={i}
									className="s-slot"
									data-s-three={entry ? recKey(entry.title) : ""}
									data-s-poster={entry?.title.poster_path ?? ""}
									{...(entry?.own ? { "data-own": "" } : {})}
								>
									<Handover<Entry>
										value={entry}
										id={entry ? recKey(entry.title) : null}
										index={i}
										render={(shown, old) => (
											<LovePoster title={shown.title} loved onToggle={old ? () => {} : () => remove(i)} />
										)}
										blank={
											<button
												type="button"
												className="s-hole"
												aria-label="Put a title you loved here"
												{...(i === firstEmpty ? { "data-next": "" } : {})}
												onClick={() => setState((was) => (was.face === "titles" ? was : { ...was, face: "titles" }))}
											>
												<HeartIcon aria-hidden />
											</button>
										}
									/>
								</li>
							))}
						</ul>
						<p className="s-three-foot" data-s-foot="">
							<b>{foot.lead}</b>
							<span className="s-three-rest">{foot.rest}</span>
							<span className="s-three-hint">{foot.hint}</span>
						</p>
					</div>

					<div className="s-arrow" aria-hidden>
						<span className="s-arrow-say">{allOwn ? "you get" : "you'd get"}</span>
						<span key={beat} className={beat ? "s-arrow-go s-arrow-beat" : "s-arrow-go"}>
							<ArrowRightIcon className="s-arrow-right" />
							<ArrowDownIcon className="s-arrow-down" />
						</span>
					</div>

					<div className="s-answer">
						<ul
							className="s-picks"
							aria-label={allOwn ? "Picks for you" : "Picks for these three"}
							aria-busy={picks.loading || undefined}
							data-s-picks=""
							{...(picks.loading && none ? { "data-wait": "" } : {})}
						>
							{slots.map((slot, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed; their picks change
								<li key={i} className="s-pick" data-s-pick={slot ? recKey(slot.title) : ""}>
									<Handover<Pick>
										value={slot}
										id={slot ? recKey(slot.title) : null}
										index={i}
										render={(pick, old) => <PickCard pick={pick} why={old ? "" : whyOf(pick)} />}
										blank={
											<>
												<div className="s-blank" />
												<p className="s-why">&nbsp;</p>
											</>
										}
									/>
								</li>
							))}
						</ul>
						{say ? (
							<div className="s-say" data-s-say="" {...(none ? {} : { "data-over": "" })}>
								<div>
									<p>{say}</p>
									{picks.failed ? (
										<button
											type="button"
											className={primaryButtonClass("outline", "s-say-again")}
											onClick={picks.retry}
										>
											Try again
										</button>
									) : null}
								</div>
							</div>
						) : null}
					</div>

					<div className="s-src">
						<div className="s-src-head">
							<Caption as="h3" className="s-src-label">
								{face === "tastes" ? (
									"Try on another taste"
								) : face === "titles" ? (
									empties > 0 ? (
										MORE[empties]
									) : (
										"Swap in another you loved"
									)
								) : (
									"That's your taste"
								)}
							</Caption>
							{face === "tastes" ? (
								<p className="s-src-do">
									<span className="s-src-or">Swap any poster above for one you loved, or start fresh</span>
									<button type="button" className="s-pill" data-s-yours="" onClick={yours}>
										<HeartIcon aria-hidden />
										Now yours
									</button>
								</p>
							) : (
								<p className="s-src-do">
									{face === "nudge" ? (
										<button type="button" className="s-pill s-pill-quiet" data-s-again="" onClick={yours}>
											Start over
										</button>
									) : (
										<button type="button" className="s-pill s-pill-quiet" data-s-ready="" onClick={ready}>
											Ready-made tastes
										</button>
									)}
								</p>
							)}
						</div>

						<div className="s-src-body">
							{face === "tastes" ? (
								<div key="tastes" className={turned.current ? "s-rail s-face-in" : "s-rail"}>
									<ul ref={tasteNav.ref} className="s-tastes" aria-label="Other tastes to try on">
										{tastes.map((other) => (
											<li key={other.key}>
												<TasteCard
													taste={other}
													fresh={live}
													pending={pending === other.key}
													onTry={() => tryOn(other)}
													onWarm={() => void warmTaste(other, 4000)}
												/>
											</li>
										))}
									</ul>
									<button
										type="button"
										aria-label="Earlier tastes"
										disabled={tasteNav.atStart}
										onClick={() => tasteNav.step(-1)}
										className="sb-arrow sb-edge sb-prev"
									>
										<ChevronLeftIcon aria-hidden />
									</button>
									<button
										type="button"
										aria-label="More tastes"
										disabled={tasteNav.atEnd}
										onClick={() => tasteNav.step(1)}
										className="sb-arrow sb-edge sb-next"
									>
										<ChevronRightIcon aria-hidden />
									</button>
								</div>
							) : face === "titles" ? (
								<div key="titles" className="s-rail s-face-in">
									<ul ref={titleNav.ref} className="s-row" aria-label="Titles you may have loved">
										{row.map((title) =>
											title ? (
												<li
													key={recKey(title)}
													onPointerEnter={(event) => event.pointerType === "mouse" && warmSoon(title)}
													onPointerLeave={() => window.clearTimeout(rest.current)}
													onPointerDown={() => warmPicks(title)}
												>
													<LovePoster title={title} loved={false} onToggle={() => love(title)} />
												</li>
											) : null,
										)}
									</ul>
									<button
										type="button"
										aria-label="Earlier titles"
										disabled={titleNav.atStart}
										onClick={() => titleNav.step(-1)}
										className="sb-arrow sb-edge sb-prev"
									>
										<ChevronLeftIcon aria-hidden />
									</button>
									<button
										type="button"
										aria-label="More titles"
										disabled={titleNav.atEnd}
										onClick={() => titleNav.step(1)}
										className="sb-arrow sb-edge sb-next"
									>
										<ChevronRightIcon aria-hidden />
									</button>
								</div>
							) : (
								<div key="nudge" className="s-nudge-box s-face-in">
									<Link to="/sign-up" discover="none" className="fy-save s-nudge" data-s-nudge="">
										<div>
											<h3>Make these recommendations yours</h3>
											<p>An account keeps this taste and sorts every page of GoodWatch for you.</p>
										</div>
										<span className={primaryButtonClass("outline", "s-nudge-cta")}>
											Create an account <span aria-hidden>→</span>
										</span>
									</Link>
								</div>
							)}
						</div>
					</div>
				</div>
			</div>
			{settled ? <Report state={readout} /> : null}
		</section>
	)
}

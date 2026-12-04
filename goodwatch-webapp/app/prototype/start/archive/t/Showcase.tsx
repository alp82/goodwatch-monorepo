// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": the recommendations showcase.
// One framed module under the spark's short list, for guests, with a fixed height through all its states:
// - left (on top on a phone), the deck (Deck.tsx): a pile of famous titles to answer, one card at a time;
// - right (below on a phone), "Picks for you": a rail that shows what's popular until the first "Loved it", and from
//   then on real picks with the site's match pill, changing in place with every answer, under one line that says
//   what they are going on ("Because you loved Arrival and Parasite, and not Titanic.").
// After three loved titles the module says it has a good picture and today's sign-up nudge takes the foot of the
// picks (ui/start/spotlight/ForYouPanel's `.fy-save`, its button as an outline: the dice is the page's one amber
// fill). The deck stays usable.
// The whole card is the gesture surface and the three answers are real buttons: the kit's LovePoster (a poster that
// toggles "loved") is deliberately not used here, a card has three answers, not one.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { ChevronLeftIcon } from "@heroicons/react/24/outline"
import { ChevronRightIcon } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	MatchBadge,
	type ProtoState,
	type RecKey,
	SparkPoster,
	type StartVariantProps,
	recKey,
	useProtoState,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { useRailNav } from "~/ui/start/browse/Rail"
import { reasonLabel } from "~/ui/title-card/ReasonChips"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { Deck } from "./Deck"
import {
	type Answer,
	type Card,
	type DealKind,
	ENOUGH,
	type Entry,
	MAX_LOVED,
	POOL_KEYS,
	againstOf,
	cardOf,
	nextCard,
	openingCards,
	reasonOf,
	shortTitle,
} from "./deck"
import { fitOf, useFits, warmFits } from "./fits"
import { reducedMotion } from "./model"
import { PICK_MAX, PICK_SIZES, POPULAR, type Pick, popularOf } from "./picks"
import { usePicks, warmPicks } from "./usePicks"

function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

// ---------------------------------------------------------------------------------------------------------
// One place of the rail

/** What stands under a pick: the loved title that brought it (several are loved), or what it has in common. */
function whyOf(pick: Pick, named: boolean, nameOf: (key: RecKey) => string | null): string {
	if (pick.from === POPULAR) return ""
	const from = named ? nameOf(pick.from) : null
	if (from) return `Like ${shortTitle(from)}`
	const [first, second] = pick.reasons.map(reasonLabel)
	if (!first) return ""
	return second && first.length + second.length <= 17 ? `${first} · ${second}` : first
}

function PickCard({ pick, why, old, onGone }: { pick: Pick; why: string; old?: boolean; onGone?: () => void }) {
	return (
		<div
			className={old ? "t-pick-card t-pick-old" : "t-pick-card t-pick-in"}
			{...(old ? { inert: "", "aria-hidden": true } : {})}
			onAnimationEnd={old ? (event) => event.target === event.currentTarget && onGone?.() : undefined}
		>
			{/* The card is the same element with and without a match: the pill is laid over it. */}
			<div className="t-pick-box">
				<SparkPoster title={pick.title} sizes={PICK_SIZES} maxWidth={PICK_MAX} />
				<MatchBadge match={pick.match} reasons={pick.reasons} />
			</div>
			<p className="t-pick-why" title={why || undefined}>
				{why || " "}
			</p>
		</div>
	)
}

/**
 * A place shows one pick. When its pick changes, the new card slides in over the old one, which stays whole under
 * it until the new one is in, then goes (variant p's places: transform and opacity), so the row is never empty and
 * a pick that stays is never drawn again.
 */
function Place({
	pick,
	index,
	first,
	named,
	nameOf,
}: {
	pick: Pick | null
	index: number
	/** The server's row: it is simply there. */
	first: boolean
	named: boolean
	nameOf: (key: RecKey) => string | null
}) {
	const [shown, setShown] = useState<{ pick: Pick | null; old: Pick | null }>({ pick, old: null })
	if (shown.pick?.title !== pick?.title) setShown({ pick, old: shown.pick })
	const old = shown.pick?.title === pick?.title ? shown.old : shown.pick
	const gone = useCallback(() => setShown((was) => (was.old ? { ...was, old: null } : was)), [])
	// Should the animation's end never come (a tab in the background), the old card still goes.
	useEffect(() => {
		if (!shown.old) return
		const timer = window.setTimeout(gone, 1200)
		return () => window.clearTimeout(timer)
	}, [shown.old, gone])
	return (
		<li
			className="t-pick"
			style={{ "--i": index } as CSSProperties}
			data-t-pick={pick ? recKey(pick.title) : ""}
			{...(first ? { "data-first": "" } : {})}
		>
			{old ? <PickCard key={recKey(old.title)} pick={old} why="" old onGone={gone} /> : null}
			{pick ? (
				<PickCard key={recKey(pick.title)} pick={pick} why={whyOf(pick, named, nameOf)} />
			) : old ? null : (
				<div className="t-pick-card" aria-hidden>
					<div className="t-pick-blank" />
					<p className="t-pick-why">&nbsp;</p>
				</div>
			)}
		</li>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The module

type Table = { history: Entry[]; queue: Card[]; kinds: Record<RecKey, DealKind> }

const HINT = [
	"Love a few and this row becomes yours.",
	"That’s a start. A couple more and we’ll have a good picture of your taste.",
	"One more loved title makes a good picture of your taste.",
]

export function Showcase({
	seed,
	titles,
	browse,
	above,
	settled,
}: {
	seed: string
	titles: StartVariantProps["titles"]
	browse: StartVariantProps["browse"]
	/** The titles of the short list above: never dealt here, never picked. */
	above: ReadonlySet<RecKey>
	/** The page has started: the switcher's readout may be fed. */
	settled: boolean
}) {
	const [table, setTable] = useState<Table>(() => {
		const queue = openingCards(seed, above, 2)
		return { history: [], queue, kinds: Object.fromEntries(queue.map((card) => [card.key, "opening" as DealKind])) }
	})
	const { history, queue } = table

	// What the answers say.
	const lovedAll = useMemo(() => history.filter((entry) => entry.answer === "loved"), [history])
	const loved = useMemo(() => lovedAll.slice(-MAX_LOVED).map((entry) => entry.title), [lovedAll])
	const lovedKeys = useMemo(() => lovedAll.map((entry) => entry.key), [lovedAll])
	const fits = useFits(lovedKeys, POOL_KEYS)
	// biome-ignore lint/correctness/useExhaustiveDependencies: `fits.version` says a read arrived
	const against = useMemo(() => againstOf(history, fitOf), [history, fits.version])
	const againstKeys = useMemo(() => against.map((entry) => entry.key), [against])
	const good = lovedAll.length >= ENOUGH

	// The picks: never a title of the list above, of the pile, or one that was answered with yes or no.
	const popular = useMemo(() => popularOf(titles, browse), [titles, browse])
	const pickBlocked = useMemo(
		() =>
			new Set<RecKey>([
				...above,
				...queue.map((card) => card.key),
				...history.filter((entry) => entry.answer !== "unseen").map((entry) => entry.key),
			]),
		[above, queue, history],
	)
	const picks = usePicks(loved, againstKeys, popular, pickBlocked)

	// The pile: never a title of the list above or of the picks on show.
	const deckBlocked = useMemo(
		() => new Set<RecKey>([...above, ...picks.slots.flatMap((slot) => (slot ? [recKey(slot.title)] : []))]),
		[above, picks.slots],
	)
	const blockedNow = useRef(deckBlocked)
	blockedNow.current = deckBlocked

	// The pile is kept two cards deep. After a "Loved it" the next card waits for that title's neighbourhood to be
	// read (a moment), so it can come from there. A card that a roll has put into the list above leaves the pile.
	const ready = fits.ready
	const depth = queue.length
	// biome-ignore lint/correctness/useExhaustiveDependencies: `depth` and `fits.version` ask again
	useEffect(() => {
		if (!ready) return
		setTable((was) => {
			let next = was.queue.filter((card) => !above.has(card.key))
			let changed = next.length !== was.queue.length
			const kinds = { ...was.kinds }
			while (next.length < 2) {
				const deal = nextCard({ history: was.history, queue: next, blocked: deckBlocked, fit: fitOf, seed })
				if (!deal) break
				next = [...next, deal.card]
				kinds[deal.card.key] = deal.kind
				changed = true
			}
			return changed ? { ...was, queue: next, kinds } : was
		})
	}, [ready, fits.version, depth, above, deckBlocked, seed])

	const answer = useCallback(
		(kind: Answer) => {
			setTable((was) => {
				const [top, ...rest] = was.queue
				if (!top) return was
				const entries = [...was.history, { key: top.key, title: top.title, answer: kind }]
				// Answered faster than the pile was filled: the next card is dealt with what is known.
				if (rest.length) return { ...was, history: entries, queue: rest }
				const deal = nextCard({ history: entries, queue: [], blocked: blockedNow.current, fit: fitOf, seed })
				return {
					history: entries,
					queue: deal ? [deal.card] : [],
					kinds: deal ? { ...was.kinds, [deal.card.key]: deal.kind } : was.kinds,
				}
			})
		},
		[seed],
	)
	const undo = useCallback(() => {
		setTable((was) => {
			const last = was.history[was.history.length - 1]
			const card = last ? cardOf(last.key) : null
			if (!card) return was
			return { ...was, history: was.history.slice(0, -1), queue: [card, ...was.queue].slice(0, 2) }
		})
	}, [])
	// A loved title taken back counts as not answered; its card doesn't come again.
	const takeBack = (key: RecKey) =>
		setTable((was) => ({
			...was,
			history: was.history.map((entry) => (entry.key === key ? { ...entry, answer: "unseen" as Answer } : entry)),
		}))
	const reset = () =>
		setTable(() => {
			const fresh = openingCards(seed, blockedNow.current, 2)
			return { history: [], queue: fresh, kinds: Object.fromEntries(fresh.map((card) => [card.key, "opening" as DealKind])) }
		})

	// The rail goes back to its start when the picks change hands (the first pick is the newest loved title's).
	const nav = useRailNav()
	const rail = useRef<HTMLUListElement | null>(null)
	const navRef = nav.ref
	const railRef = useCallback(
		(el: HTMLUListElement | null) => {
			navRef(el)
			rail.current = el
		},
		[navRef],
	)
	const lovedCount = lovedAll.length
	useEffect(() => {
		if (rail.current && rail.current.scrollLeft > 0)
			rail.current.scrollTo({ left: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [lovedCount])
	// The server's row is simply there; every later change slides in.
	const [first, setFirst] = useState(true)
	useEffect(() => {
		if (lovedCount > 0) setFirst(false)
	}, [lovedCount])

	// Once the module has been in sight, the card on top is read ahead (its picks, its neighbourhood), a moment
	// after it has come up: "Loved it" then answers without a wait. Free reads, kept for the page's life.
	const box = useRef<HTMLElement>(null)
	const [inSight, setInSight] = useState(false)
	useEffect(() => {
		const el = box.current
		if (!el || typeof IntersectionObserver === "undefined") return
		const watch = new IntersectionObserver((entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return
			watch.disconnect()
			setInSight(true)
		})
		watch.observe(el)
		return () => watch.disconnect()
	}, [])
	const topKey = queue[0]?.key
	useEffect(() => {
		if (!inSight || !topKey) return
		const timer = window.setTimeout(() => {
			warmPicks(topKey)
			warmFits(topKey, POOL_KEYS)
		}, 250)
		return () => window.clearTimeout(timer)
	}, [inSight, topKey])

	const nameOf = useCallback(
		(key: RecKey) => loved.find((title) => recKey(title) === key)?.title ?? null,
		[loved],
	)
	const reason = reasonOf(
		loved,
		against.map((entry) => entry.title),
	)
	const empty = !picks.loading && !picks.failed && picks.slots.every((slot) => !slot)
	const top = queue[0] ?? null

	return (
		<section ref={box} className="t-wrap t-case" aria-labelledby="t-case-title" data-t-case="">
			<div className="t-panel" {...(good ? { "data-good": "" } : {})}>
				<header className="t-case-head">
					<h2 id="t-case-title" className="t-case-title" data-t-title="">
						{good ? "That’s a good picture of your taste" : "What have you loved?"}
					</h2>
					<p className="t-case-line">
						{!top
							? "You went through the whole pile."
							: good
								? "Keep going. Every answer sharpens it."
								: "Answer a few cards. Your picks build as you go."}
					</p>
				</header>

				<div className="t-cols">
					<div className="t-col-deck">
						<Deck queue={queue} canUndo={history.length > 0} onAnswer={answer} onUndo={undo} onReset={reset} />
					</div>

					<div className="t-col-picks">
						<div className="t-picks-head">
							<h3 className="t-picks-title">Picks for you</h3>
							{loved.length > 0 && (
								<ul className="t-chips" aria-label="Titles you loved">
									{loved.map((title) => (
										<li key={recKey(title)}>
											<button
												type="button"
												className="t-chip"
												aria-label={`Take back ${title.title}`}
												title={`Take back ${title.title}`}
												data-t-chip={recKey(title)}
												onClick={() => takeBack(recKey(title))}
											>
												{title.poster_path ? (
													<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
												) : null}
												<span className="t-chip-x">
													<XMarkIcon aria-hidden />
												</span>
											</button>
										</li>
									))}
								</ul>
							)}
						</div>
						<p className="t-reason" aria-live="polite" data-t-reason="">
							{picks.popular ? reasonOf([], []) : reason}
						</p>

						{picks.failed ? (
							<div className="t-say">
								<p>Couldn’t load your picks.</p>
								<button type="button" className={primaryButtonClass("outline", "t-say-again")} onClick={picks.retry}>
									Try again
								</button>
							</div>
						) : empty ? (
							<div className="t-say">
								<p>Nothing to show here yet. Answer another card.</p>
							</div>
						) : (
							<div className="t-rail">
								<ul
									ref={railRef}
									className="t-row"
									aria-label={picks.popular ? "Popular right now" : "Picks for you"}
									aria-busy={picks.loading || undefined}
									data-t-picks=""
								>
									{picks.slots.map((slot, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed; their picks change
										<Place key={i} pick={slot} index={i} first={first} named={loved.length > 1} nameOf={nameOf} />
									))}
								</ul>
								<button
									type="button"
									aria-label="Previous picks"
									disabled={nav.atStart}
									onClick={() => nav.step(-1)}
									className="sb-arrow sb-edge sb-prev"
								>
									<ChevronLeftIcon aria-hidden />
								</button>
								<button
									type="button"
									aria-label="More picks"
									disabled={nav.atEnd}
									onClick={() => nav.step(1)}
									className="sb-arrow sb-edge sb-next"
								>
									<ChevronRightIcon aria-hidden />
								</button>
							</div>
						)}

						<div className="t-picks-foot">
							{good ? (
								<Link to="/sign-up" discover="none" className="fy-save t-nudge" data-t-nudge="">
									<div>
										<h3>Make these recommendations yours</h3>
										<p>An account keeps this taste and sorts every page for you.</p>
									</div>
									<span className={primaryButtonClass("outline", "t-nudge-cta")}>
										Create an account <span aria-hidden>→</span>
									</span>
								</Link>
							) : (
								<p className="t-hint" data-t-hint="">
									{HINT[lovedAll.length] ?? HINT[0]}
								</p>
							)}
						</div>
					</div>
				</div>
			</div>

			{settled && (
				<Readout
					state={{
						card: top ? `${top.title.title} (${table.kinds[top.key] ?? "?"})` : "none left",
						under: queue[1] ? `${queue[1].title.title} (${table.kinds[queue[1].key] ?? "?"})` : "nothing",
						answered: history.length,
						loved: lovedAll.map((entry) => entry.title.title).join(", ") || "nothing yet",
						"counts against": against.map((entry) => entry.title.title).join(", ") || "nothing",
						"not for me": history.filter((entry) => entry.answer === "no").length,
						unseen: history.filter((entry) => entry.answer === "unseen").length,
						picks: picks.popular
							? "popular right now"
							: `${picks.slots.filter(Boolean).length}, each loved title's own${picks.loading ? ", loading" : ""}`,
					}}
				/>
			)}
		</section>
	)
}

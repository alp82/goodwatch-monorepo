// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": what stands under a guest's
// results. Round 8's reference: the idea the owner liked in z3 (one row that holds both the explanation and the way
// to keep it), in z2's praised form for the taste, and without a single thread.
//
// 1. The taste row: ONE calm band on the site's taste-panel surface, three kinds of cell on one grid, every cell a
//    line of small words over its main thing, all on the same two lines:
//    - "You loved" over the loved posters, small, a tidy overlapping row (Fan.tsx, `flat`; a press takes one back).
//      The only place they stand in this section.
//    - the taste, a trait to a column: the small words that lead in over the big trait word in its own color
//      ("You often go for / witty", "just as often about / crime", "sometimes / cozy").
//    - the row's closing cell: until three are loved "Two more to keep this taste" over three quiet strokes; from
//      three "A free account remembers it" over the site's light button, "Keep this taste".
// 2. Right under it, on a lit surface of their own: "Recommended for you", plain poster cards a step smaller than a
//    result. From 1280 px they stand in the row's own columns, so the cards under "witty" are the witty ones
//    (groups.ts), two more under the closing cell; below 1280 px they are a rail, the groups one after another.
//    Every card carries one thin bar under it in the color(s) of the traits it has itself (ties.ts).
// No line is drawn anywhere: position and color tie a trait to its cards. Pointing at a trait word lifts its cards
// into a ring of its color (and the loved posters it is said of); pointing at a card underlines its trait words. A
// tap or a click on a trait word keeps that until the next one (on a phone the rail goes to its first card).
// Every part has its height from the start, so nothing a tap brings moves the page.
// The dock at the foot of the screen (Dock.tsx, z4's) holds the same in small while this is out of sight; `.r1-panel`
// is what the dock watches.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	type RecKey,
	SparkPoster,
	type SparkTitle,
	TASTE_FACTS,
	recKey,
	useTasteFactsVersion,
} from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import { Fan } from "./Fan"
import { Pips } from "./Pips"
import { groupRecs } from "./groups"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, RECS_GROUPED, RECS_SHOWN, RECS_TAIL, reducedMotion, useLayout } from "./model"
import type { Rec } from "./ranked"
import { type Segment, segmentsOf } from "./read"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import { type Taste, wordsOf } from "./useTaste"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 55
/** A recommendation's card: a step smaller than a result (r1.css `--r1-rc`). */
const SIZES: SizeRule[] = [
	["(min-width: 640px)", "124px"],
	[null, "104px"],
]
/** The trait words' sizes, largest first (r1.css `[data-r1-size]`): all of a read's words share one. */
const WORD_SIZES = ["full", "small", "tiny"] as const

/** What the closing cell says over its strokes until three are loved. */
const toGo = (count: number) =>
	count === 0 ? "Love three to keep your taste" : `${LOVED_ENOUGH - count === 1 ? "One more" : "Two more"} to keep this taste`

// ---------------------------------------------------------------------------------------------------------
// The taste, a trait to a column

function Traits({
	segments,
	state,
	some,
	lit,
	pinned,
	onHot,
	onPin,
}: {
	segments: readonly Segment[]
	/** The read: "empty", "loading", "ready". */
	state: string
	/** Something is loved (the read may still be on its way). */
	some: boolean
	/** The traits to underline. */
	lit: readonly string[]
	/** The trait a tap keeps lit. */
	pinned: string | null
	onHot: (word: string | null) => void
	onPin: (word: string) => void
}) {
	const box = useRef<HTMLDivElement>(null)
	const says = segments.map((seg) => `${seg.pre}|${seg.word}|${seg.post}`).join("/")
	const [fit, setFit] = useState({ says, size: 0 })
	const size = fit.says === says ? fit.size : 0
	// The words are set a size down until every one of them stands in its column: on one line where the columns are
	// wide (on two a size down), on two (then three) where they are narrow (a phone). The last size takes what it gets.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `says` is what the columns say
	useLayout(() => {
		const el = box.current
		if (!el || size >= WORD_SIZES.length - 1) return
		const check = () => {
			for (const word of el.querySelectorAll<HTMLElement>("[data-r1-q]")) {
				// The word's box is its column's width. A wide column: one line, two a size down. A narrow one (a
				// phone's): two lines, three a size down.
				const most = (word.clientWidth < 170 ? 2 : 1) + size
				const lines = Math.round(word.offsetHeight / Number.parseFloat(getComputedStyle(word).lineHeight))
				if (lines > most || word.scrollWidth > word.clientWidth + 1) return setFit({ says, size: size + 1 })
			}
		}
		check()
		window.addEventListener("resize", check)
		return () => window.removeEventListener("resize", check)
	}, [says, size])

	return (
		<div
			ref={box}
			className="r1-traits"
			aria-live="polite"
			data-r1-read={state}
			data-r1-size={WORD_SIZES[size]}
			data-r1-taste=""
		>
			{segments.length ? (
				segments.map((seg, k) => (
					<div key={seg.key} className="r1-trait" style={{ "--r1-ink": seg.ink, "--r1-k": k } as CSSProperties} data-r1-trait={seg.key}>
						<span className="r1-lead">{seg.pre}</span>
						{/* A trait can be pointed at, tabbed to and tapped: it lifts its recommendations. */}
						<span className="r1-main">
							<button
								type="button"
								className="r1-word font-display"
								aria-pressed={pinned === seg.key}
								data-r1-q={seg.key}
								{...(lit.includes(seg.key) ? { "data-r1-lit": "" } : {})}
								onPointerEnter={(event) => event.pointerType === "mouse" && onHot(seg.key)}
								onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
								onFocus={(event) => event.currentTarget.matches(":focus-visible") && onHot(seg.key)}
								onBlur={() => onHot(null)}
								onClick={() => onPin(seg.key)}
							>
								{seg.word}
							</button>
							{seg.post ? <span className="r1-post">{seg.post}</span> : null}
						</span>
					</div>
				))
			) : (
				<>
					{/* Nothing to say yet: the columns' places, and (nothing loved) what fills them. */}
					{!some && <p className="r1-hint">Tap a title you loved and your taste reads here.</p>}
					{[0, 1, 2].map((k) => (
						<div key={k} aria-hidden className="r1-trait r1-trait-ghost" {...(some ? { "data-r1-wait": "" } : {})}>
							<i className="r1-word-ghost" />
						</div>
					))}
				</>
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The row's closing cell

function Close({ count }: { count: number }) {
	const ready = count >= LOVED_ENOUGH
	return (
		<div className="r1-cell r1-cell-cta" aria-live="polite" data-r1-cta={ready ? "ready" : "wait"}>
			{ready ? (
				<>
					<span className="r1-lead">A free account remembers it</span>
					<Link to="/sign-up" discover="none" className="r1-keep-btn" data-r1-keep-btn="">
						Keep this taste
						<ArrowRightIcon aria-hidden />
					</Link>
				</>
			) : (
				<>
					<span className="r1-lead">{toGo(count)}</span>
					<span className="r1-count">
						<Pips count={count} />
					</span>
				</>
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------

/** What is pointed at: a trait word, or a recommendation. */
type Hot = { word: string | null; pick: string | null }
const NO_HOT: Hot = { word: null, pick: null }
const NO_WORDS: readonly string[] = []

/** A place in the recommendations' row: its card (or none yet), and whether a group of cards starts with it. */
type Place = { pick: Rec | null; start: boolean; trait: string | null }

export function TasteRow({
	loved,
	taste,
	recs,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	/** More than stand (model.ts `RECS_ASKED`), best first: each trait takes its own from them. */
	recs: RankedRecs
	onRemove: (title: SparkTitle) => void
}) {
	const ranked = recs.ranked
	const version = useTasteFactsVersion()
	const rail = useRef<HTMLUListElement>(null)

	// The read's traits, in the sentence's order, each in its color; and the sentence cut at them.
	const words = useMemo(() => wordsOf(taste.read), [taste.read])
	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	const labelBy = useMemo(() => new Map(words.map((word) => [word.key, word.label])), [words])
	const traits = useMemo(() => words.map((word) => word.key), [words])
	// Which traits each recommendation is tied to (two at most: the ones it stands out for).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(() => tiesOf(ranked, traits, TASTE_FACTS), [ranked, traits, version])

	// The places: a trait's cards under its column, then the two after them. A place without a card keeps its room.
	const count = traits.length === 2 ? 2 : 3
	const per = RECS_GROUPED / count
	const places = useMemo<Place[]>(() => {
		const { groups, tail } = groupRecs(ranked, ties, traits, RECS_GROUPED, RECS_TAIL)
		// Nothing read yet: the cards stand in their order.
		const plain = groups.length ? null : ranked.slice(0, RECS_SHOWN)
		const out: Place[] = []
		for (let g = 0; g < count; g++)
			for (let slot = 0; slot < per; slot++)
				out.push({
					pick: (plain ? plain[g * per + slot] : groups[g]?.picks[slot]) ?? null,
					start: slot === 0,
					trait: groups[g]?.trait ?? null,
				})
		for (let slot = 0; slot < RECS_TAIL; slot++)
			out.push({ pick: (plain ? plain[RECS_GROUPED + slot] : tail[slot]) ?? null, start: slot === 0, trait: null })
		return out
	}, [ranked, ties, traits, count, per])
	const filled = places.filter((place) => place.pick).length

	// What is pointed at, and the trait a tap keeps.
	const [hot, setHot] = useState<Hot>(NO_HOT)
	const [pin, setPin] = useState<string | null>(null)
	const pinned = pin !== null && traits.includes(pin) ? pin : null
	const word = hot.word ?? (hot.pick === null ? pinned : null)
	const hotTies = hot.pick === null ? null : (ties.get(hot.pick as RecKey) ?? null)
	const litWords = word !== null ? [word] : (hotTies ?? NO_WORDS)
	// The loved posters the lit trait is said of.
	const litLoved = useMemo(() => {
		const found = word === null ? null : words.find((w) => w.key === word)
		return found ? new Set<RecKey>(found.titles as RecKey[]) : null
	}, [word, words])
	// A tap keeps a trait lit until the next tap on it, on another, or anywhere outside the taste and its cards.
	useEffect(() => {
		if (pinned === null) return
		const off = (event: PointerEvent) => {
			if (!(event.target as Element | null)?.closest?.("[data-r1-q], [data-r1-pick]")) setPin(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [pinned])
	const onPin = (key: string) => {
		const next = pinned === key ? null : key
		setPin(next)
		// A rail (below 1280 px): its first card of that trait comes into sight.
		const row = rail.current
		if (!next || !row || row.scrollWidth <= row.clientWidth + 4) return
		const first = [...row.querySelectorAll<HTMLElement>("[data-r1-pick]")].find((card) =>
			(ties.get(card.dataset.r1Pick as RecKey) ?? NO_WORDS).includes(next),
		)
		if (first)
			row.scrollTo({
				left: Math.max(0, first.offsetLeft - Number.parseFloat(getComputedStyle(row).scrollPaddingLeft || "0")),
				behavior: reducedMotion() ? "auto" : "smooth",
			})
	}

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	const order = places.map((place) => (place.pick ? recKey(place.pick.title) : "-")).join(",")
	let turn = 0
	const waits = places.map((place) => (!place.pick || before.current.has(recKey(place.pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(order.split(",").filter((key) => key !== "-"))
	}, [order])

	const some = loved.length > 0
	return (
		<section
			id="r1-panel"
			className="r1-wrap r1-picks"
			aria-label="What you loved, your taste, and your recommendations"
			// "Open full view" (the dock) brings the focus here.
			tabIndex={-1}
			data-r1-panel={some ? "loved" : "empty"}
		>
			<div className="r1-panel" data-r1-n={count}>
				{/* The taste row. */}
				<div className="r1-tband" data-r1-band="">
					<div className="r1-cell r1-cell-loved">
						<span className="r1-lead">You loved</span>
						<Fan loved={loved} lit={litLoved} flat onRemove={onRemove} />
					</div>
					<Traits
						segments={segments}
						state={taste.read.state}
						some={some}
						lit={litWords}
						pinned={pinned}
						onHot={(key) => setHot(key ? { word: key, pick: null } : NO_HOT)}
						onPin={onPin}
					/>
					<Close key={loved.length >= LOVED_ENOUGH ? "ready" : "wait"} count={loved.length} />
				</div>

				{/* The recommendations: on a lit surface of their own, in the row's columns. */}
				<div className="r1-recs" data-r1-recs={filled} {...(recs.loading ? { "data-r1-busy": "" } : {})}>
					<div className="r1-recs-head">
						<h2 id="r1-recs-title" className="r1-recs-title">
							Recommended <span>for you</span>
						</h2>
						{recs.failed ? (
							<p className="r1-recs-failed" aria-live="polite">
								Couldn’t read them just now.{" "}
								<button type="button" onClick={recs.retry}>
									Try again
								</button>
							</p>
						) : null}
					</div>
					<ul ref={rail} className="r1-recs-row" aria-labelledby="r1-recs-title" aria-busy={recs.loading || undefined}>
						{places.map((place, at) => {
							const key = place.pick ? recKey(place.pick.title) : null
							const has = key ? (ties.get(key) ?? NO_WORDS) : NO_WORDS
							// The bar starts with the trait whose column the card stands under, and gives it the longer part.
							const own = place.trait !== null && has.includes(place.trait) ? place.trait : null
							const tied = own ? [own, ...has.filter((trait) => trait !== own)] : has
							// Lit by the trait pointed at (or kept): the ring takes that trait's color.
							const ring = key && word !== null && tied.includes(word) ? inkBy.get(word) : undefined
							return (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
									key={at}
									className="r1-rec"
									style={{ "--r1-ring": ring } as CSSProperties}
									data-r1-at={at}
									{...(place.start ? { "data-r1-start": "" } : {})}
									{...(place.trait ? { "data-r1-under": place.trait } : {})}
									{...(key ? { "data-r1-pick": key } : { "data-r1-open": "", "aria-hidden": true })}
									{...(ring ? { "data-r1-lit": "" } : {})}
									onPointerEnter={(event) => key && event.pointerType === "mouse" && setHot({ word: null, pick: key })}
									onPointerLeave={(event) => event.pointerType === "mouse" && setHot(NO_HOT)}
									onFocus={(event) => key && event.target.matches(":focus-visible") && setHot({ word: null, pick: key })}
									onBlur={() => setHot(NO_HOT)}
								>
									<i aria-hidden className="r1-rec-ghost" />
									{place.pick && key ? (
										<div key={key} className="r1-rec-in" style={{ "--r1-wait": `${waits[at]}ms` } as CSSProperties}>
											<div className="r1-rec-card">
												<SparkPoster title={place.pick.title} sizes={SIZES} maxWidth={GRID_MAX} />
											</div>
											{/* The card's traits, as one thin bar in their colors. */}
											<span className="r1-bars" data-r1-bars={tied.length}>
												{tied.length ? (
													tied.map((trait) => (
														<i
															key={trait}
															aria-hidden
															style={{ background: inkBy.get(trait) }}
															{...(trait === own && tied.length > 1 ? { "data-r1-own": "" } : {})}
															{...(word === trait ? { "data-r1-lit": "" } : {})}
														/>
													))
												) : (
													<i aria-hidden className="r1-bar-bare" />
												)}
												{tied.length ? (
													<span className="sr-only">{tied.map((trait) => labelBy.get(trait) ?? trait).join(", ")}</span>
												) : null}
											</span>
										</div>
									) : null}
								</li>
							)
						})}
					</ul>
				</div>
			</div>
		</section>
	)
}

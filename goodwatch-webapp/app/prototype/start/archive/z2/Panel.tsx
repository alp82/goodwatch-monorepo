// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z2, "Side by side": the taste panel, upright.
// On a wide screen it is the sticky column beside the results (z2.css `.z2-side`); below 1100 px it stands under
// them. Either way it is y1's flow in three parts that look nothing alike, now top to bottom:
// 1. "You loved" (Fan.tsx): the visitor's own posters, small, fanned, an amber heart on each. Keepsakes.
// 2. "Your taste": the kit's round 7 read (always two or three traits), set as the hinge: one column per trait, its
//    hued words large, the sentence's small words over and under them ("You go for / dark", "funny / stories",
//    "about / money and class"). Read across, it is the sentence.
// 3. "Recommended for you": framed cards on one lit tray. Never a heart here, never a percentage: a card keeps its
//    GoodWatch score.
// Between them the flow is drawn (Threads.tsx): a fine curve in each trait's color falls from the fan into the
// trait, and on to every recommendation that has it. Pointing at a trait lights its threads, lifts the loved posters
// that have it and rings its recommendations; pointing at a recommendation lights its threads.
// Empty: the same three parts as dashed places, a small arrow down between each two, one line that says what happens.
// The foot counts to three loved, then becomes the "Keep this taste" card: the traits as a signature, one line, a
// button. Every part has its height from the start, so nothing a tap brings moves the page.
import { ArrowRightIcon, FingerPrintIcon, HeartIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	type RecKey,
	SparkPoster,
	type SparkTitle,
	TASTE_FACTS,
	type TasteRead,
	type TasteTrait,
	type UseTasteRead,
	recKey,
	traitsOf,
} from "~/prototype/start/kit"
import { Fan } from "./Fan"
import { type Hot, Threads, type ThreadsInput } from "./Threads"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, REC_SIZES, RECS_MOST, reducedMotion, useLayout } from "./model"
import type { Ranked, Rec } from "./ranked"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 70
/** How long one that leaves takes to fade where it stood (z2.css `z2-pick-out`). */
const LEAVE_MS = 320

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Rec; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every recommendation with its place, and for a moment the ones that just left. A place is
 * a number the transform is worked out from (z2.css `.z2-pick`), so a new order is a glide, and nothing is measured.
 */
function useRow(ranked: Ranked): Shown[] {
	const [row, setRow] = useState<Shown[]>([])
	useEffect(() => {
		setRow((was) => {
			const staying = new Set(ranked.map((pick) => recKey(pick.title)))
			let turn = 0
			const next: Shown[] = ranked.map((pick, at) => {
				const key = recKey(pick.title)
				const had = was.find((shown) => shown.key === key && !shown.gone)
				return { pick, key, at, gone: false, wait: had ? had.wait : turn++ * STAGGER }
			})
			for (const shown of was) if (!staying.has(shown.key)) next.push(shown.gone ? shown : { ...shown, gone: true })
			return next
		})
	}, [ranked])
	const leaving = row.some((shown) => shown.gone)
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(() => setRow((was) => was.filter((shown) => !shown.gone)), LEAVE_MS)
		return () => window.clearTimeout(timer)
	}, [leaving])
	return row
}

// ---------------------------------------------------------------------------------------------------------
// The read, as the hinge

/** One trait's column: the sentence's small words before it, its own words, and what follows ("stories"). */
export type Segment = { key: string; ink: string; pre: string; word: string; post: string }

/** What follows a trait and belongs to it: its comma or full stop (dropped), and the noun it describes. */
const AFTER = /^([\s,.]*(?:stor(?:y|ies)\b)?[\s,.]*)([\s\S]*)$/
const wordsOnly = (text: string) => text.replace(/[,.]/g, " ").replace(/\s+/g, " ").trim()

/**
 * The sentence cut at its traits: "You go for dark, funny stories about money and class." becomes
 * [You go for / dark] [funny / stories] [about / money and class]. Read across, it says the same.
 */
export function segmentsOf(read: Pick<TasteRead, "traits" | "sentence">): Segment[] {
	const hue = new Map(read.traits.map((trait) => [trait.key, trait.hue]))
	const out: Segment[] = []
	let plain = ""
	for (const part of read.sentence.parts) {
		if (!part.trait || out.some((seg) => seg.key === part.trait)) {
			plain += part.text
			continue
		}
		let pre = plain
		const before = out[out.length - 1]
		if (before) {
			const cut = AFTER.exec(plain)
			before.post = wordsOnly(cut?.[1] ?? "")
			pre = cut?.[2] ?? ""
		}
		out.push({ key: part.trait, ink: hue.get(part.trait) ?? "#e5e7eb", pre: pre.trim(), word: part.text, post: "" })
		plain = ""
	}
	const last = out[out.length - 1]
	if (last) last.post = wordsOnly(plain)
	return out
}

/** The words' sizes, largest first (z2.css `[data-z2-size]`): they are set a size down until they fit their room. */
const SIZES = ["full", "small", "tiny"] as const

function Read({
	taste,
	segments,
	some,
	lit,
	onHot,
}: {
	taste: UseTasteRead
	segments: readonly Segment[]
	/** Something is loved (the read may still be on its way). */
	some: boolean
	/** The traits to light. */
	lit: readonly string[]
	onHot: (word: string | null) => void
}) {
	const says = taste.sentence.text
	const box = useRef<HTMLParagraphElement>(null)
	const was = useRef(new Map<string, { x: number; y: number }>())
	const [fit, setFit] = useState({ says, size: 0 })
	const size = fit.says === says ? fit.size : 0
	// The words re-form: a piece that stays glides to its new place, a new one comes up (transform and opacity).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `says` is what the pieces say
	useLayout(() => {
		const el = box.current
		// Too tall or too wide for their room: a size down, before anything is drawn or moved.
		const room = el?.parentElement
		if (el && room && size < SIZES.length - 1) {
			if (el.offsetHeight > room.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return setFit({ says, size: size + 1 })
			// A trait that breaks over two lines at the full size stands on one at the next, more often than not.
			if (size === 0) {
				const broken = [...el.querySelectorAll<HTMLElement>(".z2-q")].some(
					(word) => word.offsetHeight > Number.parseFloat(getComputedStyle(word).lineHeight) * 1.5,
				)
				if (broken) return setFit({ says, size: 1 })
			}
		}
		const now = new Map<string, { x: number; y: number }>()
		const move = !reducedMotion() && was.current.size > 0
		for (const piece of el?.querySelectorAll<HTMLElement>("[data-z2-line]") ?? []) {
			const id = piece.dataset.z2Line ?? ""
			const at = { x: piece.offsetLeft, y: piece.offsetTop }
			now.set(id, at)
			if (!move || typeof piece.animate !== "function") continue
			const before = was.current.get(id)
			if (before && (before.x !== at.x || before.y !== at.y))
				piece.animate([{ transform: `translate(${before.x - at.x}px, ${before.y - at.y}px)` }, { transform: "none" }], {
					duration: 460,
					easing: "cubic-bezier(0.3, 0.75, 0.2, 1)",
				})
			else if (!before)
				piece.animate(
					[
						{ opacity: 0, transform: "translateY(8px)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 380, delay: 90, fill: "backwards", easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
				)
		}
		was.current = now
	}, [says, size])

	return (
		<div className="z2-read" aria-live="polite" data-z2-read={segments.length}>
			{segments.length ? (
				<p
					ref={box}
					className="z2-read-text"
					data-z2-size={SIZES[size]}
					style={{ "--z2-tn": segments.length } as CSSProperties}
				>
					{segments.map((seg, k) => (
						<span key={seg.key} className="z2-trait" style={{ "--z2-c": k + 1 } as CSSProperties}>
							{seg.pre ? (
								<span className="z2-cell z2-pre" data-z2-cell={seg.key} data-z2-part="pre" data-z2-line={`${seg.key}:pre:${seg.pre}`}>
									{seg.pre}{" "}
								</span>
							) : null}
							{/* A trait can be pointed at and tabbed to: it lights its threads and its recommendations. */}
							<span className="z2-cell z2-main" data-z2-cell={seg.key} data-z2-part="word" data-z2-line={`${seg.key}:word`}>
								<b
									className="z2-q font-display"
									style={{ color: seg.ink }}
									// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the trait is tied to
									tabIndex={0}
									data-z2-q={seg.key}
									{...(lit.includes(seg.key) ? { "data-z2-lit": "" } : {})}
									onPointerEnter={(event) => event.pointerType === "mouse" && onHot(seg.key)}
									onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
									onFocus={() => onHot(seg.key)}
									onBlur={() => onHot(null)}
								>
									{seg.word}
								</b>
								{seg.post ? <span className="z2-post"> {seg.post}</span> : null}
							</span>
						</span>
					))}
				</p>
			) : some ? (
				// A loved title whose facts are still on their way (or that the snapshot doesn't know).
				<div aria-hidden className="z2-read-ghosts" data-z2-wait="">
					<i />
					<i />
				</div>
			) : (
				<>
					<div aria-hidden className="z2-read-ghosts">
						<i />
						<i />
						<i />
					</div>
					<p className="z2-read-hint">Tap a title you loved and your taste reads here.</p>
				</>
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------
// Between the parts, and the foot

/** Empty: a small dashed arrow down to the next part. Loved: the threads run here. */
function Between({ which }: { which: 1 | 2 }) {
	return (
		<i aria-hidden className={`z2-link z2-link-${which}`}>
			<svg className="z2-arrow" viewBox="0 0 16 26" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
				<path d="M8 2V19" strokeDasharray="3 4.5" />
				<path d="M3 17.5 8 23.5 13 17.5" />
			</svg>
		</i>
	)
}

/**
 * "Keep this taste": the sign-up moment, its own thing. The traits stand on it like a signature, in their colors,
 * over one hand-drawn stroke of the same colors; one line; one real button (the site's light pill: the dice stays
 * the page's one amber fill).
 */
function KeepCard({ traits }: { traits: readonly TasteTrait[] }) {
	const inks = traits.map((trait) => trait.hue)
	const stroke = inks.length > 1 ? `linear-gradient(90deg, ${inks.join(", ")})` : (inks[0] ?? "#fbbf24")
	const long = traits.reduce((sum, trait) => sum + trait.label.length, 0) > 30
	return (
		<Link to="/sign-up" discover="none" className="z2-sign" data-z2-foot="nudge" aria-label="Keep this taste: create a free account">
			<i aria-hidden className="z2-sign-light" />
			<span className="z2-sign-top">
				<span className="z2-sign-kicker">
					<FingerPrintIcon aria-hidden />
					Your taste so far
				</span>
				<span className="z2-sign-words font-display" {...(long ? { "data-z2-long": "" } : {})}>
					{traits.length ? (
						traits.map((trait, i) => (
							<span key={trait.key}>
								{i ? <i aria-hidden>·</i> : null}
								<b style={{ color: trait.hue }}>{trait.label}</b>
							</span>
						))
					) : (
						<b>All yours</b>
					)}
					<i aria-hidden className="z2-sign-stroke" style={{ background: stroke }} />
				</span>
			</span>
			<span className="z2-sign-row">
				<span className="z2-sign-line">
					<span className="z2-sign-long">A free account remembers what you love and keeps these coming.</span>
					<span className="z2-sign-short">A free account remembers what you love.</span>
				</span>
				<span className="z2-sign-cta">
					Keep this taste
					<ArrowRightIcon aria-hidden />
				</span>
			</span>
		</Link>
	)
}

/** The foot: the count to three, then the card. One height either way. */
function Foot({ count, recs, traits }: { count: number; recs: RankedRecs; traits: readonly TasteTrait[] }) {
	if (recs.failed)
		return (
			<p className="z2-foot-line" data-z2-foot="failed">
				<span>Couldn’t read your recommendations just now.</span>
				<button type="button" className="z2-foot-retry" onClick={recs.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH) return <KeepCard traits={traits} />
	const left = LOVED_ENOUGH - count
	return (
		<p className="z2-foot-line" data-z2-foot="count">
			<span className="z2-hearts" aria-hidden>
				{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
					// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
					i < count ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
				)}
			</span>
			<span>
				{count === 0
					? "Three you loved make a taste worth keeping."
					: `${left === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`}
			</span>
		</p>
	)
}

const NO_HOT: Hot = { word: null, at: null }
const NO_WORDS: readonly string[] = []

export function TastePanel({
	loved,
	taste,
	recs,
	count,
	row,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: UseTasteRead
	recs: RankedRecs
	/** How many recommendations stand at this width; null until the browser says (z2.css then shows what fits). */
	count: number | null
	/** The recommendations are a row with every card in sight (a rail on a phone); null until the browser says. */
	row: boolean | null
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? RECS_MOST
	const flow = useRef<HTMLDivElement>(null)
	const version = taste.version
	// The read's own parts stay the same objects until the read changes (the hook's wrapper moves with every fact).
	const { traits, sentence } = taste
	const read = useMemo(() => ({ traits, sentence }), [traits, sentence])

	const segments = useMemo(() => segmentsOf(read), [read])
	const words = useMemo(() => segments.map((seg) => ({ key: seg.key, ink: seg.ink })), [segments])
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	// Which trait each recommendation is tied to (the one it stands out for; ties.ts), and every trait it has.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(() => tiesOf(recs.ranked, read, TASTE_FACTS), [recs.ranked, read, version])
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const hasBy = useMemo(
		() => new Map(recs.ranked.map((pick) => [recKey(pick.title), traitsOf(read, TASTE_FACTS, recKey(pick.title))])),
		[recs.ranked, read, version],
	)
	// In a row the cards stand under the traits they are tied to, in the traits' order, so the threads hardly cross
	// (within a trait the ranking's order holds). A rail keeps the ranking's order.
	const ranked = useMemo(() => {
		if (row === false) return recs.ranked
		const order = words.map((word) => word.key)
		const under = (pick: Rec) => {
			const tied = ties.get(recKey(pick.title)) ?? []
			return tied.length ? tied.reduce((sum, key) => sum + order.indexOf(key), 0) / tied.length : order.length
		}
		const sorted = recs.ranked.map((pick, at) => ({ pick, at, under: under(pick) })).sort((a, b) => a.under - b.under || a.at - b.at)
		return sorted.every((item, at) => item.at === at) ? recs.ranked : sorted.map((item) => item.pick)
	}, [recs.ranked, ties, words, row])
	const shown = useRow(ranked)
	const filled = ranked.length

	// What is pointed at: a trait, or a recommendation's place.
	const [hot, setHot] = useState<Hot>(NO_HOT)
	const hotRec = hot.at === null ? null : (ranked[hot.at] ?? null)
	const hotTies = hotRec ? (ties.get(recKey(hotRec.title)) ?? null) : null
	const litWords = hot.word !== null ? [hot.word] : (hotTies ?? NO_WORDS)
	const hotTrait = hot.word !== null ? read.traits.find((trait) => trait.key === hot.word) : undefined
	const litFan = useMemo(() => (hotTrait ? { keys: hotTrait.titles, ink: hotTrait.hue } : null), [hotTrait])

	const lovedKey = loved.map(recKey).join(",")
	const input = useMemo<ThreadsInput>(
		() => ({
			words,
			ties: Array.from({ length: places }, (_, at) => (ranked[at] ? (ties.get(recKey(ranked[at].title)) ?? []) : null)),
			fan: loved.length,
			drops: row === false,
		}),
		[words, ties, ranked, places, loved.length, row],
	)
	const signature = `${lovedKey}|${read.sentence.text}|${input.drops}|${input.ties.map((tied) => (tied ? tied.join("+") : "-")).join(",")}`
	const settled = !taste.reading && !recs.loading

	return (
		<section
			className="z2-picks"
			aria-label="What you loved, your taste, and your recommendations"
			data-z2-panel={loved.length ? "loved" : "empty"}
		>
			<div className="z2-panel">
				<div ref={flow} className="z2-flow">
					{row !== null && <Threads root={flow} input={input} signature={signature} settled={settled} hot={hot} />}

					<div className="z2-zone z2-zone-fan">
						<h2 className="z2-zone-title">
							<HeartIcon aria-hidden className="z2-zone-heart" />
							You loved
						</h2>
						<Fan loved={loved} lit={litFan} onRemove={onRemove} />
					</div>

					<Between which={1} />

					<div className="z2-zone z2-zone-read" data-z2-taste-part="">
						<h2 className="z2-zone-title z2-read-title">
							<FingerPrintIcon aria-hidden />
							<span>Your taste</span>
						</h2>
						<Read
							taste={taste}
							segments={segments}
							some={loved.length > 0}
							lit={litWords}
							onHot={(word) => setHot(word ? { word, at: null } : NO_HOT)}
						/>
					</div>

					<Between which={2} />

					<div className="z2-zone z2-zone-recs" data-z2-rim="">
						<h2 id="z2-recs-title" className="z2-zone-title">
							<SparklesIcon aria-hidden />
							Recommended for you
						</h2>
						<div className="z2-rail">
							<div
								className="z2-track"
								data-z2-recs={filled}
								{...(count === null ? { "data-z2-base": "" } : {})}
								{...(recs.loading ? { "data-z2-busy": "" } : {})}
							>
								<ul className="z2-ghosts" aria-hidden data-z2-slots="">
									{Array.from({ length: places }, (_, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
										<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
									))}
								</ul>
								<ul className="z2-places" aria-labelledby="z2-recs-title" aria-busy={recs.loading || undefined}>
									{/* Always in the same order in the page, whatever the row's order: a card that moves is never
									    taken out and put back, so its glide is never cut short. */}
									{[...shown]
										.sort((a, b) => a.key.localeCompare(b.key))
										.map(({ pick, key, at, gone, wait }) => {
											const tied = ties.get(key as RecKey) ?? NO_WORDS
											// Lit by the trait pointed at, when it has that trait: the ring takes the trait's color.
											const ring =
												!gone && hot.word !== null && (hasBy.get(key as RecKey) ?? NO_WORDS).includes(hot.word)
													? inkBy.get(hot.word)
													: undefined
											return (
												<li
													key={key}
													className="z2-pick"
													style={{ "--i": at, "--z2-wait": `${wait}ms`, "--z2-ring": ring } as CSSProperties}
													aria-hidden={gone || undefined}
													data-z2-pick={gone ? undefined : key}
													data-z2-at={gone ? undefined : at}
													{...(gone ? { "data-gone": "" } : {})}
													{...(ring ? { "data-z2-lit": "" } : {})}
													onPointerEnter={(event) => !gone && event.pointerType === "mouse" && setHot({ word: null, at })}
													onPointerLeave={(event) => event.pointerType === "mouse" && setHot(NO_HOT)}
													onFocus={() => !gone && setHot({ word: null, at })}
													onBlur={() => setHot(NO_HOT)}
												>
													<div className="z2-pick-in">
														<div className="z2-frame">
															<SparkPoster
																title={pick.title}
																sizes={REC_SIZES}
																maxWidth={GRID_MAX}
																actions={gone ? false : undefined}
															/>
														</div>
														{/* A rail: the card's traits as dots of their colors (a row draws them as threads). */}
														<span className="z2-dots" aria-hidden>
															{tied.map((word) => (
																<i
																	key={word}
																	style={{ background: inkBy.get(word) }}
																	{...(hot.word === word ? { "data-z2-lit": "" } : {})}
																/>
															))}
														</span>
													</div>
												</li>
											)
										})}
								</ul>
							</div>
						</div>
					</div>
				</div>
				<div className="z2-panel-foot" aria-live="polite">
					<Foot count={loved.length} recs={recs} traits={read.traits} />
				</div>
			</div>
		</section>
	)
}

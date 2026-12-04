// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z4, "Taste dock": the panel under a
// guest's results. y1's flow in three parts that look nothing alike, lower and tighter:
// 1. "You loved" (Fan.tsx): the visitor's own posters, small, fanned, an amber heart on each. Keepsakes.
// 2. "Your taste": the kit's round 7 read (two or three diverse traits, always), each trait's words large in its own
//    color at the end of a line of the sentence, the plain words small in front of them.
// 3. "Recommended for you": cards a step smaller than a result, upright, each in a frame, on one lit surface, the
//    GoodWatch score on every one (no match percentages). Never a heart here.
// Between them the flow is drawn (Threads.tsx, on a wide screen): a fine thread in each trait's color runs out of the
// fan into the trait's line and on to the recommendations that have that trait themselves, pinned to their feet.
// The threads are the why: no text under a card. Pointing at a trait lights its thread, lifts the loved posters it
// is said of and its recommendations into a ring of its color; pointing at a recommendation lights its traits.
// Below 1280 px the fan and the sentence share a row over the cards (a rail on a phone); every line of the sentence
// starts with a bead in its trait's color, and each card carries its traits as dots of those colors.
// The row's last place is the card that keeps the taste (Keep): a dashed card that counts to three loved, then a
// membership card with the visitor's own posters and traits on it and the way to an account. The place is there from
// the start, so nothing moves when it turns. The panel has no foot any more.
// Variant z4: this is the full view. While it is under the screen's foot (or scrolled away), the dock at the foot of
// the screen (Dock.tsx) holds the same three parts in small; the dock steps back the moment this panel is in sight.
import { FingerPrintIcon, HeartIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, useEffect, useMemo, useRef, useState } from "react"
import {
	type RecKey,
	SparkPoster,
	type SparkTitle,
	TASTE_FACTS,
	type TastePart,
	recKey,
	useTasteFactsVersion,
} from "~/prototype/start/kit"
import { Fan } from "./Fan"
import { MiniFan } from "./MiniFan"
import { type Hot, Threads, type ThreadsInput } from "./Threads"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, GUEST_LAYOUT, RECS_MOST, reducedMotion, useLayout } from "./model"
import type { Ranked, Rec } from "./ranked"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import { type Taste, type Word, wordsOf } from "./useTaste"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 70
/** How long one that leaves takes to fade where it stood (z4.css `z4-pick-out`). */
const LEAVE_MS = 320

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Rec; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every recommendation with its place, and for a moment the ones that just left. A place is
 * a number the transform is worked out from (z4.css `.z4-pick`), so a new order is a glide, and nothing is measured.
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

/**
 * A line of the read: the plain words that lead in, then a trait's own words with the comma or the full stop that
 * follows them; or (no `key`) the plain words the sentence ends on.
 */
type ReadLine = { id: string; lead: string; text: string; key?: string; tail: string }

/** The sentence, a trait to a line: "You go for witty / stories about politics, / with something to say about society." */
export function linesOf(parts: readonly TastePart[]): ReadLine[] {
	const out: ReadLine[] = []
	let lead = ""
	for (const part of parts) {
		if (part.trait) {
			out.push({ id: `w:${part.trait}`, lead: lead.trim(), text: part.text, key: part.trait, tail: "" })
			lead = ""
			continue
		}
		let text = part.text
		const last = out[out.length - 1]
		if (last?.key && !lead) {
			const mark = /^[,.]+/.exec(text)
			if (mark) {
				last.tail = mark[0]
				text = text.slice(mark[0].length)
			}
		}
		lead += text
	}
	if (lead.trim()) out.push({ id: `p:${out.length}`, lead: "", text: lead.trim(), tail: "" })
	return out
}

/** The sentence's sizes, largest first (z4.css `[data-z4-size]`): it is set a size down until it fits its room. */
const SIZES = ["full", "small", "tiny"] as const

function Read({
	taste,
	words,
	some,
	lit,
	onHot,
}: {
	taste: Taste
	/** The read's traits, in the sentence's order, each in its color. */
	words: readonly Word[]
	/** Something is loved (the read may still be on its way). */
	some: boolean
	/** The traits to light. */
	lit: readonly string[]
	onHot: (word: string | null) => void
}) {
	const read = taste.read.sentence.text
	const lines = useMemo(() => linesOf(taste.read.sentence.parts), [taste.read])
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	const box = useRef<HTMLParagraphElement>(null)
	const was = useRef(new Map<string, { x: number; y: number }>())
	const [fit, setFit] = useState({ read, size: 0 })
	const size = fit.read === read ? fit.size : 0
	// The sentence re-forms: a line that stays glides to its new place, a new one comes up (transform and opacity).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `read` is what the lines say
	useLayout(() => {
		const el = box.current
		// Too tall for its room: a size down, before anything is drawn or moved.
		const room = el?.parentElement
		if (el && room && size < SIZES.length - 1) {
			const style = getComputedStyle(room)
			const free = room.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom)
			if (el.offsetHeight > free + 1) return setFit({ read, size: size + 1 })
		}
		const now = new Map<string, { x: number; y: number }>()
		const move = !reducedMotion() && was.current.size > 0
		for (const line of el?.querySelectorAll<HTMLElement>("[data-z4-line]") ?? []) {
			const id = line.dataset.z4Line ?? ""
			const at = { x: line.offsetLeft, y: line.offsetTop }
			now.set(id, at)
			if (!move || typeof line.animate !== "function") continue
			const before = was.current.get(id)
			if (before && (before.x !== at.x || before.y !== at.y))
				line.animate([{ transform: `translate(${before.x - at.x}px, ${before.y - at.y}px)` }, { transform: "none" }], {
					duration: 460,
					easing: "cubic-bezier(0.3, 0.75, 0.2, 1)",
				})
			else if (!before)
				line.animate(
					[
						{ opacity: 0, transform: "translateY(10px)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 380, delay: 90, fill: "backwards", easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
				)
		}
		was.current = now
	}, [read, size])

	return (
		<div className="z4-read" aria-live="polite" data-z4-read={taste.read.state}>
			{read ? (
				<p ref={box} className="z4-read-text" data-z4-size={SIZES[size]}>
					{lines.map((line) => (
						<Fragment key={line.id}>
							{line.key ? (
								<span
									className="z4-ln z4-ln-word"
									style={{ "--z4-ink": inkBy.get(line.key) } as CSSProperties}
									data-z4-line={line.id}
									data-z4-word={line.key}
								>
									{line.lead ? `${line.lead} ` : null}
									{/* A trait can be pointed at and tabbed to: it lights its thread and its recommendations. */}
									<b
										className="z4-q font-display"
										style={{ color: inkBy.get(line.key) }}
										// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the trait is tied to
										tabIndex={0}
										data-z4-q={line.key}
										{...(line.text.length <= 18 ? { "data-z4-whole": "" } : {})}
										{...(lit.includes(line.key) ? { "data-z4-lit": "" } : {})}
										onPointerEnter={(event) => event.pointerType === "mouse" && onHot(line.key ?? null)}
										onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
										onFocus={() => onHot(line.key ?? null)}
										onBlur={() => onHot(null)}
									>
										{line.text}
									</b>
									{line.tail ? <i>{line.tail}</i> : null}
								</span>
							) : (
								<span className="z4-ln" data-z4-line={line.id}>
									{line.text}
								</span>
							)}{" "}
						</Fragment>
					))}
				</p>
			) : some ? (
				// A loved title whose facts are still on their way (or that the snapshot doesn't know).
				<div aria-hidden className="z4-read-ghosts">
					<i />
				</div>
			) : (
				<>
					<div aria-hidden className="z4-read-ghosts">
						<i />
						<i />
						<i />
					</div>
					<p className="z4-read-hint">
						Tap a title you loved. What you love about it reads here, and brings your recommendations.
					</p>
				</>
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------
// Between the parts

/** Nothing loved yet: a dashed arrow to the next part. (Loved: the threads on a wide screen; below, the beads before
    the sentence's lines and the dots under the cards, in the traits' colors.) */
function Between({ which }: { which: 1 | 2 }) {
	return (
		<i aria-hidden className={`z4-link z4-link-${which}`}>
			<svg className="z4-arrow" viewBox="0 0 56 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
				<path d="M4 16C17 5 36 5 49 11.5" strokeDasharray="4 5" />
				<path d="M42.5 6 50.5 12 41.5 15.5" />
			</svg>
		</i>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The card that keeps the taste

export const countLine = (count: number) =>
	count === 0
		? "Three you loved make a taste worth keeping."
		: `${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`

export function Hearts({ count }: { count: number }) {
	return (
		<span className="z4-hearts" aria-hidden>
			{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
				// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
				i < count ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
			)}
		</span>
	)
}

/**
 * The row's last place. Until three are loved: a dashed card that counts the hearts. Then the membership card: the
 * visitor's own loved posters and their traits on it, "Keep this taste", one line, and the button. `fill`: its
 * button is the view's one amber fill (the dice is out of sight); else it is the strong outline.
 */
function Keep({
	loved,
	words,
	fill,
}: {
	loved: readonly SparkTitle[]
	words: readonly Word[]
	fill: boolean
}) {
	if (loved.length < LOVED_ENOUGH)
		return (
			<div className="z4-pass z4-pass-wait" data-z4-keep-card="wait">
				<Hearts count={loved.length} />
				<p>{countLine(loved.length)}</p>
			</div>
		)
	return (
		<Link to="/sign-up" discover="none" className="z4-pass z4-pass-ready" data-z4-keep-card="ready">
			<span className="z4-pass-top">
				<MiniFan loved={loved} className="z4-pass-fan" />
				<span className="z4-pass-words">
					{words.map((word) => (
						<b key={word.key} style={{ color: word.ink }}>
							{word.label}
						</b>
					))}
				</span>
			</span>
			<span className="z4-pass-title font-display">Keep this taste</span>
			<span className="z4-pass-line">A free account remembers what you love.</span>
			<span className="z4-pass-btn" {...(fill ? { "data-z4-fill": "" } : {})}>
				Create account
				<span aria-hidden>→</span>
			</span>
		</Link>
	)
}

/** A phone: the same, as one slim line under the rail (the card is the rail's last, a few swipes away). */
function KeepLine({ count }: { count: number }) {
	if (count < LOVED_ENOUGH)
		return (
			<p className="z4-keepline" data-z4-keep-line="wait">
				<Hearts count={count} />
				<span>{countLine(count)}</span>
			</p>
		)
	return (
		<Link to="/sign-up" discover="none" className="z4-keepline z4-keepline-ready" data-z4-keep-line="ready">
			<HeartIcon aria-hidden className="z4-keepline-heart" />
			<span>
				<b>Keep this taste</b> with a free account
			</span>
			<span className="z4-keepline-go">
				Sign up <span aria-hidden>→</span>
			</span>
		</Link>
	)
}

const NO_HOT: Hot = { word: null, at: null }
const NO_WORDS: readonly string[] = []

export function TastePanel({
	loved,
	taste,
	recs,
	count,
	wide,
	fill,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	/** How many recommendations stand at this width; null until the browser says (z4.css then shows what fits). */
	count: number | null
	/** The wide flow: the three parts side by side, the threads drawn. */
	wide: boolean
	/** The keep card's button is the view's amber fill (the dice is out of sight). */
	fill: boolean
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? RECS_MOST
	const ranked = recs.ranked
	const row = useRow(ranked)
	const filled = ranked.length
	const flow = useRef<HTMLDivElement>(null)
	const version = useTasteFactsVersion()

	// The read's traits, in the sentence's order, each in its color.
	const words = useMemo(() => wordsOf(taste.read), [taste.read])
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	// Which traits each recommendation is tied to (two at most: the ones it stands out for).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(
		() =>
			tiesOf(
				ranked,
				words.map((word) => word.key),
				TASTE_FACTS,
			),
		[ranked, words, version],
	)
	const lovedKey = loved.map(recKey).join(",")

	// What is pointed at: a trait, or a recommendation's place.
	const [hot, setHot] = useState<Hot>(NO_HOT)
	const hotRec = hot.at === null ? null : (ranked[hot.at] ?? null)
	const hotTies = hotRec ? (ties.get(recKey(hotRec.title)) ?? null) : null
	const litWords = hot.word !== null ? [hot.word] : (hotTies ?? NO_WORDS)
	// The loved posters the trait that is pointed at is said of.
	const litLoved = useMemo(() => {
		const word = hot.word === null ? null : words.find((w) => w.key === hot.word)
		return word ? new Set<RecKey>(word.titles) : null
	}, [hot.word, words])

	const input = useMemo<ThreadsInput>(
		() => ({
			words,
			ties: Array.from({ length: places }, (_, at) => (ranked[at] ? (ties.get(recKey(ranked[at].title)) ?? []) : null)),
			fan: loved.length,
		}),
		[words, ties, ranked, places, loved.length],
	)
	const signature = `${lovedKey}|${taste.read.sentence.text}|${words.map((word) => word.key).join(",")}|${input.ties.map((tied) => (tied ? tied.join("+") : "-")).join(",")}`
	const settled = !taste.reading && !recs.loading
	return (
		<section
			id="z4-panel"
			className="z4-wrap z4-picks"
			aria-label="What you loved, your taste, and your recommendations"
			// "Open full view" (the dock) brings the focus here.
			tabIndex={-1}
			data-z4-panel={loved.length ? "loved" : "empty"}
		>
			<div className="z4-panel">
				<div ref={flow} className="z4-flow">
					<i aria-hidden className="z4-surface" />
					{wide && <Threads root={flow} input={input} signature={signature} settled={settled} hot={hot} />}

					<div className="z4-zone z4-zone-fan">
						<h2 className="z4-zone-title">
							<HeartIcon aria-hidden className="z4-zone-heart" />
							You loved
						</h2>
						<Fan loved={loved} lit={litLoved} onRemove={onRemove} />
					</div>

					<Between which={1} />

					<div className="z4-zone z4-zone-read" data-z4-taste="">
						<h2 className="z4-zone-title">
							<FingerPrintIcon aria-hidden />
							Your taste
						</h2>
						<Read
							taste={taste}
							words={words}
							some={loved.length > 0}
							lit={litWords}
							onHot={(word) => setHot(word ? { word, at: null } : NO_HOT)}
						/>
					</div>

					<Between which={2} />

					<div className="z4-zone z4-zone-recs">
						<div className="z4-recs-head">
							<h2 id="z4-recs-title" className="z4-zone-title">
								<SparklesIcon aria-hidden />
								Recommended for you
							</h2>
							{recs.failed ? (
								<p className="z4-recs-failed" aria-live="polite">
									Couldn’t read them just now.
									<button type="button" className="z4-foot-retry" onClick={recs.retry}>
										Try again
									</button>
								</p>
							) : null}
						</div>
						<div className="z4-rail">
							<div
								className="z4-track"
								data-z4-recs={filled}
								{...(count === null ? { "data-z4-base": "" } : {})}
								{...(recs.loading ? { "data-z4-busy": "" } : {})}
							>
								<div className="z4-row">
									<ul className="z4-ghosts" aria-hidden data-z4-slots="">
										{Array.from({ length: places }, (_, i) => (
											// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
											<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
										))}
									</ul>
									<ul className="z4-places" aria-labelledby="z4-recs-title" aria-busy={recs.loading || undefined}>
										{/* Always in the same order in the page, whatever the row's order: a card that moves is never
										    taken out and put back, so its glide is never cut short. */}
										{[...row]
											.sort((a, b) => a.key.localeCompare(b.key))
											.map(({ pick, key, at, gone, wait }) => {
												const tied = ties.get(key as RecKey) ?? NO_WORDS
												// Lit by the trait pointed at: the ring takes that trait's color.
												const ring = !gone && hot.word !== null && tied.includes(hot.word) ? inkBy.get(hot.word) : undefined
												return (
													<li
														key={key}
														className="z4-pick"
														style={{ "--i": at, "--z4-wait": `${wait}ms`, "--z4-ring": ring } as CSSProperties}
														aria-hidden={gone || undefined}
														data-z4-pick={gone ? undefined : key}
														data-z4-at={gone ? undefined : at}
														{...(gone ? { "data-gone": "" } : {})}
														{...(ring ? { "data-z4-lit": "" } : {})}
														onPointerEnter={(event) => !gone && event.pointerType === "mouse" && setHot({ word: null, at })}
														onPointerLeave={(event) => event.pointerType === "mouse" && setHot(NO_HOT)}
														onFocus={() => !gone && setHot({ word: null, at })}
														onBlur={() => setHot(NO_HOT)}
													>
														<div className="z4-pick-in">
															<div className="z4-frame">
																<SparkPoster
																	title={pick.title}
																	sizes={GUEST_LAYOUT.sizes}
																	maxWidth={GRID_MAX}
																	actions={gone ? false : undefined}
																/>
															</div>
															{/* A narrow screen: the card's traits as dots of their colors (a wide one draws the threads). */}
															<span className="z4-dots" aria-hidden>
																{tied.length ? (
																	tied.map((word) => (
																		<i
																			key={word}
																			style={{ background: inkBy.get(word) }}
																			{...(hot.word === word ? { "data-z4-lit": "" } : {})}
																		/>
																	))
																) : (
																	<i className="z4-dot-bare" />
																)}
															</span>
														</div>
													</li>
												)
											})}
									</ul>
								</div>
								<Keep key={loved.length >= LOVED_ENOUGH ? "ready" : "wait"} loved={loved} words={words} fill={fill} />
							</div>
						</div>
					</div>
				</div>
				<div className="z4-panel-foot" aria-live="polite">
					<KeepLine count={loved.length} />
				</div>
			</div>
		</section>
	)
}

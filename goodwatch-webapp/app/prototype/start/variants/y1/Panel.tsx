// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y1, "Loved, taste, for you": the panel under a
// guest's results. One flow in three parts that look nothing alike, so where a poster stands and what shape it has
// says what it is:
// 1. "You loved" (Fan.tsx): the visitor's own posters, small, fanned, an amber heart on each. Keepsakes.
// 2. "Your taste": variant y's read (taste.ts, its rules and words unchanged), set large as the hinge of the panel.
//    Each of its hued words stands on a line of its own.
// 3. "Recommended for you": full-size cards, upright, each in a frame, on one lit surface, the match pill on every
//    one. Never a heart here.
// Between them the flow is drawn (Threads.tsx, on a wide screen): a fine line in each word's color runs out of the
// fan into the word and on to the recommendations that have that quality. The lines are the why: no text under a
// card. Pointing at a word lights its line and lifts its recommendations into a ring of its color; pointing at a
// recommendation lights its words. Nothing else is ever dimmed.
// Below 1024 px the flow stands upright (fan, sentence, row or rail), the lines become short stubs in the words'
// colors between the parts, and each card carries its words as dots of those colors.
// Empty: the same three parts as dashed places, an arrow between each two, one line that says what happens.
// The foot counts to three loved, then holds today's sign-up nudge. Nothing here changes the panel's height.
import { FingerPrintIcon, HeartIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, SparkPoster, type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { Fan } from "./Fan"
import { type Hot, Threads, type ThreadsInput } from "./Threads"
import { FACTS, useFactsVersion } from "./facts"
import { inkOf } from "./hues"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, GUEST_LAYOUT, RECS_MOST, reducedMotion, useLayout } from "./model"
import type { Ranked, Rec } from "./ranked"
import { type Piece, textOf, withinRead } from "./taste"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"
import type { Taste } from "./useTaste"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 70
/** How long one that leaves takes to fade where it stood (y1.css `y1-pick-out`). */
const LEAVE_MS = 320
/** The line of the taste a recommendation sits on when it has none of the read's qualities: the pale one. */
const BARE = "rgb(203 213 225)"

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Rec; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every recommendation with its place, and for a moment the ones that just left. A place is
 * a number the transform is worked out from (y1.css `.y1-pick`), so a new order is a glide, and nothing is measured.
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

/** A line of the read: plain words, or one of the taste's words with the comma or the full stop that follows it. */
type ReadLine = { id: string; text: string; key?: string; tail?: string }

/** The sentence, a hued word to a line: "You go for / dreamlike, / darkly funny, / offbeat / stories." */
function linesOf(pieces: readonly Piece[]): ReadLine[] {
	const out: ReadLine[] = []
	// The sentence's plain stretches, whole ("One title in. So far: " and "a " are one).
	const joined: Piece[] = []
	for (const piece of pieces) {
		const last = joined[joined.length - 1]
		if (!piece.key && last && !last.key) last.text += piece.text
		else joined.push({ ...piece })
	}
	for (const piece of joined) {
		if (piece.key) {
			out.push({ id: `w:${piece.key}`, text: piece.text, key: piece.key, tail: "" })
			continue
		}
		let text = piece.text
		const last = out[out.length - 1]
		if (last?.key) {
			const mark = /^[,.]+/.exec(text)
			if (mark) {
				last.tail = mark[0]
				text = text.slice(mark[0].length)
			}
		}
		text = text.trim()
		if (text) out.push({ id: `p:${out.length}:${text}`, text })
	}
	return out
}

/** The sentence's sizes, largest first (y1.css `[data-y1-size]`): it is set a size down until it fits its room. */
const SIZES = ["full", "small", "tiny"] as const

function Read({
	taste,
	some,
	inks,
	lit,
	onHot,
}: {
	taste: Taste
	/** The words' colors, in the sentence's order: a narrow screen's strands down to the recommendations. */
	inks: readonly string[]
	/** Something is loved (the read may still be on its way). */
	some: boolean
	/** The words to light. */
	lit: readonly string[]
	onHot: (word: string | null) => void
}) {
	const read = textOf(taste.read)
	const lines = useMemo(() => linesOf(taste.read), [taste.read])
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
		for (const line of el?.querySelectorAll<HTMLElement>("[data-y1-line]") ?? []) {
			const id = line.dataset.y1Line ?? ""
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
		<div className="y1-read" aria-live="polite" data-y1-read={taste.learned.reach}>
			{read ? (
				<>
				<p ref={box} className="y1-read-text" data-y1-size={SIZES[size]}>
					{lines.map((line) => (
						<Fragment key={line.id}>
							{line.key ? (
							<span className="y1-ln y1-ln-word" data-y1-line={line.id} data-y1-word={line.key}>
								{/* A word can be pointed at and tabbed to: it lights its line and its recommendations. */}
								<b
									className="y1-q font-display"
									style={{ color: inkOf(line.key, line.text) }}
									// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the word is tied to
									tabIndex={0}
									data-y1-q={line.key}
									{...(lit.includes(line.key) ? { "data-y1-lit": "" } : {})}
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
							<span className="y1-ln" data-y1-line={line.id}>
								{line.text}
							</span>
							)}{" "}
						</Fragment>
					))}
				</p>
				<span aria-hidden className="y1-drop">
					{inks.map((ink, k) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a strand per word, in the sentence's order
						<i key={k} style={{ color: ink }} />
					))}
				</span>
				</>
			) : some ? (
				// A loved title whose facts are still on their way (or that the snapshot doesn't know).
				<div aria-hidden className="y1-read-ghosts">
					<i />
				</div>
			) : (
				<>
					<div aria-hidden className="y1-read-ghosts">
						<i />
						<i />
						<i />
					</div>
					<p className="y1-read-hint">
						Tap a title you loved. What you love about it reads here, and brings your recommendations.
					</p>
				</>
			)}
		</div>
	)
}

// ---------------------------------------------------------------------------------------------------------
// Between the parts

/** Empty: a dashed arrow to the next part. Loved, on a narrow screen: the threads in small, a strand per word. */
function Between({ which, inks }: { which: 1 | 2; inks: readonly string[] }) {
	return (
		<i aria-hidden className={`y1-link y1-link-${which}`}>
			<svg className="y1-arrow" viewBox="0 0 56 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
				<path d="M4 16C17 5 36 5 49 11.5" strokeDasharray="4 5" />
				<path d="M42.5 6 50.5 12 41.5 15.5" />
			</svg>
			<svg className="y1-stub" viewBox="0 0 28 28" fill="none" strokeWidth="1.25" strokeLinecap="round">
				{inks.map((ink, k) => {
					const at = 14 - (k - (inks.length - 1) / 2) * 7
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: a strand per word, in the sentence's order
						<g key={k}>
							<path d={`M3 ${at}H21`} stroke={ink} strokeOpacity={0.6} />
							<circle cx={24} cy={at} r={2.25} fill={ink} />
						</g>
					)
				})}
			</svg>
		</i>
	)
}

/** The foot: the count to three, then the nudge. One height either way. */
function Foot({ count, recs }: { count: number; recs: RankedRecs }) {
	if (recs.failed)
		return (
			<p className="y1-foot-line" data-y1-foot="failed">
				Couldn’t read your recommendations just now.
				<button type="button" className="y1-foot-retry" onClick={recs.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save y1-save" data-y1-foot="nudge">
				<div>
					<h3>
						<span className="y1-save-long">An account keeps this taste</span>
						<span className="y1-save-short">Keep this taste</span>
					</h3>
					<p>Sign up and GoodWatch remembers what you love, and keeps the recommendations coming.</p>
				</div>
				<span className="y1-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="y1-foot-line" data-y1-foot="count">
			<span className="y1-hearts" aria-hidden>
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
	wide,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	/** How many recommendations stand at this width; null until the browser says (y1.css then shows what fits). */
	count: number | null
	/** The wide flow: the three parts side by side, the threads drawn. */
	wide: boolean
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? RECS_MOST
	const ranked = recs.ranked
	const row = useRow(ranked)
	const filled = ranked.length
	const flow = useRef<HTMLDivElement>(null)
	const version = useFactsVersion()

	// The read's words, in the sentence's order, each in its ink.
	const words = useMemo(
		() => taste.read.flatMap((piece) => (piece.key ? [{ key: piece.key, ink: inkOf(piece.key, piece.text) }] : [])),
		[taste.read],
	)
	const inkBy = useMemo(() => new Map(words.map((word) => [word.key, word.ink])), [words])
	// Which words each recommendation is tied to (two at most: the ones it stands out for).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(
		() =>
			tiesOf(
				ranked,
				words.map((word) => word.key),
				FACTS,
			),
		[ranked, words, version],
	)
	// When the read is of some of the loved titles only, the others step out of the fan.
	const lovedKey = loved.map(recKey).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `lovedKey` is the loved titles
	const within = useMemo(
		() => (taste.learned.reach === "most" ? withinRead(FACTS, lovedKey ? lovedKey.split(",") : [], taste.learned) : null),
		[taste.learned, lovedKey],
	)
	const apart = within ? loved.filter((title) => !within.has(recKey(title))).length : 0

	// What is pointed at: a word, or a recommendation's place.
	const [hot, setHot] = useState<Hot>(NO_HOT)
	const hotRec = hot.at === null ? null : (ranked[hot.at] ?? null)
	const hotTies = hotRec ? (ties.get(recKey(hotRec.title)) ?? null) : null
	const litWords = hot.word !== null ? [hot.word] : (hotTies ?? NO_WORDS)

	const input = useMemo<ThreadsInput>(
		() => ({
			words,
			ties: Array.from({ length: places }, (_, at) => (ranked[at] ? (ties.get(recKey(ranked[at].title)) ?? []) : null)),
			fan: { group: loved.length - apart, apart },
		}),
		[words, ties, ranked, places, loved.length, apart],
	)
	const signature = `${lovedKey}|${apart}|${words.map((word) => word.key).join(",")}|${input.ties.map((tied) => (tied ? tied.join("+") : "-")).join(",")}`
	const settled = !taste.reading && !recs.loading
	const inks = words.length ? words.map((word) => word.ink) : loved.length ? [BARE] : []

	return (
		<section
			className="y1-wrap y1-picks"
			aria-label="What you loved, your taste, and your recommendations"
			data-y1-panel={loved.length ? "loved" : "empty"}
		>
			<div className="y1-panel">
				<div ref={flow} className="y1-flow">
					<i aria-hidden className="y1-surface" />
					{wide && <Threads root={flow} input={input} signature={signature} settled={settled} hot={hot} />}

					<div className="y1-zone y1-zone-fan">
						<h2 className="y1-zone-title">
							<HeartIcon aria-hidden className="y1-zone-heart" />
							You loved
						</h2>
						<Fan loved={loved} within={within} onRemove={onRemove} />
					</div>

					<Between which={1} inks={inks} />

					<div className="y1-zone y1-zone-read">
						<h2 className="y1-zone-title">
							<FingerPrintIcon aria-hidden />
							Your taste
						</h2>
						<Read taste={taste} some={loved.length > 0} inks={inks} lit={litWords} onHot={(word) => setHot(word ? { word, at: null } : NO_HOT)} />
					</div>

					<Between which={2} inks={inks} />

					<div className="y1-zone y1-zone-recs">
						<h2 id="y1-recs-title" className="y1-zone-title">
							<SparklesIcon aria-hidden />
							Recommended for you
						</h2>
						<div className="y1-rail">
							<div
								className="y1-track"
								data-y1-recs={filled}
								{...(count === null ? { "data-y1-base": "" } : {})}
								{...(recs.loading ? { "data-y1-busy": "" } : {})}
							>
								<ul className="y1-ghosts" aria-hidden data-y1-slots="">
									{Array.from({ length: places }, (_, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
										<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
									))}
								</ul>
								<ul className="y1-places" aria-labelledby="y1-recs-title" aria-busy={recs.loading || undefined}>
									{/* Always in the same order in the page, whatever the row's order: a card that moves is never
									    taken out and put back, so its glide is never cut short. */}
									{[...row]
										.sort((a, b) => a.key.localeCompare(b.key))
										.map(({ pick, key, at, gone, wait }) => {
											const tied = ties.get(key as RecKey) ?? NO_WORDS
											// Lit by the word pointed at: the ring takes that word's color.
											const ring = !gone && hot.word !== null && tied.includes(hot.word) ? inkBy.get(hot.word) : undefined
											return (
												<li
													key={key}
													className="y1-pick"
													style={{ "--i": at, "--y1-wait": `${wait}ms`, "--y1-ring": ring } as CSSProperties}
													aria-hidden={gone || undefined}
													data-y1-pick={gone ? undefined : key}
													data-y1-at={gone ? undefined : at}
													{...(gone ? { "data-gone": "" } : {})}
													{...(ring ? { "data-y1-lit": "" } : {})}
													onPointerEnter={(event) => !gone && event.pointerType === "mouse" && setHot({ word: null, at })}
													onPointerLeave={(event) => event.pointerType === "mouse" && setHot(NO_HOT)}
													onFocus={() => !gone && setHot({ word: null, at })}
													onBlur={() => setHot(NO_HOT)}
												>
													<div className="y1-pick-in">
														<div className="y1-frame">
															<SparkPoster
																title={pick.title}
																sizes={GUEST_LAYOUT.sizes}
																maxWidth={GRID_MAX}
																actions={gone ? false : undefined}
																match={pick.title.match}
																matchReasons={pick.title.reasons}
																matchAt="top-left"
															/>
														</div>
														{/* A narrow screen: the card's words as dots of their colors (a wide one draws them on the threads). */}
														<span className="y1-dots" aria-hidden>
															{tied.length ? (
																tied.map((word) => (
																	<i
																		key={word}
																		style={{ background: inkBy.get(word) }}
																		{...(hot.word === word ? { "data-y1-lit": "" } : {})}
																	/>
																))
															) : (
																<i className="y1-dot-bare" />
															)}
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
				<div className="y1-panel-foot" aria-live="polite">
					<Foot count={loved.length} recs={recs} />
				</div>
			</div>
		</section>
	)
}

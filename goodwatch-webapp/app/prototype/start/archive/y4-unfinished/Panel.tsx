// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": the panel under a guest's
// results. What the visitor chose and what GoodWatch recommends differ in scale and in number, so nobody has to read
// to tell them apart:
// - "You loved" (the slim band on top): the posters they tapped, several, small and upright, each with its heart (a
//   tap takes it back), and beside them the read of what they share, large (variant y's read, taste.ts, kept as it
//   was);
// - "Recommended for you" (under it): ONE title at a time, big, like an answer (Hero.tsx), and behind it the next
//   ones as a short queue of numbered still thumbnails, "Up next for you" (Queue.tsx).
// Which one the hero shows: the closest to the taste. "Next" or a thumbnail brings another (the hero never advances
// by itself). When the taste sharpens (another title loved), the hero stays if it still ranks first and only its why
// is written again; otherwise the new first takes over with the same dissolve, and "Sharper now" says so for a
// moment. A roll that brings the hero's title into the results above hands over the same way, without the note.
// Empty, the band holds three dashed upright places, the hero is a dashed film frame with one line, and the queue
// dashed thumbnails. The foot counts to three loved, then holds today's sign-up nudge (its button an outline: the
// dice is the page's one amber fill). Nothing here changes the panel's height (y4.css: every part has its room from
// the start).
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { Hero, type Idle, type Lead } from "./Hero"
import { Queue, type Waiting } from "./Queue"
import { inkOf } from "./hues"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { PICKS_MOST } from "./model"
import { metaOf, useMore } from "./more"
import type { Ranked } from "./picks"
import { warmStill } from "./stills"
import { asideOf, textOf } from "./taste"
import type { Picks } from "./usePicks"
import type { Taste } from "./useTaste"
import { whyOf } from "./why"

/** The dashed poster places the band starts with. */
const LOVED_PLACES = 3
/** How long "Sharper now" stays. */
const NOTE_MS = 4200

/** Which recommendation the hero shows, and whether the taste just brought it. */
type Shown = { key: RecKey | null; sharper: number }

/**
 * The hero's title. It follows the ranking's first; the visitor's own choice ("Next", a thumbnail) holds until the
 * taste changes. `sharper` counts the handovers a newly loved title caused.
 */
function useShown(ranked: Ranked, lovedKey: string, lovedCount: number) {
	const [shown, setShown] = useState<Shown>({ key: null, sharper: 0 })
	const seen = useRef({ ranked, lovedKey, lovedCount })
	useEffect(() => {
		const before = seen.current
		if (before.ranked === ranked) return
		seen.current = { ranked, lovedKey, lovedCount }
		setShown((was) => {
			if (!ranked.length) return was.key === null ? was : { ...was, key: null }
			const first = recKey(ranked[0].title)
			const moved = before.lovedKey !== lovedKey
			// The same taste (a roll, a still that turned out poor): the hero stays while its title is still recommended.
			if (!moved && was.key && ranked.some((pick) => recKey(pick.title) === was.key)) return was
			if (was.key === first) return was
			const grew = moved && lovedCount > before.lovedCount && was.key !== null
			return { key: first, sharper: grew ? was.sharper + 1 : was.sharper }
		})
	}, [ranked, lovedKey, lovedCount])
	const choose = (title: RecTitle) => setShown((was) => ({ ...was, key: recKey(title) }))
	return { shown, choose }
}

/** The foot: the count to three, then the nudge. One height either way. */
function Foot({ count, picks }: { count: number; picks: Picks }) {
	if (picks.failed)
		return (
			<p className="y4-foot-line" data-y4-foot="failed">
				Couldn’t read your recommendations just now.
				<button type="button" className="y4-foot-retry" onClick={picks.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save y4-save" data-y4-foot="nudge">
				<div>
					<h3>
						<span className="y4-save-long">An account keeps this taste</span>
						<span className="y4-save-short">Keep this taste</span>
					</h3>
					<p>Sign up and GoodWatch remembers what you love, and keeps the recommendations coming.</p>
				</div>
				<span className="y4-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="y4-foot-line" data-y4-foot="count">
			<span className="y4-hearts" aria-hidden>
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

export function TastePanel({
	loved,
	taste,
	picks,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	picks: Picks
	onRemove: (title: SparkTitle) => void
}) {
	const ranked = picks.ranked
	const lovedKey = loved.map(recKey).join(",")
	const { shown, choose } = useShown(ranked, lovedKey, loved.length)
	const found = ranked.findIndex((pick) => recKey(pick.title) === shown.key)
	// A ranking that has just arrived shows its first until the choice above has caught up.
	const at = ranked.length ? Math.max(0, found) : -1
	const pick = at >= 0 ? ranked[at] : null

	const more = useMore(useMemo(() => ranked.map((entry) => recKey(entry.title)), [ranked]))
	const learned = taste.learned
	const heroMore = pick ? more.get(recKey(pick.title)) : undefined
	const lead = useMemo<Lead | null>(() => {
		if (!pick) return null
		const from = loved.find((title) => recKey(title) === pick.from)
		return {
			pick,
			why: whyOf(pick, loved, learned, from ? shortTitle(from.title) : null),
			meta: metaOf(pick.title, heroMore),
			tagline: heroMore?.tagline ?? null,
		}
		// The loved titles are in `lovedKey`.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [pick, lovedKey, learned, heroMore])

	// The queue: the ones after the hero's, then the ones before it. Six recommendations are a loop.
	const waiting = useMemo<Waiting[]>(
		() =>
			at < 0
				? []
				: ranked.slice(1).map((_, i) => {
						const place = (at + 1 + i) % ranked.length
						return { title: ranked[place].title, place: place + 1 }
					}),
		[ranked, at],
	)
	const next = waiting[0]?.title ?? null
	// What "Next" brings is loaded ahead, so the handover begins at once.
	const nextStill = next?.backdrop_path ?? null
	useEffect(() => {
		warmStill(nextStill)
	}, [nextStill])

	// "Sharper now": for a moment after a newly loved title changed the hero.
	const [noted, setNoted] = useState(0)
	const sharper = shown.sharper
	useEffect(() => {
		if (sharper <= noted) return
		const timer = window.setTimeout(() => setNoted(sharper), NOTE_MS)
		return () => window.clearTimeout(timer)
	}, [sharper, noted])
	const onChoose = (title: RecTitle) => {
		setNoted(sharper)
		choose(title)
	}

	const idle: Idle = !loved.length ? "empty" : picks.loading || taste.reading ? "wait" : picks.failed ? "empty" : "none"
	const read = textOf(taste.read)
	const aside = asideOf(taste.learned)
	const lovedPlaces = Math.max(LOVED_PLACES, loved.length)

	return (
		<section
			className="y4-wrap y4-picks"
			aria-label="What you loved, and what GoodWatch recommends"
			data-y4-panel={loved.length ? "loved" : "empty"}
		>
			<div className="y4-panel">
				<div className="y4-yours" data-y4-count={loved.length}>
					<h2 className="y4-panel-title y4-yours-title">
						<HeartIcon aria-hidden />
						You loved
					</h2>
					<ul className="y4-loved" aria-label="Titles you loved">
						{Array.from({ length: lovedPlaces }, (_, i) => {
							const title = loved[i]
							if (!title)
								// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
								return <li key={`empty-${i}`} aria-hidden className="y4-loved-ghost" />
							return (
								<li key={recKey(title)} className="y4-loved-in">
									<button
										type="button"
										className="y4-loved-one"
										aria-label={`${title.title}: take it back`}
										title={`Take back ${title.title}`}
										data-y4-loved={recKey(title)}
										onClick={() => onRemove(title)}
									>
										<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
										<span aria-hidden className="y4-loved-mark">
											<HeartIcon className="y4-loved-heart" />
											<XMarkIcon className="y4-loved-x" />
										</span>
									</button>
								</li>
							)
						})}
					</ul>
					<div className="y4-read" aria-live="polite" data-y4-read={taste.learned.reach}>
						{read ? (
							<div key={read} className="y4-read-in" {...(read.length > 84 ? { "data-long": "" } : {})}>
								<p className="y4-read-text">
									{taste.read.map((piece, i) =>
										piece.key ? (
											<b
												// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
												key={i}
												className="y4-q font-display"
												style={{ color: inkOf(piece.key, piece.text) }}
												data-y4-q={piece.key}
											>
												{piece.text}
											</b>
										) : (
											// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
											<Fragment key={i}>{piece.text}</Fragment>
										),
									)}
								</p>
								{aside && <p className="y4-read-aside">{aside}</p>}
							</div>
						) : loved.length ? (
							// A loved title whose facts are still on their way (or that the snapshot doesn't know).
							<i aria-hidden className="y4-read-ghost" />
						) : (
							<>
								<i aria-hidden className="y4-read-ghost" />
								<p className="y4-read-hint">
									Every title you love tells GoodWatch a little more about your taste. It reads here, in plain words.
								</p>
							</>
						)}
					</div>
				</div>

				<div className="y4-recs" aria-labelledby="y4-recs-title">
					<Hero
						lead={lead}
						at={at + 1}
						of={ranked.length}
						idle={idle}
						sharper={sharper > noted}
						onNext={() => next && onChoose(next)}
						onWarmNext={() => warmStill(nextStill)}
					/>
					<Queue
						waiting={waiting}
						places={PICKS_MOST - 1}
						busy={idle === "wait" && !ranked.length}
						onChoose={onChoose}
						onWarm={(title) => warmStill(title.backdrop_path)}
					/>
				</div>

				<div className="y4-panel-foot" aria-live="polite">
					<Foot count={loved.length} picks={picks} />
				</div>
			</div>
		</section>
	)
}

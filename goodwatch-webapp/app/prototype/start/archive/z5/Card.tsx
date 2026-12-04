// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5, "Your taste card": the card.
// z2's right column was a list of zones (You loved, Your taste, Recommended for you, a sign-up card). Here it is ONE
// object: the visitor's taste card, which is also the sign-up moment.
// - Head: "Your taste", and the loved posters as the small fan with hearts (Fan.tsx): a poster loved in the results
//   flies sideways into it.
// - Middle: the taste itself, set in type (Say.tsx): one trait per line, very large, each in its own color, the
//   sentence's small words between them. Behind the words a soft light made of the traits' colors, one pool per
//   trait: it moves and changes as the taste does (transform and opacity only).
// - Foot: the conversion. Until three are loved, a quiet count: one line and three hearts in the dashed place of
//   the button to come. From three on, that place is a real button, "Keep this card", under one human line.
//   The button is the site's light button (white): the dice stays the page's one amber fill, everywhere.
// Nothing loved: the same card as a blank, dashed "Your taste card": three dashed poster places, one line.
// The card's height is fixed (z5.css `--z5-tcard-h`): nothing a tap brings moves the page.
// The recommendations are NOT on the card (Recs.tsx, under the results): the card stays pure. Pointing at a trait
// lights the recommendations and the loved posters that have it; pointing at a recommendation lights its traits.
import { ArrowRightIcon, FingerPrintIcon, HeartIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import type { SparkTitle, TasteTrait, UseTasteRead } from "~/prototype/start/kit"
import { Fan } from "./Fan"
import { Say, linesOf } from "./Say"
import { LOVED_ENOUGH } from "./loved"
import { reducedMotion } from "./model"

// ---------------------------------------------------------------------------------------------------------
// The light behind the words

/** How long a pool of light that leaves takes to fade (z5.css `.z5-aura i`). */
const FADE_MS = 700

type Pool = { key: string; hue: string; at: number; of: number; gone: boolean }

/**
 * One pool of light per trait, in the trait's color, behind its line. A trait that stays keeps its pool (it glides
 * to its new place); a new one fades in; one that leaves fades out where it was.
 */
function useAura(traits: readonly TasteTrait[]): Pool[] {
	const [pools, setPools] = useState<Pool[]>([])
	useEffect(() => {
		setPools((was) => {
			const staying = new Set(traits.map((trait) => trait.key))
			const next: Pool[] = traits.map((trait, at) => ({ key: trait.key, hue: trait.hue, at, of: traits.length, gone: false }))
			for (const pool of was) if (!staying.has(pool.key)) next.push(pool.gone ? pool : { ...pool, gone: true })
			return next
		})
	}, [traits])
	const leaving = pools.some((pool) => pool.gone)
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(() => setPools((was) => was.filter((pool) => !pool.gone)), FADE_MS)
		return () => window.clearTimeout(timer)
	}, [leaving])
	return pools
}

function Aura({ traits }: { traits: readonly TasteTrait[] }) {
	const pools = useAura(traits)
	return (
		<span aria-hidden className="z5-aura" data-z5-aura={pools.filter((pool) => !pool.gone).length}>
			{/* Always in the same order in the page, so a pool that moves is never taken out and put back. */}
			{[...pools]
				.sort((a, b) => a.key.localeCompare(b.key))
				.map((pool) => (
					<i
						key={pool.key}
						style={{ "--z5-hue": pool.hue } as CSSProperties}
						data-z5-at={pool.at}
						data-z5-of={pool.of}
						{...(pool.gone ? { "data-gone": "" } : {})}
					/>
				))}
		</span>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The foot: the count to three, then the button

function Foot({ count }: { count: number }) {
	const enough = count >= LOVED_ENOUGH
	const left = LOVED_ENOUGH - count
	return (
		<footer className="z5-foot" data-z5-foot={enough ? "keep" : "count"} aria-live="polite">
			<p key={enough ? "keep" : "count"} className="z5-foot-line">
				{enough
					? "A free account saves your taste and what you loved."
					: count === 0
						? "Love three and this card is yours to keep."
						: `${left === 1 ? "One" : "Two"} more and this card is yours to keep.`}
			</p>
			{enough ? (
				<Link to="/sign-up" discover="none" className="z5-keep-btn" data-z5-keepit="">
					<span>Keep this card</span>
					<ArrowRightIcon aria-hidden />
				</Link>
			) : (
				// The button to come: its place, dashed, with a heart for each loved title.
				<div className="z5-foot-slot" role="img" aria-label={`${count} of ${LOVED_ENOUGH} loved`}>
					{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
						// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
						i < count ? <HeartIcon key={i} aria-hidden data-on="" /> : <HeartOutline key={i} aria-hidden />,
					)}
				</div>
			)}
		</footer>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The card

export function TasteCard({
	loved,
	taste,
	lit,
	hot,
	onHot,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: UseTasteRead
	/** The traits to light (the one pointed at, or the ones a recommendation pointed at has). */
	lit: readonly string[]
	/** The trait pointed at, if any: the loved posters that have it rise. */
	hot: string | null
	onHot: (word: string | null) => void
	onRemove: (title: SparkTitle) => void
}) {
	// The read's own parts stay the same objects until the read changes (the hook's wrapper moves with every fact).
	const { traits, sentence } = taste
	const lines = useMemo(() => linesOf({ traits, sentence }), [traits, sentence])
	const hotTrait = hot ? traits.find((trait) => trait.key === hot) : undefined
	const litFan = useMemo(() => (hotTrait ? { keys: hotTrait.titles, ink: hotTrait.hue } : null), [hotTrait])
	const enough = loved.length >= LOVED_ENOUGH

	// A glint that follows the pointer over the card, like light on a laminated card (transform only).
	const card = useRef<HTMLElement>(null)
	const frame = useRef(0)
	useEffect(() => () => window.cancelAnimationFrame(frame.current), [])
	const onGlint = (x: number, y: number) => {
		if (reducedMotion()) return
		window.cancelAnimationFrame(frame.current)
		frame.current = window.requestAnimationFrame(() => {
			const el = card.current
			if (!el) return
			const box = el.getBoundingClientRect()
			el.style.setProperty("--z5-gx", `${Math.round(x - box.left)}px`)
			el.style.setProperty("--z5-gy", `${Math.round(y - box.top)}px`)
		})
	}

	return (
		<section
			ref={card}
			className="z5-tcard"
			aria-label={loved.length ? "Your taste card" : "Your taste card, still blank"}
			data-z5-tcard={loved.length ? "loved" : "blank"}
			{...(enough ? { "data-z5-enough": "" } : {})}
			onPointerMove={(event) => event.pointerType === "mouse" && onGlint(event.clientX, event.clientY)}
		>
			{/* Blank: a dashed outline. Loved: the card's face, lit from its corner, the taste's light behind the words. */}
			<span aria-hidden className="z5-tcard-blank" />
			<span aria-hidden className="z5-tcard-face">
				<Aura traits={traits} />
				<i className="z5-tcard-glint" />
				{/* A slow sheen across the card, once, when it becomes the visitor's to keep. */}
				{enough ? <i className="z5-tcard-sweep" /> : null}
			</span>
			<span aria-hidden className="z5-tcard-edge" />

			<header className="z5-tcard-head">
				<div className="z5-tcard-name">
					<h2 className="z5-tcard-kicker">
						<FingerPrintIcon aria-hidden />
						{loved.length ? "Your taste" : "Your taste card"}
					</h2>
					<p className="z5-tcard-brand font-display" aria-hidden>
						Good<b>Watch</b>
					</p>
				</div>
				<Fan loved={loved} lit={litFan} onRemove={onRemove} />
			</header>

			<div className="z5-say" data-z5-taste-part="" aria-live="polite">
				{lines.length ? (
					<Say lines={lines} says={sentence.text} lit={lit} hot={lit.length > 0} onHot={onHot} />
				) : loved.length ? (
					taste.failed ? (
						<p className="z5-say-note" data-z5-read="failed">
							Couldn’t read that one just now.{" "}
							<button type="button" className="z5-say-retry" onClick={taste.retry}>
								Try again
							</button>
						</p>
					) : (
						// A loved title whose facts are still on their way.
						<div aria-hidden className="z5-say-wait" data-z5-read="wait">
							<i />
							<i />
							<i />
						</div>
					)
				) : (
					<p className="z5-say-blank font-display" data-z5-read="blank">
						<span>Tap a title you loved.</span> <span>Your taste writes itself here.</span>
					</p>
				)}
			</div>

			<Foot count={loved.length} />
		</section>
	)
}

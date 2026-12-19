// The Overview's header: the week's ratings rising out of their scores. Ten columns, 10 on the left down to 1 on the
// right, each standing on its score: a big score chip, the GoodWatch word for it and how many ratings got it this week,
// with a soft glow in the score's colour. Posters rise out of that floor, each with the member's face and handle; the
// busier a score was this week, the quicker its column flows. A column with only a few posters flows too, its posters
// spaced out so they rise one at a time; a score nobody gave in public is a quiet slot that still says how many gave
// it. Pointing at a column eases that column to a stop, and each column rests while off screen. Reduced motion: the same wall standing, its columns staggered. Phones show the
// columns 10 to 6 and a line for the rest.
import { Link } from "@remix-run/react"
import { type CSSProperties, type RefObject, useEffect, useRef } from "react"
import type { RainCard as Card, WeekOverview } from "~/server/community/overview"
import { PageTitle } from "~/ui/heading"
import { Kicker } from "~/ui/info-page"
import { PosterImg, ScoreChip, vibe } from "~/ui/profile/parts"
import { scoreLabels } from "~/utils/ratings"
import { MiniFace } from "./parts"
import { Say, countOf, num, sinceMonday } from "./words"

/** Columns with fewer posters than this space them out so they rise one at a time. */
const SPARSE = 6
/** A column repeats its posters up to this many, so the loop outruns the window (sparse posters are spaced out). */
const LOOP_MIN = 8
const SPARSE_LOOP_MIN = 4
/** A sparse poster travels its own height plus the gap after it, so it needs more time to keep a calm pace. */
const SPARSE_TRAVEL = 1.8
/** Seconds per card for the busiest score and the quietest one. */
const FAST = 8.5
const SLOW = 15
const SCORES = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]

type Week = Pick<WeekOverview, "since" | "members" | "ratings" | "publicRaters" | "scores" | "rain">
type Column = { score: number; cards: Card[]; count: number }

/** A score colour at some strength, for glows (never over a poster). */
const glow = (score: number, pct: number) =>
	`color-mix(in srgb, ${vibe(score)} ${pct}%, transparent)`

/** A loop long enough to outrun the window: a short list repeats its own cards, never new ones. */
function loop<T>(list: T[], min: number) {
	let out = list
	while (out.length > 0 && out.length < min)
		out = [...out, ...list].slice(0, Math.max(min, list.length))
	return out
}

const stillMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Eases every animation under `ref` to a stop under the pointer or focus and back after; rests while off screen. */
function useHold(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const el = ref.current
		if (!el || stillMotion()) return
		const anims = el.getAnimations({ subtree: true })
		if (anims.length === 0) return
		let rate = 0
		let raf = 0
		const set = (r: number) => {
			rate = r
			for (const a of anims) a.playbackRate = r
		}
		const tween = (to: number, ms: number) => {
			cancelAnimationFrame(raf)
			const from = rate
			const t0 = performance.now()
			const step = (now: number) => {
				const k = Math.min(1, (now - t0) / ms)
				const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2
				set(from + (to - from) * e)
				if (k < 1) raf = requestAnimationFrame(step)
			}
			raf = requestAnimationFrame(step)
		}
		set(0)
		let held = false
		let seen = true
		const apply = (ms: number) => tween(held || !seen ? 0 : 1, ms)
		apply(2200)
		const hold = (on: boolean) => {
			if (on === held) return
			held = on
			apply(on ? 800 : 1400)
		}
		const watch = new IntersectionObserver(([e]) => {
			seen = e.isIntersecting
			if (!seen) {
				cancelAnimationFrame(raf)
				set(0)
			} else apply(1400)
		})
		watch.observe(el)
		const enter = () => hold(true)
		const leave = () => hold(el.contains(document.activeElement))
		const focusOut = (e: FocusEvent) =>
			hold(el.contains(e.relatedTarget as Node) || el.matches(":hover"))
		el.addEventListener("pointerenter", enter)
		el.addEventListener("pointerleave", leave)
		el.addEventListener("focusin", enter)
		el.addEventListener("focusout", focusOut)
		return () => {
			cancelAnimationFrame(raf)
			watch.disconnect()
			el.removeEventListener("pointerenter", enter)
			el.removeEventListener("pointerleave", leave)
			el.removeEventListener("focusin", enter)
			el.removeEventListener("focusout", focusOut)
		}
	}, [ref])
}

/** One rating: the poster, then the member's face and handle under it (on phones the face sits on the poster). */
function RainPoster({
	card,
	eager,
	hidden = false,
}: {
	card: Card
	eager: boolean
	hidden?: boolean
}) {
	return (
		<li className="cov-rain-card">
			<Link
				to={card.href}
				prefetch="intent"
				tabIndex={hidden ? -1 : undefined}
				aria-hidden={hidden || undefined}
				title={`${card.title} · @${card.handle} gave it ${card.score}`}
				aria-label={`${card.title}, @${card.handle} gave it ${card.score}`}
				className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
			>
				<span className="cov-rain-poster relative block">
					<span className="block overflow-hidden rounded-md ring-1 ring-white/10 sm:rounded-lg lg:rounded-xl">
						<PosterImg title={card} width={140} priority={eager ? "eager" : "quiet"} />
					</span>
					<span className="absolute bottom-1 left-1 sm:hidden">
						<MiniFace face={card} />
					</span>
				</span>
				<span className="mt-2 flex items-center gap-1.5 max-sm:hidden sm:mt-2.5">
					<MiniFace face={card} size="xs" />
					<span className="min-w-0 truncate text-[11px] font-semibold text-gray-300 transition-colors group-hover:text-white sm:text-xs lg:text-[13px]">
						@{card.handle}
					</span>
				</span>
			</Link>
		</li>
	)
}

/** The floor a column stands on: its chip, its word, how many gave it. */
function Floor({ column, share }: { column: Column; share: number }) {
	const quiet = column.cards.length === 0
	return (
		<div className="relative flex flex-col items-center gap-1.5 pt-3 text-center sm:gap-2 sm:pt-4">
			<span
				aria-hidden
				className="pointer-events-none absolute top-0 left-1/2 h-24 w-[190%] -translate-x-1/2"
				style={{
					background: `radial-gradient(50% 50% at 50% 40%, ${glow(column.score, quiet ? 6 : 14 + share * 30)}, transparent 72%)`,
				}}
			/>
			<span className="cov-rain-chip relative">
				<ScoreChip score={column.score} />
			</span>
			<span className="relative flex flex-col items-center leading-tight">
				<span
					className={`text-[11px] font-semibold sm:text-xs lg:text-sm ${quiet ? "text-gray-500" : "text-white"}`}
				>
					{scoreLabels[column.score]}
				</span>
				<span className="mt-0.5 text-[11px] text-gray-400 tabular-nums sm:hidden">
					{num(column.count)}
				</span>
				<span
					className={`mt-0.5 hidden text-xs tabular-nums sm:block lg:text-[13px] ${quiet ? "text-gray-600" : "text-gray-400"}`}
				>
					{countOf(column.score, column.count)}
				</span>
			</span>
		</div>
	)
}

function ScoreColumn({ column, max, index }: { column: Column; max: number; index: number }) {
	const self = useRef<HTMLLIElement>(null)
	useHold(self)
	const share = column.count / max
	const onPhone = column.score < 6 ? "max-sm:hidden" : ""
	const label = `${scoreLabels[column.score]}, ${countOf(column.score, column.count)}`
	if (column.cards.length === 0)
		return (
			<li
				ref={self}
				className={`cov-rain-quiet flex shrink-0 flex-col ${onPhone}`}
				aria-label={`${label}, none in public`}
			>
				<div className="cov-rain-window relative flex justify-center" aria-hidden>
					<span className="h-full w-px bg-gradient-to-b from-transparent via-white/10 to-white/20" />
				</div>
				<Floor column={column} share={share} />
			</li>
		)
	const sparse = column.cards.length < SPARSE
	// A slot is a card's place in the loop: the loop repeats cards, so neither title nor member tells two apart.
	const slots = loop(column.cards, sparse ? SPARSE_LOOP_MIN : LOOP_MIN).map((card, slot) => ({
		card,
		slot,
	}))
	const secs = slots.length * (SLOW - (SLOW - FAST) * share) * (sparse ? SPARSE_TRAVEL : 1)
	// Each column starts somewhere else in its loop, and the standing wall is staggered the same way.
	const style = {
		"--dur": `${secs.toFixed(1)}s`,
		"--delay": `${(-secs * ((index * 0.29 + 0.13) % 1)).toFixed(2)}s`,
	} as CSSProperties
	const lift = ((index * 0.41) % 1) * 160
	return (
		<li ref={self} className={`cov-rain-col flex shrink-0 flex-col ${onPhone}`} aria-label={label}>
			<div className="cov-rain-window relative overflow-hidden">
				<div style={{ transform: `translate3d(0, -${lift.toFixed(0)}px, 0)` }}>
					<ul className={`cov-rain-track ${sparse ? "cov-rain-sparse" : ""}`} style={style}>
						{[0, 1].map((copy) =>
							slots.map(({ card, slot }) => (
								<RainPoster
									key={`${copy}:${slot}`}
									card={card}
									eager={copy === 0 && slot < 3}
									hidden={copy === 1}
								/>
							)),
						)}
					</ul>
				</div>
			</div>
			<Floor column={column} share={share} />
		</li>
	)
}

export function ScoreRain({ week }: { week: Week }) {
	const columns = SCORES.map((score) => ({
		score,
		cards: week.rain[score - 1] ?? [],
		count: week.scores[score - 1] ?? 0,
	}))
	const max = Math.max(1, ...week.scores)
	const rest = week.scores.slice(0, 5).reduce((a, b) => a + b, 0)
	return (
		<header
			aria-labelledby="week-h"
			className="cov-rain relative mx-auto max-w-[1600px] pt-12 sm:pt-14 lg:pt-9"
		>
			<div className="mx-auto flex max-w-[78rem] flex-col items-center gap-4 px-5 text-center sm:px-8 xl:flex-row xl:items-end xl:justify-between xl:gap-12 xl:text-left">
				<div className="flex flex-col items-center gap-4 xl:shrink-0 xl:items-start">
					<Kicker>This week · since {sinceMonday(week.since)}</Kicker>
					<PageTitle
						id="week-h"
						className="text-4xl leading-[1.08] tracking-tight text-balance text-white sm:text-5xl lg:text-[3.1rem]"
					>
						{num(week.members)} members rated{" "}
						<span className="text-amber-400">{num(week.ratings)} titles</span> this week.
					</PageTitle>
				</div>
				<p className="max-w-sm text-balance text-gray-400 sm:text-lg xl:max-w-[21rem] xl:pb-1.5 xl:text-right xl:text-base">
					{Say(week.publicRaters)} of them rated in public. Each score has its own column; the
					busier the score, the quicker it flows.
				</p>
			</div>
			<div className="cov-rain-field mt-6 sm:mt-8 xl:mt-6">
				<ul
					className="flex justify-center gap-[var(--gap)] px-5 sm:px-8"
					aria-label="This week's ratings by score"
				>
					{columns.map((column, i) => (
						<ScoreColumn key={column.score} column={column} max={max} index={i} />
					))}
				</ul>
				<p className="mt-4 px-5 text-center text-sm text-gray-500 sm:hidden">
					Plus {num(rest)} scores from 5 down to 1.
				</p>
			</div>
		</header>
	)
}

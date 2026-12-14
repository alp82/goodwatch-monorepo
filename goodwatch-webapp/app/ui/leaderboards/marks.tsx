// The small marks a board row carries: each category's badge colour pair and icon, movement since the period before,
// a run in the top three, and the bar toward the next place.
import { badgeHue } from "~/domain/badge-colours"
import type { Move } from "~/domain/leaderboard-history"
import type { CategoryKey, Range } from "~/domain/leaderboards"
import { badgeIconPaths } from "~/ui/badges/icons"

/**
 * [badge colour, badge icon] per category, from the badge set: Chat, Heart, Light bulb, Bookmark, Tv, Calendar,
 * Sparkles.
 */
const MARKS: Record<CategoryKey, [number, number]> = {
	reviews: [3, 18],
	helpful: [2, 4],
	calls: [9, 14],
	lists: [1, 5],
	finished: [8, 21],
	seasons: [0, 19],
	gems: [6, 0],
}
const FIRE = 8
const TROPHY = 13

/** A category's light and deep colours. */
export const hueOf = (c: CategoryKey) => badgeHue(MARKS[c][0])

export function CategoryIcon({
	cat,
	className = "size-4",
}: {
	cat: CategoryKey
	className?: string
}) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
			{badgeIconPaths(MARKS[cat][1])}
		</svg>
	)
}

export function TrophyIcon({ className = "size-4" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
			{badgeIconPaths(TROPHY)}
		</svg>
	)
}

export const SINCE: Record<Range, string> = {
	week: "last week",
	month: "last month",
	season: "last season",
}
const UNIT: Record<Range, string> = { week: "week", month: "month", season: "season" }

export function MoveMark({ move, range }: { move: Move | null; range: Range }) {
	if (!move) return null
	if (move.kind === "new")
		return (
			<span
				className="rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-amber-300 uppercase"
				title={`Not on this board ${SINCE[range]}`}
			>
				New
			</span>
		)
	if (move.kind === "same")
		return (
			<span className="text-xs text-gray-500" title={`Same place as ${SINCE[range]}`}>
				–
			</span>
		)
	const up = move.kind === "up"
	const label = `${up ? "Up" : "Down"} ${move.by} since ${SINCE[range]}`
	return (
		<span
			className={`inline-flex items-center gap-0.5 text-xs font-bold tabular-nums ${up ? "text-emerald-300" : "text-rose-300"}`}
			title={label}
		>
			<svg
				viewBox="0 0 10 10"
				className={`size-2.5 ${up ? "" : "rotate-180"}`}
				fill="currentColor"
				aria-hidden
			>
				<path d="M5 1.5 9 8H1z" />
			</svg>
			<span className="sr-only">{up ? "Up" : "Down"}</span>
			{move.by}
		</span>
	)
}

/** Periods in a row in the top three, from two up. `short` keeps only the number for narrow columns. */
export function Streak({ n, range, short }: { n: number; range: Range; short?: boolean }) {
	if (n < 2) return null
	const words = `${n} ${UNIT[range]}s`
	return (
		<span
			className="inline-flex items-center gap-0.5 rounded-md bg-orange-400/10 px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-orange-300 tabular-nums"
			title={`In the top three ${words} in a row`}
		>
			<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="size-3">
				{badgeIconPaths(FIRE)}
			</svg>
			{short ? <span aria-label={`${words} in the top three`}>{n}</span> : words}
		</span>
	)
}

/** A bar that grows from the left to `value` (0-1), by transform only. */
export function Progress({
	value,
	color,
	className = "",
}: {
	value: number
	color: string
	className?: string
}) {
	return (
		<span className={`block h-1.5 overflow-hidden rounded-full bg-white/10 ${className}`}>
			<span
				className="board-grow block h-full origin-left rounded-full"
				style={{ background: color, transform: `scaleX(${Math.max(0.04, Math.min(1, value))})` }}
			/>
		</span>
	)
}

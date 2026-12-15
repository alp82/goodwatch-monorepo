import type { TitleFollows } from "~/domain/title-follows"
import type { Score } from "~/server/scores.server"
import { getVibeColorValue } from "~/utils/ratings"

const scoreSlots = ["first", "second", "third"]
export const MIN_CHART_VOTES = 10

type Bins = TitleFollows["bins"]

// The two darkest reds need a lighter tint against the dark chart background.
export function scoreBarColor(score: Score) {
	const color = getVibeColorValue(score)
	return score <= 2 ? `color-mix(in srgb, ${color} 70%, white)` : color
}

export function MemberScoreChart({ bins, dialog = false }: { bins: Bins; dialog?: boolean }) {
	const peak = Math.max(...bins.map((b) => b.count))
	const height = dialog ? 32 : 12
	const description = bins
		.map(({ score, count }) => score + " out of 10, " + count + (count === 1 ? " vote" : " votes"))
		.join(". ")
	return (
		<span
			className={
				dialog ? "inline-flex shrink-0 items-end gap-1.5" : "inline-flex shrink-0 items-end gap-0.5"
			}
			role={dialog ? "img" : undefined}
			aria-label={dialog ? description : undefined}
		>
			{!dialog && <span className="sr-only">Score distribution. {description}</span>}
			{bins.map(({ score, count }) => (
				<span key={score} className="flex flex-col items-center gap-1">
					<span
						className={count ? "rounded-t-[1px]" : "bg-gray-400"}
						style={{
							width: dialog ? 10 : 3,
							height: count ? Math.max(2, Math.round((count * height) / peak)) : 1,
							backgroundColor: count ? scoreBarColor(score as Score) : undefined,
						}}
					/>
					{dialog && (
						<span className="text-[10px] leading-none font-normal text-gray-400 tabular-nums">
							{score}
						</span>
					)}
				</span>
			))}
		</span>
	)
}

function NumberInk({ score }: { score: number }) {
	return (
		<b
			className="font-extrabold"
			style={{ color: "color-mix(in srgb, " + getVibeColorValue(score as Score) + " 65%, white)" }}
		>
			{score}
		</b>
	)
}

export function MemberScoreLabel({
	line,
	bins,
	following,
	total,
	compact,
}: {
	line: NonNullable<TitleFollows["line"]>
	bins: Bins
	following: boolean
	total: number
	compact: boolean
}) {
	const { scores, run, remaining } = line
	return (
		<span className="flex flex-col gap-0.5 leading-tight whitespace-nowrap tabular-nums">
			<span className={compact ? "flex flex-col items-end gap-1" : "flex items-center gap-2"}>
				<span
					className={
						"flex items-center font-semibold text-white " +
						(compact
							? scores.length === 3
								? "gap-0.5 text-[10px]"
								: "gap-1 text-xs"
							: "gap-1 text-base")
					}
				>
					{following ? "Following" : total === 1 ? "Member" : "Members"}
					{scores.map((score, i) => (
						<span key={scoreSlots[i]} className="inline-flex items-center gap-0.5 sm:gap-1">
							{i > 0 && (
								<span className="text-[11px] font-normal text-gray-300 sm:text-xs">
									{run ? "to" : scores.length === 2 ? "and" : "·"}
								</span>
							)}
							<NumberInk score={score} />
						</span>
					))}
				</span>
				{total >= MIN_CHART_VOTES && <MemberScoreChart bins={bins} />}
			</span>
			{remaining && (
				<span
					className={compact ? "text-right text-[11px] text-gray-300" : "text-xs text-gray-300"}
				>
					{remaining.count} more{" "}
					{remaining.min === remaining.max ? "at" : compact ? "·" : "between"}{" "}
					<NumberInk score={remaining.min} />
					{remaining.min !== remaining.max && (
						<>
							{compact ? "–" : " and "}
							<NumberInk score={remaining.max} />
						</>
					)}
				</span>
			)}
		</span>
	)
}

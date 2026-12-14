import { FingerPrintIcon } from "@heroicons/react/20/solid"
import type { ProfileShell } from "~/domain/profile"
import { MATCH_BASIS_STEPS } from "~/domain/profile-taste"
import { inviteQuestion, type inviteMatch } from "~/domain/taste-invite"
import { isLikedScore } from "~/domain/taste-rules"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { MatchBasis } from "../MatchBasis"
import { ProfileAvatar } from "../ProfileAvatar"
import { matchColor } from "../match"
import { ScoreChip } from "../parts"
import type { Rated } from "./useInvite"

export function InviteMatch({
	count,
	match,
	handle,
	avatar,
}: {
	count: number
	match: ReturnType<typeof inviteMatch>
	handle: string
	avatar: ProfileShell["avatar"]
}) {
	const color = match ? matchColor(match.percent) : "#fbbf24"
	const next = MATCH_BASIS_STEPS.find((n) => n > count)
	return (
		<div
			aria-live="polite"
			className="space-y-3 rounded-2xl bg-gray-900 p-4 ring-1 ring-white/10 sm:p-6"
		>
			<div className="flex items-center gap-2 text-sm font-bold">
				<ProfileAvatar handle={handle} avatar={avatar} size="xs" />
				<span className="truncate">@{handle}</span>
				{match && count < 15 && <span className="ml-auto shrink-0 text-gray-300">First look</span>}
			</div>
			<div className="flex items-center gap-3">
				{match && (
					<div
						className="grid size-16 shrink-0 place-items-center rounded-full sm:size-20"
						style={{ background: `conic-gradient(${color} ${match.percent}%, #374151 0)` }}
					>
						<b className="grid size-[86%] place-items-center rounded-full bg-gray-900 font-display text-xl sm:text-2xl">
							{Math.round(match.percent)}%
						</b>
					</div>
				)}
				<div>
					<PageTitle className="text-balance text-2xl leading-tight sm:text-3xl">
						{match ? <span style={{ color }}>{match.tier}</span> : inviteQuestion}
					</PageTitle>
					<p className="mt-1 text-sm text-gray-300">
						{match
							? `Score agreement · ${match.close} within one point`
							: "Score five titles for a first look."}
					</p>
				</div>
			</div>
			<div>
				<div className="flex items-center justify-between gap-2 text-sm">
					<b>Confidence</b>
					{match ? (
						<MatchBasis shared={count} percent={match.percent} />
					) : (
						<span>{count} of 5 scored</span>
					)}
				</div>
				<div className="mt-2 flex gap-1.5" aria-hidden>
					{MATCH_BASIS_STEPS.map((n, i) => {
						const start = MATCH_BASIS_STEPS[i - 1] ?? 0
						const progress = Math.max(0, Math.min(1, (count - start) / (n - start)))
						return (
							<div key={n} className="flex-1 text-right text-xs text-gray-400">
								<div className="mb-1 h-1.5 overflow-hidden rounded-full bg-white/15">
									<div
										className="h-full transition-all"
										style={{ background: color, width: progress * 100 + "%" }}
									/>
								</div>
								{n}
							</div>
						)
					})}
				</div>
				<p className="text-sm text-gray-300">
					{!match
						? "The more you score, the clearer the match."
						: next
							? `${next - count} more for a firmer match`
							: "A single score makes little difference now."}
				</p>
			</div>
		</div>
	)
}

export function YourTaste({
	rated,
	member,
	handle,
}: {
	rated: Rated[]
	member: boolean
	handle: string
}) {
	const liked = rated.filter((t) => isLikedScore(t.yours)).length
	const love = rated.find((t) => t.yours >= 9 && t.score >= 9)
	const split = rated.find((t) => Math.abs(t.yours - t.score) >= 3)
	const last = rated[0]
	return (
		<div className="space-y-2 py-2 text-sm">
			<div className="flex items-center gap-2">
				<FingerPrintIcon className="size-6 text-amber-400" />
				<SectionHeading size="group">Your taste</SectionHeading>
				{last && (
					<span className="ml-auto text-gray-300">
						{liked} liked · {rated.length - liked} disliked
					</span>
				)}
			</div>
			<p className="text-gray-300">
				{member
					? "Each score goes straight to your profile and shapes your recommendations."
					: "Your scores stay in this browser until you save your taste."}
			</p>
			{rated.length >= 5 && (
				<>
					<div className="space-y-2 border-t border-white/10 py-2">
						<b>{last.title}</b>
						<div className="flex items-center gap-2">
							You <ScoreChip size="sm" score={last.yours} />{" "}
							<span className="truncate">@{handle}</span> <ScoreChip size="sm" score={last.score} />
						</div>
					</div>
					{love && (
						<p>
							<b className="text-green-400">You both love</b> {love.title}
						</p>
					)}
					{split && (
						<p>
							<b className="text-amber-300">{Math.abs(split.yours - split.score)} points apart</b>{" "}
							on {split.title}
						</p>
					)}
				</>
			)}
		</div>
	)
}

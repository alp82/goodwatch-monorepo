import { ArrowsRightLeftIcon, HeartIcon } from "@heroicons/react/24/outline"
import type { ReactNode } from "react"
import type { ProfileShell } from "~/domain/profile"
import { basisLabel, MATCH_BASIS_STEPS, MATCH_MIN_SHARED } from "~/domain/profile-taste"
import { inviteQuestion, type inviteMatch } from "~/domain/taste-invite"
import { isLikedScore } from "~/domain/taste-rules"
import { PageTitle, SectionHeading } from "~/ui/heading"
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
			className="space-y-4 rounded-2xl bg-gray-900 p-4 ring-1 ring-white/10 sm:p-5"
		>
			<div className="flex items-center gap-2 text-sm font-medium">
				<ProfileAvatar handle={handle} avatar={avatar} size="xs" />
				<span className="truncate">@{handle}</span>
				{match && count < MATCH_BASIS_STEPS[1] && (
					<span className="ml-auto shrink-0 text-gray-400">First look</span>
				)}
			</div>
			<div className="flex items-center gap-3">
				{match && (
					<div
						className="grid size-16 shrink-0 place-items-center rounded-full sm:size-18"
						style={{ background: `conic-gradient(${color} ${match.percent}%, #374151 0)` }}
					>
						<b className="grid size-[88%] place-items-center rounded-full bg-gray-900 font-display text-xl">
							{Math.round(match.percent)}%
						</b>
					</div>
				)}
				<div>
					{match && <p className="text-sm text-gray-400">Score agreement</p>}
					<PageTitle className="text-balance text-2xl leading-tight">
						{match ? match.tier : inviteQuestion}
					</PageTitle>
					<p className="text-sm text-gray-300">
						{match
							? `${match.close} of ${count} scores within one point`
							: "Score five titles for a first look. Keep scoring for a clearer match."}
					</p>
				</div>
			</div>
			<div className="border-t border-white/10 pt-3">
				<div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
					<span className="font-medium">Confidence</span>
					{match && <span className="sr-only">{basisLabel(count)}</span>}
					<span className="text-gray-300" aria-hidden={!!match && !next}>
						{!match
							? `${count} of ${MATCH_MIN_SHARED} scored`
							: next
								? `${next - count} more for a firmer match`
								: `${count} titles in common`}
					</span>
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
			</div>
		</div>
	)
}

const bothLove = (title: Rated) => title.yours >= 9 && title.score >= 9

function Highlight({ title }: { title: Rated }) {
	const love = bothLove(title)
	const Icon = love ? HeartIcon : ArrowsRightLeftIcon
	return (
		<div className="flex gap-2">
			<Icon className="mt-0.5 size-4 shrink-0 text-gray-400" aria-hidden />
			<div className="min-w-0">
				<p className="text-gray-400">
					{love ? "You both love" : `${Math.abs(title.yours - title.score)} points apart`}
				</p>
				<p className="text-pretty break-words">{title.title}</p>
			</div>
		</div>
	)
}

export function YourTaste({
	rated,
	member,
	handle,
	children,
}: {
	rated: Rated[]
	member: boolean
	handle: string
	children: ReactNode
}) {
	const liked = rated.filter((t) => isLikedScore(t.yours)).length
	const love = rated.find(bothLove)
	const split = rated.find((t) => Math.abs(t.yours - t.score) >= 3)
	const last = rated[0]
	return (
		<section className="space-y-4 rounded-2xl bg-white/5 p-4 text-sm ring-1 ring-white/10 sm:p-5">
			<div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
				<SectionHeading size="group">Your taste</SectionHeading>
				{last && (
					<span className="text-gray-300">
						{liked} liked · {rated.length - liked} disliked
					</span>
				)}
				<p className="w-full text-gray-400">
					{member
						? "Scores shape your profile and recommendations."
						: "Scores stay in this browser until you save them."}
				</p>
			</div>
			{rated.length >= MATCH_MIN_SHARED && (
				<>
					<div className="space-y-3 border-t border-white/10 pt-4">
						{last === love || last === split ? (
							<Highlight title={last} />
						) : (
							<p className="break-words font-medium">{last.title}</p>
						)}
						<dl className="grid grid-cols-2 divide-x divide-white/10 text-gray-300">
							<div className="flex items-center justify-between pr-5">
								<dt>You</dt>
								<dd>
									<ScoreChip size="sm" score={last.yours} />
								</dd>
							</div>
							<div className="flex items-center justify-between gap-2 pl-5">
								<dt className="truncate">@{handle}</dt>
								<dd>
									<ScoreChip size="sm" score={last.score} />
								</dd>
							</div>
						</dl>
					</div>
					<div className="space-y-3 border-t border-white/10 pt-4 empty:hidden">
						{love && love !== last && <Highlight title={love} />}
						{split && split !== last && <Highlight title={split} />}
					</div>
					<div className="flex flex-wrap items-center gap-x-5 gap-y-1">{children}</div>
				</>
			)}
		</section>
	)
}

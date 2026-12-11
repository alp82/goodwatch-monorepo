// PROTOTYPE - throwaway. Variant "Members on a title page": under a title's hero, "Members who loved it". People you
// follow come first with their scores and short notes; your taste neighbors come as one picture (how they scored it)
// rather than one neighbor's number; then everyone else whose scores are visible. Only visible scores count.
import { ChevronDownIcon } from "@heroicons/react/20/solid"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useState } from "react"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { ProfileCard } from "~/ui/profile/ProfileCard"
import { vibe } from "~/ui/profile/format"
import { FOCUS, type Member } from "../data"
import {
	EASE,
	Face,
	FollowButton,
	FollowsYouTag,
	MemberLink,
	TierWord,
	backdropUrl,
	matched,
	useIsFollowing,
} from "../kit"
import { ScorePill } from "../parts"

/** Below this many neighbors the picture of their scores says nothing; their names do. */
const PICTURE_MIN = 5

export default function TitleMembers({ members }: { members: Member[] }) {
	const isFollowing = useIsFollowing()
	const rated = members.filter((m) => m.focusScore != null)
	const followed = rated.filter(isFollowing)
	const neighbors = rated.filter((m) => !isFollowing(m) && matched(m) && m.percent >= 60)
	const others = rated.filter((m) => !followed.includes(m) && !neighbors.includes(m))
	const title = FOCUS.title

	return (
		<div className="pb-40">
			<div className="relative isolate overflow-hidden">
				<img
					src={backdropUrl(FOCUS.backdrop)}
					alt=""
					className="absolute inset-0 -z-10 size-full object-cover object-top opacity-40"
				/>
				<div className="absolute inset-0 -z-10 bg-linear-to-b from-gray-950/30 via-gray-950/70 to-gray-950" />
				<div className={`${WRAP} flex items-end gap-5 pt-16 pb-8 sm:gap-8 sm:pt-28`}>
					<div className="w-28 shrink-0 sm:w-44">
						<ProfileCard title={title} posterPriority="high" />
					</div>
					<div className="min-w-0 pb-2">
						<PageTitle className="text-3xl text-white sm:text-5xl">{title.title}</PageTitle>
						<p className="mt-1 text-gray-300">{title.year} · Movie</p>
						<p className="mt-3 max-w-xl text-sm text-gray-300 max-sm:hidden">{FOCUS.line}</p>
					</div>
				</div>
			</div>

			<div className={`${WRAP} mt-6`}>
				<p className="text-xs text-gray-500">
					Where to watch, scores and the rest of the title page stay as they are.
				</p>

				<section aria-labelledby="members-loved" className="mt-8 border-t border-white/10 pt-8">
					<SectionHeading id="members-loved">Members who loved it</SectionHeading>
					{rated.length === 0 ? (
						<p className="mt-2 max-w-xl text-gray-400">
							No member has shared a score for {title.title} yet. Score it and you're the first name
							here.
						</p>
					) : (
						<p className="mt-1 text-sm text-gray-400">{summary(rated, title.title)}</p>
					)}

					{followed.length > 0 && (
						<div className="mt-6">
							<p className="text-sm font-semibold text-gray-200">People you follow</p>
							<ul className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
								{followed.map((m) => (
									<FollowedCard key={m.handle} member={m} />
								))}
							</ul>
						</div>
					)}

					{neighbors.length > 0 && (
						<div className="mt-8">
							<p className="text-sm font-semibold text-gray-200">Your taste neighbors</p>
							{neighbors.length >= PICTURE_MIN && <NeighborPicture members={neighbors} />}
							<ul className="mt-2 -mx-3 grid grid-cols-1 md:grid-cols-2 md:gap-x-6">
								{neighbors.map((m) => (
									<ScoredRow key={m.handle} member={m} />
								))}
							</ul>
						</div>
					)}

					{others.length > 0 && <Others members={others} />}
				</section>
			</div>
		</div>
	)
}

function summary(rated: Member[], name: string) {
	const loved = rated.filter((m) => (m.focusScore ?? 0) >= 8).length
	if (rated.length === 1) return `One member has scored ${name} so far.`
	if (loved === rated.length) return `Every member who scored it loved it.`
	if (loved / rated.length >= 0.6) return `Most members who scored it loved it.`
	return `Members are split on this one.`
}

/** Someone you follow: face, score, their note when they wrote one. */
function FollowedCard({ member }: { member: Member }) {
	return (
		<li className="flex gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
			<MemberLink member={member} className="shrink-0 rounded-full">
				<Face handle={member.handle} color={member.color} px={40} />
			</MemberLink>
			<div className="min-w-0 flex-1">
				<p className="flex items-center gap-2">
					<MemberLink
						member={member}
						className="truncate font-semibold text-white hover:underline"
					/>
					{member.focusScore != null && <ScorePill score={member.focusScore} />}
				</p>
				{member.focusReview ? (
					<p className="mt-1 text-sm leading-relaxed text-gray-300">“{member.focusReview}”</p>
				) : (
					<p className="mt-1 text-sm text-gray-500">Scored it, no note.</p>
				)}
			</div>
		</li>
	)
}

function ScoredRow({ member }: { member: Member }) {
	return (
		<li className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.04]">
			<MemberLink member={member} className="shrink-0 rounded-full">
				<Face handle={member.handle} color={member.color} px={36} />
			</MemberLink>
			<div className="min-w-0 flex-1">
				<p className="flex items-center gap-2">
					<MemberLink
						member={member}
						className="truncate font-semibold text-white hover:underline"
					/>
					{member.focusScore != null && <ScorePill score={member.focusScore} />}
					<FollowsYouTag member={member} />
				</p>
				<p className="truncate text-sm text-gray-400">
					{member.focusReview ? (
						`“${member.focusReview}”`
					) : (
						<TierWord member={member} className="text-sm" />
					)}
				</p>
			</div>
			<FollowButton member={member} size="sm" />
		</li>
	)
}

/**
 * How your neighbors scored it, as one picture: a bar per score from 6 to 10 in the score colors, taller for more
 * people. The sentence says it in words first; hovering a bar names the count.
 */
function NeighborPicture({ members }: { members: Member[] }) {
	const still = useReducedMotion() ?? false
	const steps = [6, 7, 8, 9, 10]
	const counts = steps.map((s) => members.filter((m) => m.focusScore === s).length)
	const max = Math.max(...counts, 1)
	const high = members.filter((m) => (m.focusScore ?? 0) >= 8).length
	const words =
		high === members.length
			? `All ${members.length} of your neighbors who scored it gave it 8 or more.`
			: high / members.length >= 0.6
				? `${high} of the ${members.length} neighbors who scored it gave it 8 or more.`
				: `Your neighbors are split: ${high} of ${members.length} gave it 8 or more.`
	return (
		<div className="mt-3 flex flex-col gap-4 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/5 sm:flex-row sm:items-center sm:gap-8">
			<p className="max-w-xs text-gray-200">{words}</p>
			<div className="flex items-end gap-1.5 sm:w-72">
				{steps.map((s, i) => (
					<div
						key={s}
						className="group flex flex-1 flex-col items-center gap-1"
						title={`${counts[i]} scored it ${s}`}
					>
						<div className="relative h-16 w-full">
							<motion.div
								className="absolute inset-x-0 bottom-0 origin-bottom rounded-t-md"
								style={{
									background: vibe(s),
									height: `${Math.max(6, (counts[i] / max) * 100)}%`,
									opacity: counts[i] ? 1 : 0.2,
								}}
								initial={still ? false : { scaleY: 0 }}
								animate={{ scaleY: 1 }}
								transition={{ duration: 0.6, ease: EASE, delay: still ? 0 : i * 0.05 }}
							/>
						</div>
						<span className="text-xs font-semibold text-gray-500 tabular-nums group-hover:text-gray-200">
							{s}
						</span>
					</div>
				))}
			</div>
		</div>
	)
}

/** Everyone else: faces in a row, opening into the full list. */
function Others({ members }: { members: Member[] }) {
	const [open, setOpen] = useState(false)
	const still = useReducedMotion() ?? false
	return (
		<div className="mt-8">
			<button
				type="button"
				onClick={() => setOpen(!open)}
				aria-expanded={open}
				className="group flex items-center gap-3 rounded-full py-1 pr-3 text-left"
			>
				<span className="flex -space-x-2">
					{members.slice(0, 6).map((m) => (
						<span key={m.handle} className="rounded-full ring-2 ring-gray-950">
							<Face handle={m.handle} color={m.color} px={28} />
						</span>
					))}
				</span>
				<span className="text-sm font-semibold text-gray-300 group-hover:text-white">
					{members.length === 1
						? `@${members[0].handle} scored it too`
						: `${members.length} more members scored it`}
				</span>
				<ChevronDownIcon
					className={`size-5 text-gray-400 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
					aria-hidden
				/>
			</button>
			<AnimatePresence initial={false}>
				{open && (
					<motion.ul
						initial={still ? false : { opacity: 0, y: -8 }}
						animate={{ opacity: 1, y: 0 }}
						exit={still ? undefined : { opacity: 0, y: -8 }}
						transition={{ duration: 0.25, ease: EASE }}
						className="mt-2 -mx-3 grid grid-cols-1 md:grid-cols-2 md:gap-x-6"
					>
						{members.map((m) => (
							<ScoredRow key={m.handle} member={m} />
						))}
					</motion.ul>
				)}
			</AnimatePresence>
		</div>
	)
}

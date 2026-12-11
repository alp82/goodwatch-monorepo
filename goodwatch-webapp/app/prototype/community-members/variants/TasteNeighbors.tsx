// PROTOTYPE - throwaway. Variant "Neighbors on your Taste page": a section of /taste that groups the members closest
// to you by Compare tastes tier. Each neighbor shows what you both loved and one of their favorites you haven't seen.
// Round 2: a match from 5 titles in common, always said with its count ("Like-minded · 22 in common") and a meter that
// fills at 15, 30 and 50 (no extra words for small counts, Q27). A ladder shows one match firming up as the count grows.
import { ChevronDownIcon } from "@heroicons/react/20/solid"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useState } from "react"
import { type MatchTier, matchTier } from "~/domain/profile-taste"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { matchColor } from "~/ui/profile/match"
import { BASIS_STEPS, MIN_SHARED, type Member, t } from "../data"
import {
	EASE,
	Face,
	FollowButton,
	FollowsYouTag,
	MemberLink,
	Basis,
	SmallPoster,
	TierWord,
	matched,
	titleList,
	useYouHandle,
} from "../kit"
import { MemberRow, QuietPanel } from "../parts"

const FIRST_TIERS: MatchTier[] = ["Taste twins", "Like-minded", "Common ground"]
const LATER_TIERS: MatchTier[] = ["Some overlap", "Different worlds"]

const TIER_LINE: Record<MatchTier, string> = {
	"Taste twins": "You score titles almost the same way.",
	"Like-minded": "You agree far more often than not.",
	"Common ground": "Plenty in common, and enough apart to surprise you.",
	"Some overlap": "A few shared favorites, different habits.",
	"Different worlds": "You rarely agree. Good for finding what you'd never pick.",
}

export default function TasteNeighbors({ members }: { members: Member[] }) {
	const you = useYouHandle()
	const still = useReducedMotion() ?? false
	const [more, setMore] = useState(false)
	const sure = members.filter(matched).sort((a, b) => b.percent - a.percent)
	const few = members.filter((m) => !matched(m))
	const byTier = (tier: MatchTier) => sure.filter((m) => matchTier(m.percent) === tier)
	const later = LATER_TIERS.flatMap(byTier)

	return (
		<div className={`${WRAP} pt-8 pb-40 sm:pt-12`}>
			<Caption>Your taste</Caption>
			<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">
				Slow burns, wit, and big journeys
			</PageTitle>
			<p className="mt-2 max-w-2xl text-gray-400">
				Your taste portrait sits here today. The new section below it finds the members who see
				films the way you do.
			</p>

			<section aria-labelledby="neighbors" className="mt-12 border-t border-white/10 pt-10">
				<SectionHeading id="neighbors">Your taste neighbors</SectionHeading>
				<p className="mt-1 max-w-2xl text-sm text-gray-400">
					Members who score titles the way you do. A match needs {MIN_SHARED} titles you've both
					scored. Each one says how many it rests on, and the bar fills at 15, 30 and 50.
				</p>

				{members.length === 0 && (
					<div className="mt-6 max-w-2xl">
						<QuietPanel title="No neighbors yet">
							A neighbor shows up once another member has scored {MIN_SHARED} of the titles you
							scored. Every title you score makes that more likely.
							<div className="mt-4">
								<PrimaryButton
									to={`/u/${you}/scores/rate`}
									className="inline-flex h-10 items-center px-4 text-sm"
								>
									Score more titles
								</PrimaryButton>
							</div>
						</QuietPanel>
					</div>
				)}

				{sure.length === 1 && (
					<p className="mt-6 text-sm text-gray-300">
						Right now one member has scored {MIN_SHARED} or more of your titles. More join as people
						rate.
					</p>
				)}

				{FIRST_TIERS.map((tier) => {
					const group = byTier(tier)
					if (!group.length) return null
					return (
						<div key={tier} className="mt-8">
							<TierHeading tier={tier} count={group.length} />
							<ul
								className={`mt-3 grid grid-cols-1 gap-3 ${group.length > 1 ? "lg:grid-cols-2" : "max-w-2xl"}`}
							>
								{group.map((m) => (
									<NeighborCard key={m.handle} member={m} />
								))}
							</ul>
						</div>
					)
				})}

				{later.length > 0 && (
					<div className="mt-8">
						<button
							type="button"
							onClick={() => setMore(!more)}
							aria-expanded={more}
							className="inline-flex items-center gap-1.5 rounded-full px-1 text-sm font-semibold text-gray-300 hover:text-white"
						>
							{more ? "Hide" : "Show"} {later.length} {later.length === 1 ? "person" : "people"}{" "}
							with less in common
							<ChevronDownIcon
								className={`size-5 transition-transform duration-300 ${more ? "rotate-180" : ""}`}
								aria-hidden
							/>
						</button>
						<AnimatePresence initial={false}>
							{more && (
								<motion.div
									initial={still ? false : { opacity: 0, y: -8 }}
									animate={{ opacity: 1, y: 0 }}
									exit={still ? undefined : { opacity: 0, y: -8 }}
									transition={{ duration: 0.25, ease: EASE }}
								>
									{LATER_TIERS.map((tier) => {
										const group = byTier(tier)
										if (!group.length) return null
										return (
											<div key={tier} className="mt-6">
												<TierHeading tier={tier} count={group.length} />
												<ul className="mt-2 -mx-3 grid grid-cols-1 lg:grid-cols-2 lg:gap-x-6">
													{group.map((m) => (
														<MemberRow key={m.handle} member={m} />
													))}
												</ul>
											</div>
										)
									})}
								</motion.div>
							)}
						</AnimatePresence>
					</div>
				)}

				{few.length > 0 && (
					<div className="mt-10 flex flex-wrap items-center gap-3">
						<span className="flex -space-x-2">
							{few.slice(0, 5).map((m) => (
								<span key={m.handle} className="rounded-full ring-2 ring-gray-950">
									<Face handle={m.handle} color={m.color} px={28} />
								</span>
							))}
						</span>
						<p className="min-w-0 flex-1 text-sm text-gray-400">
							{few.length === 1 ? "1 more member has" : `${few.length} more members have`} scored
							fewer than {MIN_SHARED} of your titles. They get a match at {MIN_SHARED}.
						</p>
					</div>
				)}

				{members.length > 0 && <FirmsUp />}
			</section>
		</div>
	)
}

function TierHeading({ tier, count }: { tier: MatchTier; count: number }) {
	const mid = {
		"Taste twins": 94,
		"Like-minded": 82,
		"Common ground": 67,
		"Some overlap": 52,
		"Different worlds": 35,
	}[tier]
	return (
		<div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
			<h3 className="font-display text-xl font-bold" style={{ color: matchColor(mid) }}>
				{tier}
				<span className="ml-2 text-sm font-semibold text-gray-500 tabular-nums">{count}</span>
			</h3>
			<p className="text-sm text-gray-400">{TIER_LINE[tier]}</p>
		</div>
	)
}

/** A neighbor as a card: who, what you both loved (posters), and one of their favorites you haven't seen. */
function NeighborCard({ member }: { member: Member }) {
	const pick = member.pick ? t(member.pick.key) : null
	return (
		<li className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 transition-colors hover:bg-white/[0.06] sm:p-5">
			<div className="flex items-center gap-3">
				<MemberLink
					member={member}
					className="shrink-0 rounded-full transition-transform duration-200 hover:scale-105"
				>
					<Face handle={member.handle} color={member.color} px={48} />
				</MemberLink>
				<div className="min-w-0 flex-1">
					<MemberLink
						member={member}
						className="block truncate font-semibold text-white hover:underline"
					/>
					<p className="flex flex-wrap items-center gap-x-2 text-sm text-gray-400">
						<TierWord member={member} />
						<Basis shared={member.shared} percent={member.percent} short />
						<FollowsYouTag member={member} />
					</p>
				</div>
				<FollowButton member={member} size="sm" />
			</div>
			<div className="mt-4 flex flex-col gap-4 sm:flex-row sm:gap-5">
				<div className="min-w-0 flex-1">
					<p className="text-sm text-gray-300">
						You both loved <span className="text-white">{titleList(member.bothLoved)}</span>
					</p>
					<div className="mt-2 flex gap-2">
						{member.bothLoved.slice(0, 4).map((k) => (
							<SmallPoster key={k} k={k} w={52} />
						))}
					</div>
				</div>
				{pick && member.pick && (
					<div className="flex shrink-0 gap-3 border-white/10 max-sm:border-t max-sm:pt-4 sm:w-40 sm:flex-col sm:gap-0 sm:border-l sm:pl-5">
						<SmallPoster k={member.pick.key} w={52} className="sm:order-last sm:mt-2" />
						<div>
							<p className="text-sm text-gray-300">
								They love <span className="text-white">{pick.title}</span>
							</p>
							<p className="text-xs text-gray-500">
								You haven't seen it. It fits your {member.pick.why} side.
							</p>
						</div>
					</div>
				)}
			</div>
		</li>
	)
}

/** One match as the shared count grows: the words and the tier at 5, 15, 30 and 50 or more titles in common. */
const LADDER = [
	{ shared: 5, percent: 93, line: "A first read. One more score can still move it." },
	{ shared: 15, percent: 91, line: "The second step of the bar fills at 15 titles." },
	{
		shared: 30,
		percent: 86,
		line: "Matches start to hold around here, so a tier change now means something.",
	},
	{ shared: 50, percent: 84, line: "The bar is full. This is the match to trust." },
]

/** The same pair as they score more of the same titles: tier and words at each step. */
function FirmsUp() {
	return (
		<div className="mt-12 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6">
			<p className="font-semibold text-white">How a match firms up</p>
			<p className="mt-1 max-w-2xl text-sm text-gray-400">
				The same two people as they score more of the same titles. The tier can move while the count
				is small, and the count is always shown, so you can judge it yourself.
			</p>
			<ol className="mt-5 grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
				{LADDER.map((step, i) => (
					<li
						key={step.shared}
						className="border-white/10 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0"
					>
						<p className="text-xs font-semibold text-gray-500 tabular-nums">
							{i === BASIS_STEPS.length - 1
								? `${step.shared} or more titles`
								: `${step.shared} titles`}
						</p>
						<p className="mt-1 text-lg">
							<TierWord member={SAMPLE} shared={step.shared} percent={step.percent} />
						</p>
						<Basis
							shared={step.shared}
							percent={step.percent}
							className="mt-1 text-sm text-gray-300"
						/>
						<p className="mt-2 text-sm leading-relaxed text-gray-400">{step.line}</p>
					</li>
				))}
			</ol>
		</div>
	)
}

const SAMPLE: Member = {
	handle: "example",
	color: "slate",
	percent: 90,
	shared: 50,
	bothLoved: [],
	pick: null,
	youFollow: false,
	followsYou: false,
	ratedThisMonth: 0,
	finishedThisMonth: 0,
	played: null,
	focusScore: null,
	focusReview: null,
	list: null,
	seen: 0,
	since: "",
}

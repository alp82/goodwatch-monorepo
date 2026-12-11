// PROTOTYPE - throwaway. Variant "Follow on a profile": someone's profile with a quiet Follow button, the
// match next to the name, "how you know each other" in plain sentences, and their Followers / Following / Friends.
// Every member link in the prototype opens this variant for that member (?member=<handle>).
import { useSearchParams } from "@remix-run/react"
import { useState } from "react"
import { matchTier } from "~/domain/profile-taste"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { matchColor } from "~/ui/profile/match"
import { MEMBERS, type Member, t } from "../data"
import {
	Basis,
	Face,
	FollowButton,
	SmallPoster,
	YouFace,
	matched,
	titleList,
	useFollow,
} from "../kit"
import { MemberRow, QuietPanel } from "../parts"
import { ListCard } from "./MembersPage"

const PROFILE_TABS = ["Profile", "Taste", "Scores", "Lists"]

export default function ProfileFollow({ members }: { members: Member[] }) {
	const [params] = useSearchParams()
	const asked = MEMBERS.find((m) => m.handle === params.get("member"))
	// Default: someone who follows you and you don't follow back, so the page opens on "Follow back".
	const member = asked ?? MEMBERS.find((m) => m.handle === "kenji_watches") ?? MEMBERS[0]
	const others = members.filter((m) => m.handle !== member.handle)
	const { state } = useFollow(member)

	return (
		<div className="pb-40">
			<header className="relative isolate bg-linear-to-b from-gray-900/70 to-gray-950">
				<div className={`${WRAP} flex flex-wrap items-center gap-x-5 gap-y-4 py-6 sm:py-9`}>
					<span className="rounded-full ring-4 ring-gray-950">
						<Face handle={member.handle} color={member.color} px={88} />
					</span>
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
							<PageTitle className="truncate text-2xl text-white sm:text-4xl">
								@{member.handle}
							</PageTitle>
							<MatchTag member={member} />
						</div>
						<p className="mt-1 text-sm text-gray-400">
							Since {member.since}
							<span className="mx-2 text-gray-600">·</span>
							<b className="font-bold text-gray-100">{member.seen.toLocaleString("en-US")}</b> seen
							{state === "followsYou" || state === "friends" ? (
								<>
									<span className="mx-2 text-gray-600">·</span>
									<span className="text-gray-300">
										{state === "friends" ? "You follow each other" : "Follows you"}
									</span>
								</>
							) : null}
						</p>
					</div>
					<FollowButton member={member} className="max-sm:w-full" />
				</div>
				<nav aria-label="Profile" className={`${WRAP} flex gap-6 border-b border-white/10 text-sm`}>
					{PROFILE_TABS.map((tab, i) => (
						<span
							key={tab}
							className={`-mb-px border-b-2 py-3 font-semibold ${i === 0 ? "border-amber-400 text-white" : "border-transparent text-gray-400"}`}
						>
							{tab}
						</span>
					))}
				</nav>
			</header>

			<div
				className={`${WRAP} mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]`}
			>
				<div className="space-y-12">
					<KnowEachOther member={member} />
					{member.list && (
						<section aria-labelledby="their-lists">
							<SectionHeading id="their-lists">Share lists</SectionHeading>
							<ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
								<ListCard member={member} />
							</ul>
						</section>
					)}
				</div>
				<People member={member} others={others} />
			</div>

			<div className={`${WRAP} mt-14`}>
				<ButtonStates />
			</div>
		</div>
	)
}

/** The match in the header as the profile's chip shows it today, plus what it rests on: "86% · Like-minded · 96 in
 * common". Under 5 titles in common it says so instead. */
function MatchTag({ member }: { member: Member }) {
	if (!matched(member))
		return (
			<span className="inline-flex h-7 items-center rounded-full bg-white/[0.06] px-3 text-xs font-bold text-gray-300 ring-1 ring-white/10">
				{member.shared} {member.shared === 1 ? "title" : "titles"} in common, no match yet
			</span>
		)
	return (
		<span className="inline-flex min-h-7 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-2xl bg-gray-950 bg-linear-to-r from-amber-400/20 to-violet-400/15 px-3 py-1 text-xs font-bold whitespace-nowrap sm:rounded-full text-amber-200 ring-1 ring-amber-300/35">
			<b className="font-black tabular-nums" style={{ color: matchColor(member.percent) }}>
				{member.percent}%
			</b>
			<span className="text-amber-200/50">·</span>
			{matchTier(member.percent)}
			{/* On phones the count wraps under the tier, so this dot would dangle. */}
			<span className="text-amber-200/50 max-sm:hidden">·</span>
			<Basis
				shared={member.shared}
				percent={member.percent}
				short
				className="font-semibold text-amber-100/80 max-sm:basis-full"
			/>
		</span>
	)
}

/** Why this person matters to you, as sentences: played together, taste, lists. */
function KnowEachOther({ member }: { member: Member }) {
	const lines: { key: string; text: React.ReactNode; posters?: string[] }[] = []
	if (member.played)
		lines.push({
			key: "played",
			text: (
				<>
					You played together in {member.played.where} {member.played.when} and landed on{" "}
					<b className="text-white">{t(member.played.picked)?.title}</b>.
				</>
			),
			posters: [member.played.picked],
		})
	if (matched(member) && member.bothLoved.length)
		lines.push({
			key: "taste",
			text: (
				<>
					You're <b style={{ color: matchColor(member.percent) }}>{matchTier(member.percent)}</b>,
					from {member.shared} titles you've both scored. You both loved{" "}
					{titleList(member.bothLoved)}.
				</>
			),
			posters: member.bothLoved.slice(0, 4),
		})
	else if (member.bothLoved.length)
		lines.push({
			key: "early",
			text: (
				<>
					You've both scored {member.shared} of the same titles. A match shows at 5. You both loved{" "}
					{titleList(member.bothLoved)}.
				</>
			),
			posters: member.bothLoved.slice(0, 3),
		})
	if (member.pick)
		lines.push({
			key: "pick",
			text: (
				<>
					They gave <b className="text-white">{t(member.pick.key)?.title}</b> a 10, and you haven't
					seen it. It fits your {member.pick.why} side.
				</>
			),
			posters: [member.pick.key],
		})
	return (
		<section aria-labelledby="know">
			<SectionHeading id="know">You and @{member.handle}</SectionHeading>
			<ul className="mt-4 divide-y divide-white/10 rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
				{lines.map((l) => (
					<li key={l.key} className="flex items-center gap-4 p-4">
						<p className="min-w-0 flex-1 text-sm leading-relaxed text-gray-300">{l.text}</p>
						{l.posters && (
							<div className="flex shrink-0 gap-1.5">
								{l.posters.map((k, i) => (
									<SmallPoster key={k} k={k} w={40} className={i > 0 ? "max-sm:hidden" : ""} />
								))}
							</div>
						)}
					</li>
				))}
			</ul>
		</section>
	)
}

/** Their followers, who they follow, and friends (following each other), from the crowd switch. */
function People({ member, others }: { member: Member; others: Member[] }) {
	const [tab, setTab] = useState("followers")
	const { youFollow } = useFollow(member)
	// You are in their lists too: in Followers when you follow them, in Following when they follow you.
	const you = {
		followers: youFollow,
		following: member.followsYou,
		friends: youFollow && member.followsYou,
	}
	// Made up, but stable: followers are the first two-thirds of the crowd, following every other one.
	const followers = others.filter((_, i) => i % 3 !== 2)
	const following = others.filter((_, i) => i % 2 === 0)
	const friends = followers.filter((m) => following.includes(m))
	const list = { followers, following, friends }[tab] ?? []
	const youHere = you[tab as keyof typeof you] ?? false
	const empty = {
		followers: `Nobody follows @${member.handle} yet.`,
		following: `@${member.handle} doesn't follow anyone yet.`,
		friends: `Friends are people who follow each other. @${member.handle} has none yet.`,
	}[tab]
	return (
		<section aria-labelledby="people">
			<SectionHeading id="people">People</SectionHeading>
			<SegmentedTabs
				className="mt-3"
				label="Their people"
				value={tab}
				onChange={setTab}
				tabs={[
					{ key: "followers", label: "Followers", count: followers.length + Number(you.followers) },
					{ key: "following", label: "Following", count: following.length + Number(you.following) },
					{ key: "friends", label: "Friends", count: friends.length + Number(you.friends) },
				]}
			/>
			{list.length || youHere ? (
				<ul className="mt-3 -mx-3">
					{youHere && (
						<li className="flex items-center gap-3 rounded-xl px-2 py-2">
							<YouFace px={36} />
							<span className="font-semibold text-white">You</span>
						</li>
					)}
					{list.slice(0, 8).map((m) => (
						<MemberRow key={m.handle} member={m} dense />
					))}
					{list.length > 8 && (
						<li className="px-3 pt-2 text-sm text-gray-400">and {list.length - 8} more</li>
					)}
				</ul>
			) : (
				<p className="mt-3 text-sm text-gray-400">{empty}</p>
			)}
		</section>
	)
}

/** Prototype-only: the button's four states side by side, so they can be judged together. */
function ButtonStates() {
	const sample = (handle: string, youFollow: boolean, followsYou: boolean): Member => ({
		...MEMBERS[0],
		handle,
		youFollow,
		followsYou,
	})
	const states: [string, Member, string][] = [
		["Not following", sample("state-none", false, false), "One-way: they don't need to accept."],
		["They follow you", sample("state-back", false, true), "Same button, says Follow back."],
		["You follow them", sample("state-following", true, false), "Hover says Unfollow."],
		["Both follow", sample("state-friends", true, true), "Following each other counts as friends."],
	]
	return (
		<QuietPanel title="The Follow button's four states (prototype note)">
			<ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
				{states.map(([label, m, note]) => (
					<li key={label} className="space-y-2">
						<Caption>{label}</Caption>
						<FollowButton member={m} size="sm" />
						<p className="text-xs text-gray-500">{note}</p>
					</li>
				))}
			</ul>
			<p className="mt-4 text-xs text-gray-500">
				The button is quiet grey everywhere, the profile included, so a page of people never turns
				amber. Rows add a small "Follows you" tag next to the handle.
			</p>
		</QuietPanel>
	)
}

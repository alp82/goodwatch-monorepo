// PROTOTYPE - throwaway. Variant "A Members page": one page for finding people. Search by handle on top, then
// the people closest to your taste, the people you played with, a monthly board, and members' share lists.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useState } from "react"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { type Member, t } from "../data"
import {
	EASE,
	Face,
	MemberLink,
	SmallPoster,
	YouFace,
	trusted,
	useIsFollowing,
	useYouHandle,
} from "../kit"
import { HandleSearch, MemberRow, QuietPanel, matchHandles } from "../parts"

const YOURS = { rated: 18, finished: 1 }

export default function MembersPage({ members }: { members: Member[] }) {
	const [query, setQuery] = useState("")
	const still = useReducedMotion() ?? false
	const found = matchHandles(members, query)
	const neighbors = [...members]
		.filter(trusted)
		.sort((a, b) => b.percent - a.percent)
		.slice(0, 5)
	const played = members.filter((m) => m.played)
	const lists = members.filter((m) => m.list)

	return (
		<div className={`${WRAP} pt-8 pb-40 sm:pt-12`}>
			<div className="max-w-2xl">
				<PageTitle className="text-3xl text-white sm:text-4xl">Members</PageTitle>
				<p className="mt-2 text-gray-400">
					People who score films the way you do, people you've watched with, and the lists they
					make.
				</p>
				<div className="mt-6">
					<HandleSearch value={query} onChange={setQuery} />
				</div>
				<AnimatePresence initial={false}>
					{query.trim() && (
						<motion.div
							key="results"
							initial={still ? false : { opacity: 0, y: -6 }}
							animate={{ opacity: 1, y: 0 }}
							exit={still ? undefined : { opacity: 0, y: -6 }}
							transition={{ duration: 0.2, ease: EASE }}
							className="mt-2 rounded-2xl bg-gray-900/80 p-1.5 ring-1 ring-white/10"
						>
							{found.length ? (
								<ul>
									{found.slice(0, 6).map((m) => (
										<MemberRow key={m.handle} member={m} dense />
									))}
								</ul>
							) : (
								<p className="px-3 py-3 text-sm text-gray-400">
									Nobody goes by <b className="text-gray-200">@{query.trim().replace(/^@/, "")}</b>.
									Handles are written as people chose them, like @mara.k.
								</p>
							)}
						</motion.div>
					)}
				</AnimatePresence>
			</div>

			{members.length === 0 ? (
				<div className="mt-12 max-w-2xl">
					<QuietPanel title="Nobody to show you yet">
						<ul className="mt-2 space-y-2">
							<li>
								<b className="text-gray-200">Taste neighbors</b> appear once another member has
								scored about 30 of the titles you scored.
							</li>
							<li>
								<b className="text-gray-200">People you played with</b> appear after a YepWatch room
								or a Discord /together pick.
							</li>
							<li>
								<b className="text-gray-200">This month's board</b> fills as members rate.
							</li>
						</ul>
					</QuietPanel>
				</div>
			) : (
				<div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
					<section aria-labelledby="closest">
						<SectionHeading id="closest">Closest to your taste</SectionHeading>
						<p className="mt-1 text-sm text-gray-400">Matched on the titles you've both scored.</p>
						{neighbors.length ? (
							<ul className="mt-4 -mx-3">
								{neighbors.map((m) => (
									<MemberRow key={m.handle} member={m} posters={m.bothLoved} />
								))}
							</ul>
						) : (
							<div className="mt-4">
								<QuietPanel title="Too early to match anyone">
									The people here have scored fewer than 30 of your titles so far. Matches firm up
									as you both rate.
								</QuietPanel>
							</div>
						)}
						<div className="mt-12">
							<MonthBoard members={members} />
						</div>
					</section>

					<div className="space-y-12">
						<section aria-labelledby="played">
							<SectionHeading id="played">You played together</SectionHeading>
							{played.length ? (
								<ul className="mt-3 -mx-3">
									{played.map((m) => (
										<MemberRow
											key={m.handle}
											member={m}
											line={`${m.played?.where}, ${m.played?.when} · ${t(m.played?.picked ?? "")?.title}`}
										/>
									))}
								</ul>
							) : (
								<p className="mt-2 text-sm text-gray-400">
									Pick something together in a YepWatch room or with /together on Discord, and they
									show up here.
								</p>
							)}
						</section>
					</div>
				</div>
			)}

			{lists.length > 0 && (
				<section aria-labelledby="lists" className="mt-14">
					<SectionHeading id="lists">Share lists by members</SectionHeading>
					<p className="mt-1 text-sm text-gray-400">Every list leads to the person who made it.</p>
					<ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
						{lists.slice(0, 6).map((m) => (
							<ListCard key={m.handle} member={m} />
						))}
					</ul>
				</section>
			)}
		</div>
	)
}

/** A share list as a card: its posters in a row, its name, and its maker with a way to their profile. */
export function ListCard({ member }: { member: Member }) {
	const list = member.list
	if (!list) return null
	return (
		<li className="group rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 transition-colors hover:bg-white/[0.06]">
			<div className="flex gap-2">
				{list.keys.slice(0, 4).map((k) => (
					<SmallPoster
						key={k}
						k={k}
						w={64}
						className="max-sm:!w-[22%] max-sm:!h-auto max-sm:aspect-[2/3]"
					/>
				))}
			</div>
			<p className="mt-3 font-semibold text-white">{list.name}</p>
			<p className="mt-1 flex items-center gap-2 text-sm text-gray-400">
				<Face handle={member.handle} color={member.color} px={20} />
				<span>
					by <MemberLink member={member} className="font-semibold text-gray-200 hover:underline" />
					<span className="text-gray-600"> · </span>
					{list.count} titles
				</span>
			</p>
		</li>
	)
}

/** Most rated this month, among the people you follow or everyone, with you in it. */
export function MonthBoard({
	members,
	title = "Most rated this month",
	metric = "rated",
	id = "board",
}: {
	members: Member[]
	title?: string
	metric?: "rated" | "finished"
	id?: string
}) {
	const isFollowing = useIsFollowing()
	const you = useYouHandle()
	const [scope, setScope] = useState<"following" | "everyone">("following")
	const pool = scope === "following" ? members.filter(isFollowing) : members
	const rows = [
		...pool.map((m) => ({
			member: m as Member | null,
			handle: m.handle,
			n: metric === "rated" ? m.ratedThisMonth : m.finishedThisMonth,
		})),
		{ member: null, handle: you, n: YOURS[metric] },
	]
		.filter((r) => r.n > 0 || r.member === null)
		.sort((a, b) => b.n - a.n)
		.slice(0, 6)
	const yourPlace = rows.findIndex((r) => r.member === null) + 1
	return (
		<section aria-labelledby={id}>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<SectionHeading id={id}>{title}</SectionHeading>
				<SegmentedTabs
					label="Whose ratings"
					value={scope}
					onChange={(k) => setScope(k as typeof scope)}
					tabs={[
						{ key: "following", label: "People you follow" },
						{ key: "everyone", label: "Everyone" },
					]}
				/>
			</div>
			{rows.length === 1 ? (
				<p className="mt-3 text-sm text-gray-400">
					{scope === "following"
						? "Follow a few people to see how your month compares. You're on the board alone for now."
						: "Nobody else is on the board this month yet."}
				</p>
			) : (
				<p className="mt-1 text-sm text-gray-400">
					{yourPlace === 1 ? "You're ahead this month." : `You're number ${yourPlace} so far.`}
				</p>
			)}
			<ol className="mt-3 -mx-3">
				{rows.map((r, i) => (
					<li
						key={r.handle}
						className={`flex items-center gap-3 rounded-xl px-3 py-2 ${r.member ? "" : "bg-white/[0.06]"}`}
					>
						<span className="w-5 text-right text-sm font-bold text-gray-500 tabular-nums">
							{i + 1}
						</span>
						{r.member ? (
							<Face handle={r.member.handle} color={r.member.color} px={32} />
						) : (
							<YouFace px={32} />
						)}
						<span className="min-w-0 flex-1 truncate font-semibold text-white">
							{r.member ? <MemberLink member={r.member} className="hover:underline" /> : <>You</>}
						</span>
						<span className="text-sm text-gray-400 tabular-nums">
							{r.n} {metric === "rated" ? "rated" : "finished"}
						</span>
					</li>
				))}
			</ol>
		</section>
	)
}

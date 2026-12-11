// PROTOTYPE - throwaway. Variant "Search and monthly boards": the site search finds members by handle next to titles
// (a Members group in the results), and a page of monthly boards compares you with the people you follow or everyone.
import { Link } from "@remix-run/react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useState } from "react"
import { Caption } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { type Member, TITLES } from "../data"
import { EASE, SmallPoster } from "../kit"
import { HandleSearch, MemberRow, matchHandles } from "../parts"
import { MonthBoard } from "./MembersPage"

export default function SearchBoards({ members }: { members: Member[] }) {
	const [query, setQuery] = useState("ma")
	const still = useReducedMotion() ?? false
	const q = query.trim().replace(/^@/, "").toLowerCase()
	const people = matchHandles(members, query)
	const titles = q
		? Object.values(TITLES)
				.filter((title) => title.title.toLowerCase().includes(q))
				.slice(0, 3)
		: []
	const handleFirst = query.trim().startsWith("@")

	const membersGroup = (
		<div key="members">
			<Caption className="px-3 pt-2">Members</Caption>
			{people.length ? (
				<ul className="mt-1">
					{people.slice(0, 4).map((m) => (
						<MemberRow key={m.handle} member={m} dense />
					))}
				</ul>
			) : (
				<p className="px-3 py-2 text-sm text-gray-400">No member handle matches “{q}”.</p>
			)}
		</div>
	)
	const titlesGroup = titles.length ? (
		<div key="titles">
			<Caption className="px-3 pt-2">Movies and shows</Caption>
			<ul className="mt-1">
				{titles.map((title) => (
					<li key={title.key}>
						<Link
							to={title.href}
							className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.04]"
						>
							<SmallPoster k={title.key} w={28} link={false} />
							<span className="min-w-0 flex-1 truncate font-semibold text-white">
								{title.title}
							</span>
							<span className="text-sm text-gray-500">{title.year}</span>
						</Link>
					</li>
				))}
			</ul>
		</div>
	) : null

	return (
		<div className={`${WRAP} pt-8 pb-40 sm:pt-12`}>
			<div className="max-w-2xl">
				<Caption>Site search</Caption>
				<p className="mt-1 text-sm text-gray-400">
					The search in the header, with members as one more kind of result. Type a handle, or start
					with @ to put members first.
				</p>
				<div className="mt-4">
					<HandleSearch
						value={query}
						onChange={setQuery}
						placeholder="Search movies, shows, people and members"
					/>
				</div>
				<AnimatePresence initial={false}>
					{q && (
						<motion.div
							key="results"
							initial={still ? false : { opacity: 0, y: -6 }}
							animate={{ opacity: 1, y: 0 }}
							exit={still ? undefined : { opacity: 0, y: -6 }}
							transition={{ duration: 0.2, ease: EASE }}
							className="mt-2 space-y-1 rounded-2xl bg-gray-900/90 p-1.5 pb-2 shadow-2xl ring-1 ring-white/10"
						>
							{handleFirst ? [membersGroup, titlesGroup] : [titlesGroup, membersGroup]}
						</motion.div>
					)}
				</AnimatePresence>
			</div>

			<div className="mt-16 border-t border-white/10 pt-10">
				<PageTitle as="h2" className="text-2xl text-white sm:text-3xl">
					December so far
				</PageTitle>
				<p className="mt-1 max-w-2xl text-sm text-gray-400">
					Boards reset on the first of the month. Start with the people you follow; Everyone is one
					tap away.
				</p>
				<div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-2">
					<MonthBoard members={members} id="board-rated" />
					<MonthBoard
						members={members}
						metric="finished"
						title="Shows finished"
						id="board-finished"
					/>
				</div>
			</div>
		</div>
	)
}

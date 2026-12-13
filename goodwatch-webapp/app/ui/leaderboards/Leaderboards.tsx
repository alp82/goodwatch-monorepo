// Leaderboards as one self-contained section (#824): the Community page places it; for now its own page shows it.
// One category set, a date range that keeps the boards moving (opens on This month), and never how many titles
// someone scored.
import { Link } from "@remix-run/react"
import { type ReactNode, createContext, useContext, useState } from "react"
import {
	type Board,
	type BoardRow,
	CATEGORIES,
	type CategoryKey,
	DEFAULT_RANGE,
	RANGE_LABELS,
	RANGES,
	type Range,
	amount,
} from "~/domain/leaderboards"
import type { BoardFaces, RangeBoards } from "~/server/leaderboards/page.server"
import { FollowButton } from "~/ui/community/FollowButton"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PageTitle } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { Segmented } from "~/ui/selection/Segmented"

const ORD = ["1st", "2nd", "3rd"]
export const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`
const NO_FACES: BoardFaces = { byHandle: {}, you: null }
const Faces = createContext<BoardFaces>(NO_FACES)
const INITIAL = { url: null, color: "amber" } as const

/** A member's chosen picture, small; `null` is the viewer ("You"). */
function Face({ handle }: { handle: string | null }) {
	const faces = useContext(Faces)
	if (handle === null)
		return (
			<ProfileAvatar
				handle={faces.you?.handle ?? "You"}
				avatar={faces.you?.avatar ?? INITIAL}
				size="xs"
			/>
		)
	return <ProfileAvatar handle={handle} avatar={faces.byHandle[handle] ?? INITIAL} size="xs" />
}

export function Quiet({ children }: { children: ReactNode }) {
	return (
		<div className="rounded-2xl bg-white/[0.035] p-5 text-sm text-gray-300 ring-1 ring-white/10">
			{children}
		</div>
	)
}

export function BoardLine({
	r,
	words,
	action,
}: {
	r: BoardRow
	words: (n: number) => string
	action?: ReactNode
}) {
	return (
		<li
			className={`flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 ${r.you ? "bg-white/[0.06] ring-1 ring-white/15" : ""}`}
		>
			<span
				className={`w-9 shrink-0 text-sm font-black tabular-nums ${r.rank === 1 ? "text-white" : "text-gray-500"}`}
			>
				{ordinal(r.rank)}
			</span>
			<Face handle={r.handle} />
			{/* With an action (Follow) the value moves under the name, so a phone keeps the handle readable. */}
			<span className={`flex min-w-0 flex-1 ${action ? "flex-col" : "items-center gap-3"}`}>
				{r.handle ? (
					<Link
						to={`/u/${r.handle}`}
						className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-100 hover:text-white hover:underline"
					>
						@{r.handle}
					</Link>
				) : (
					<span className="min-w-0 flex-1 truncate text-sm font-bold text-white">You</span>
				)}
				<span
					className={`shrink-0 tabular-nums ${action ? "text-xs text-gray-400" : "text-sm text-gray-300"}`}
				>
					{words(r.value)}
				</span>
			</span>
			{action}
		</li>
	)
}

function EveryoneBoard({
	board,
	words,
	range,
	onMonth,
}: {
	board: Board
	words: (n: number) => string
	range: Range
	onMonth: () => void
}) {
	const when = RANGE_LABELS[range].toLowerCase()
	if (board.state === "small")
		return (
			<Quiet>
				<p>Not enough members on this board {when} yet.</p>
				{range !== "month" && (
					<button
						type="button"
						onClick={onMonth}
						className="mt-2 font-semibold text-amber-300 underline-offset-4 hover:underline"
					>
						See this month
					</button>
				)}
				{board.mine && (
					<p className="mt-2 text-gray-400">
						You have {words(board.mine.value)} {when}.
					</p>
				)}
			</Quiet>
		)
	const mineOutside = board.mine && !board.rows.some((r) => r.you)
	return (
		<ol className="flex flex-col">
			{board.rows.map((r) => (
				<BoardLine key={r.handle ?? "you"} r={r} words={words} />
			))}
			{mineOutside && board.mine && (
				<>
					<li className="py-1 pl-4 text-gray-600" aria-hidden>
						⋯
					</li>
					<BoardLine r={board.mine} words={words} />
				</>
			)}
		</ol>
	)
}

type Following = NonNullable<RangeBoards["following"]>

/** Nobody followed: Everyone's top three with Follow, when that board has enough members to name anyone. */
function Suggestions({ board, words }: { board: Board; words: (n: number) => string }) {
	const top = board.state === "ok" ? board.rows.filter((r) => !r.you && r.handle).slice(0, 3) : []
	return (
		<Quiet>
			<p>You don't follow anyone yet, so this board would only have you on it.</p>
			{top.length ? (
				<>
					<p className="mt-1 text-gray-400">
						Here's who leads Everyone: follow one and they show up here.
					</p>
					<ol className="mt-4 flex flex-col gap-1">
						{top.map((r) => (
							<BoardLine
								key={r.handle}
								r={r}
								words={words}
								action={<FollowButton handle={r.handle ?? ""} state="none" size="sm" />}
							/>
						))}
					</ol>
				</>
			) : (
				<p className="mt-1 text-gray-400">
					Follow members from their profiles, or from Similar taste on your Taste page.
				</p>
			)}
		</Quiet>
	)
}

/** One person followed: a side-by-side per category, not a table of two. */
function SideBySide({
	them,
	following,
	range,
}: {
	them: string
	following: Following
	range: Range
}) {
	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-3">
				<Face handle={null} />
				<Face handle={them} />
				<p className="text-sm text-gray-200">
					You and <b className="text-white">@{them}</b>, {RANGE_LABELS[range].toLowerCase()}
				</p>
			</div>
			<ul className="divide-y divide-white/10 rounded-2xl bg-white/[0.035] px-4 ring-1 ring-white/10">
				{CATEGORIES.map((c) => {
					const board = following[c.key]
					const you = board.entries.find((e) => e.you)?.value ?? 0
					const other = board.entries.find((e) => e.handle === them)
					const fmt = (n: number) => (n === 0 ? "none" : amount(c, n))
					const lead = !other
						? null
						: you === other.value
							? "level"
							: you > other.value
								? "you lead"
								: `@${them} leads`
					return (
						<li
							key={c.key}
							className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
						>
							<span className="font-semibold text-gray-100">{c.tab}</span>
							<span className="text-gray-300 tabular-nums">
								You {fmt(you)} · @{them} {other ? fmt(other.value) : "keeps this private"}
								{lead && (
									<>
										{" "}
										· <span className="font-semibold text-white">{lead}</span>
									</>
								)}
							</span>
						</li>
					)
				})}
			</ul>
		</div>
	)
}

/** Where you stand among people you follow: the two categories where you place best, in one sentence. */
function Standing({
	following,
	people,
	title,
}: {
	following: Following
	people: number
	title: string
}) {
	const places = CATEGORIES.map((c) => ({
		c,
		rank: following[c.key].rows.find((r) => r.you)?.rank,
	}))
		.filter((p): p is { c: (typeof CATEGORIES)[number]; rank: number } => p.rank != null)
		.sort((a, b) => a.rank - b.rank)
		.slice(0, 2)
	if (!places.length) return null
	return (
		<p className="text-lg text-gray-200">
			{title}, among the {people} people you follow, you're{" "}
			{places.map((p, i) => (
				<span key={p.c.key}>
					{i > 0 && " and "}
					<b className="text-white">{ordinal(p.rank)}</b> at {p.c.tab.toLowerCase()}
				</span>
			))}
			.
		</p>
	)
}

function FollowingTable({
	board,
	words,
	range,
}: {
	board: Following[CategoryKey]
	words: (n: number) => string
	range: Range
}) {
	const when = RANGE_LABELS[range].toLowerCase()
	const mine = board.rows.find((r) => r.you)
	const others = board.rows.filter((r) => !r.you)
	return (
		<ol className="flex flex-col">
			{board.rows.map((r) => (
				<BoardLine key={r.handle ?? "you"} r={r} words={words} />
			))}
			{!others.length && (
				<li className="px-3 pt-3 text-sm text-gray-400">
					Nobody you follow is on this board {when} yet.
				</li>
			)}
			{!mine && (
				<li className="px-3 pt-3 text-sm text-gray-400">You're not on this board {when} yet.</li>
			)}
		</ol>
	)
}

type Scope = "following" | "everyone"

export interface LeaderboardsProps {
	ranges: Record<Range, RangeBoards>
	signedIn: boolean
	/** Handles of the people you follow who may be named to you. */
	people: string[]
	faces: BoardFaces
}

export function Leaderboards({ ranges, signedIn, people, faces }: LeaderboardsProps) {
	const [range, setRange] = useState<Range>(DEFAULT_RANGE)
	const [scope, setScope] = useState<Scope>(signedIn && people.length ? "following" : "everyone")
	const [catKey, setCatKey] = useState<CategoryKey>(CATEGORIES[0].key)
	const cat = CATEGORIES.find((c) => c.key === catKey) ?? CATEGORIES[0]
	const words = (n: number) => amount(cat, n)
	const current = ranges[range]
	const following = scope === "following" ? current.following : null
	return (
		<Faces.Provider value={faces}>
			<section aria-labelledby="leaderboards" className="flex max-w-3xl flex-col gap-7">
				<div>
					<PageTitle id="leaderboards" className="text-3xl text-white sm:text-4xl">
						Leaderboards
					</PageTitle>
					<p className="mt-1 text-sm text-gray-400">
						Reviews, good calls, share lists, shows seen through and hidden gems. Never how many
						titles someone scored.
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<Segmented<Range>
						label="Date range"
						value={range}
						onChange={setRange}
						options={RANGES.map((key) => ({ key, label: RANGE_LABELS[key] }))}
					/>
					{signedIn && (
						<Segmented<Scope>
							label="Whose board"
							size="sm"
							value={scope}
							onChange={setScope}
							options={[
								{ key: "following", label: "People you follow", count: people.length },
								{ key: "everyone", label: "Everyone" },
							]}
						/>
					)}
				</div>
				{following && people.length > 1 && (
					<Standing following={following} people={people.length} title={current.title} />
				)}
				{following && people.length === 1 ? (
					<SideBySide them={people[0]} following={following} range={range} />
				) : (
					<>
						<div className="flex flex-col gap-2">
							<SegmentedTabs
								label="Category"
								className="flex-wrap"
								value={cat.key}
								onChange={(key) => setCatKey(key as CategoryKey)}
								tabs={CATEGORIES.map((c) => ({ key: c.key, label: c.tab }))}
							/>
							<p className="text-sm text-gray-400">{cat.line}</p>
						</div>
						{following && !people.length ? (
							<Suggestions board={current.everyone[cat.key]} words={words} />
						) : following ? (
							<FollowingTable board={following[cat.key]} words={words} range={range} />
						) : (
							<EveryoneBoard
								board={current.everyone[cat.key]}
								words={words}
								range={range}
								onMonth={() => setRange("month")}
							/>
						)}
					</>
				)}
				<p className="text-sm text-gray-400">
					{range === "month" ? `${current.title}. ` : ""}
					{current.resets}
					{scope === "everyone" &&
						current.active != null &&
						` ${current.active} members were active ${RANGE_LABELS[range].toLowerCase()}.`}{" "}
					Members who keep a part to themselves don't appear on its board.
					{!signedIn && (
						<>
							{" "}
							<Link
								to="/sign-in?redirectTo=%2Fcommunity%2Fleaderboards"
								className="text-amber-300 hover:underline"
							>
								Sign in
							</Link>{" "}
							to compare with the people you follow.
						</>
					)}
				</p>
			</section>
		</Faces.Provider>
	)
}

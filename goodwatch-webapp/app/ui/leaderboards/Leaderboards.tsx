// One category set, a date range that keeps the boards moving (opens on This month), and never how many titles
// someone scored. Each board is a podium (Podium.tsx); one person followed is a head-to-head.
import { CommunitySignIn } from "~/ui/community/CommunitySignIn"
import { type ReactNode, useState } from "react"
import {
	type Board,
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
import { Segmented } from "~/ui/selection/Segmented"
import { CategoryIcon, hueOf } from "./marks"
import { type BoardView, Face, Faces, PodiumBoard, PodiumStage } from "./Podium"

export function Quiet({ children }: { children: ReactNode }) {
	return (
		<div className="rounded-2xl bg-white/[0.035] p-5 text-sm text-gray-300 ring-1 ring-white/10">
			{children}
		</div>
	)
}

function EveryoneBoard({
	board,
	view,
	onMonth,
}: {
	board: Board
	view: BoardView
	onMonth: () => void
}) {
	const when = RANGE_LABELS[view.range].toLowerCase()
	if (board.state === "small")
		return (
			<Quiet>
				<p>Not enough members on this board {when} yet.</p>
				{view.range !== "month" && (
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
						You have {amount(view.cat, board.mine.value)} {when}.
					</p>
				)}
			</Quiet>
		)
	const outside = board.mine && !board.rows.some((r) => r.you) ? board.mine : null
	const around = [board.above, board.mine, board.below].filter((r) => r !== null)
	return <PodiumBoard rows={board.rows} mine={outside} around={around} view={view} />
}

type Following = NonNullable<RangeBoards["following"]>

/** Nobody followed: Everyone's top three on a podium with Follow, when that board has enough members to name anyone. */
function Suggestions({ board, view }: { board: Board; view: BoardView }) {
	const top = board.state === "ok" ? board.rows.filter((r) => !r.you && r.handle).slice(0, 3) : []
	return (
		<Quiet>
			{top.length ? (
				<div className="mt-6">
					<PodiumStage
						rows={top}
						view={{ ...view, marks: null }}
						action={(r) => <FollowButton handle={r.handle ?? ""} state="none" size="sm" />}
					/>
				</div>
			) : (
				<p>No people followed.</p>
			)}
		</Quiet>
	)
}

/** One person followed: each category as a tug between you and them, the leader's side lit in its colour. */
function HeadToHead({
	them,
	following,
	range,
}: {
	them: string
	following: Following
	range: Range
}) {
	let yours = 0
	let theirs = 0
	const rows = CATEGORIES.map((c) => {
		const board = following[c.key]
		const you = board.entries.find((e) => e.you)?.value ?? 0
		const other = board.entries.find((e) => e.handle === them)
		if (other && you > other.value) yours++
		if (other && other.value > you) theirs++
		return { c, you, other }
	})
	const verdict =
		yours === theirs
			? "Level"
			: yours > theirs
				? `You lead ${yours}–${theirs}`
				: `@${them} leads ${theirs}–${yours}`
	const fmt = (c: (typeof CATEGORIES)[number], n: number) => (n === 0 ? "none" : amount(c, n))
	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10">
				<div className="flex min-w-0 items-center gap-3">
					<Face handle={null} size="sm" />
					<span className="font-bold text-white max-sm:sr-only">You</span>
				</div>
				<div className="text-center">
					<p className="text-xs tracking-wide text-gray-400 uppercase">{RANGE_LABELS[range]}</p>
					<p className="text-lg font-black text-white">{verdict}</p>
				</div>
				<div className="flex min-w-0 items-center justify-end gap-3">
					<span className="truncate font-bold text-white max-sm:sr-only">@{them}</span>
					<Face handle={them} size="sm" />
				</div>
			</div>
			<ul className="flex flex-col gap-2">
				{rows.map(({ c, you, other }, i) => {
					const [light, deep] = hueOf(c.key)
					const lead = other && you !== other.value ? (you > other.value ? "you" : "them") : null
					const share = other ? you / (you + other.value || 1) : 1
					return (
						<li
							key={c.key}
							className="board-in rounded-xl bg-white/[0.03] px-4 py-3 ring-1 ring-white/[0.07]"
							style={{ animationDelay: `${i * 50}ms` }}
						>
							<div className="mb-2 flex items-center justify-between gap-2 text-sm">
								<span
									className={`tabular-nums ${lead === "you" ? "font-black text-white" : "text-gray-300"}`}
								>
									{fmt(c, you)}
								</span>
								<span className="flex items-center gap-1.5 font-semibold" style={{ color: light }}>
									<CategoryIcon cat={c.key} className="size-3.5" />
									{c.tab}
								</span>
								<span
									className={`text-right tabular-nums ${lead === "them" ? "font-black text-white" : "text-gray-300"}`}
								>
									{other ? fmt(c, other.value) : "keeps this private"}
								</span>
							</div>
							{other && (
								<div
									className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-white/[0.06]"
									aria-hidden
								>
									<span
										className="board-grow block h-full origin-left rounded-l-full"
										style={{
											width: `${share * 100}%`,
											background: lead === "you" ? light : `${deep}99`,
										}}
									/>
									<span
										className="board-grow block h-full flex-1 origin-right rounded-r-full"
										style={{ background: lead === "them" ? light : `${deep}99` }}
									/>
								</div>
							)}
						</li>
					)
				})}
			</ul>
		</div>
	)
}

function FollowingBoard({ board, view }: { board: Following[CategoryKey]; view: BoardView }) {
	const when = RANGE_LABELS[view.range].toLowerCase()
	const mine = board.rows.find((r) => r.you)
	const others = board.rows.filter((r) => !r.you)
	return (
		<div className="flex flex-col gap-3">
			{board.rows.length > 0 && (
				<PodiumBoard
					rows={board.rows}
					mine={null}
					around={board.rows}
					total={board.rows.length}
					view={view}
				/>
			)}
			{!others.length && (
				<p className="px-3 text-sm text-gray-400">Nobody you follow is on this board {when} yet.</p>
			)}
			{!mine && <p className="px-3 text-sm text-gray-400">You're not on this board {when} yet.</p>}
		</div>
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
	const current = ranges[range]
	const following = scope === "following" ? current.following : null
	const view = (marks: BoardView["marks"] | undefined): BoardView => ({
		cat,
		range,
		marks: marks ?? null,
	})
	return (
		<Faces.Provider value={faces}>
			<section aria-labelledby="leaderboards" className="flex max-w-3xl flex-col gap-7">
				<div>
					<PageTitle id="leaderboards" className="text-3xl text-white sm:text-4xl">
						Leaderboards
					</PageTitle>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<Segmented<Range>
						label="Date range"
						value={range}
						onChange={setRange}
						options={RANGES.map((key) => ({ key, label: RANGE_LABELS[key] }))}
					/>
					{signedIn ? (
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
					) : (
						<CommunitySignIn />
					)}
				</div>
				{following && people.length === 1 ? (
					<HeadToHead them={people[0]} following={following} range={range} />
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
						</div>
						{following && !people.length ? (
							<Suggestions board={current.everyone[cat.key]} view={view(null)} />
						) : following ? (
							<FollowingBoard
								key={`${range}-${cat.key}-following`}
								board={following[cat.key]}
								view={view(current.history?.following?.[cat.key])}
							/>
						) : (
							<EveryoneBoard
								key={`${range}-${cat.key}-everyone`}
								board={current.everyone[cat.key]}
								view={view(current.history?.everyone[cat.key])}
								onMonth={() => setRange("month")}
							/>
						)}
					</>
				)}
				<p className="text-sm text-gray-400">
					{range === "month" ? `${current.title}. ` : ""}
					{current.resets}
				</p>
			</section>
		</Faces.Provider>
	)
}

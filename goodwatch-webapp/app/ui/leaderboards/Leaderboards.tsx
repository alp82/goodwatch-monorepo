// Leaderboards as one self-contained section (#824): the Community page places it; for now its own page shows it.
// One category set, a date range that keeps the boards moving (opens on This month), and never how many titles
// someone scored.
import { Link } from "@remix-run/react"
import { type ReactNode, useState } from "react"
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
import type { RangeBoards } from "~/server/leaderboards/page.server"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PageTitle } from "~/ui/heading"
import { Segmented } from "~/ui/selection/Segmented"

const ORD = ["1st", "2nd", "3rd"]
export const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`
const FACES = [
	"bg-amber-400",
	"bg-rose-400",
	"bg-violet-400",
	"bg-sky-400",
	"bg-emerald-400",
	"bg-slate-300",
]
function faceColor(handle: string) {
	let h = 0
	for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) | 0
	return FACES[Math.abs(h) % FACES.length]
}

export function Face({ handle }: { handle: string | null }) {
	return (
		<span
			aria-hidden
			className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-black text-gray-950 ${handle ? faceColor(handle) : "bg-white"}`}
		>
			{(handle ?? "Y")[0].toUpperCase()}
		</span>
	)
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
			<span className="shrink-0 text-sm text-gray-300 tabular-nums">{words(r.value)}</span>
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

export interface LeaderboardsProps {
	ranges: Record<Range, RangeBoards>
}

export function Leaderboards({ ranges }: LeaderboardsProps) {
	const [range, setRange] = useState<Range>(DEFAULT_RANGE)
	const [catKey, setCatKey] = useState<CategoryKey>(CATEGORIES[0].key)
	const cat = CATEGORIES.find((c) => c.key === catKey) ?? CATEGORIES[0]
	const words = (n: number) => amount(cat, n)
	const current = ranges[range]
	return (
		<section aria-labelledby="leaderboards" className="flex max-w-3xl flex-col gap-7">
			<div>
				<PageTitle id="leaderboards" className="text-3xl text-white sm:text-4xl">
					Leaderboards
				</PageTitle>
				<p className="mt-1 text-sm text-gray-400">
					Reviews, share lists, shows seen through and hidden gems. Never how many titles someone
					scored.
				</p>
			</div>
			<Segmented<Range>
				className="self-start"
				label="Date range"
				value={range}
				onChange={setRange}
				options={RANGES.map((key) => ({ key, label: RANGE_LABELS[key] }))}
			/>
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
			<EveryoneBoard
				board={current.everyone[cat.key]}
				words={words}
				range={range}
				onMonth={() => setRange("month")}
			/>
			<p className="text-sm text-gray-400">
				{range === "month" ? `${current.title}. ` : ""}
				{current.resets}
				{current.active != null &&
					` ${current.active} members were active ${RANGE_LABELS[range].toLowerCase()}.`}{" "}
				Members who keep a part to themselves don't appear on its board.
			</p>
		</section>
	)
}

// A board as a podium: the top three stand on steps with big faces in rings of the category's badge colours, places
// 4-10 carry movement since the period before and the top-three flame, and your own row sticks to the bottom of the
// screen with the distance to the next place. Replay slides every row from last period's place to this one.
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
} from "react"
import { type PastMark, moveOf, replayOffsets, rowKey } from "~/domain/leaderboard-history"
import { type BoardRow, type Category, type Range, amount, chase } from "~/domain/leaderboards"
import type { BoardFaces } from "~/server/leaderboards/page.server"
import ShareButton from "~/ui/button/ShareButton"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { MoveMark, Progress, SINCE, Streak, TrophyIcon, hueOf } from "./marks"

const ORD = ["1st", "2nd", "3rd"]
export const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`

const NO_FACES: BoardFaces = { byHandle: {}, you: null }
export const Faces = createContext<BoardFaces>(NO_FACES)
const INITIAL = { url: null, color: "amber" } as const

/** A member's chosen picture; `null` is the viewer. With `ring`, a badge-style ring drawn `fill` of the way round. */
export function Face({
	handle,
	size = "xs",
	ring,
	fill = 1,
}: {
	handle: string | null
	size?: "xs" | "sm" | "md" | "lg"
	ring?: [string, string]
	fill?: number
}) {
	const faces = useContext(Faces)
	const avatar =
		handle === null ? (
			<ProfileAvatar
				handle={faces.you?.handle ?? "You"}
				avatar={faces.you?.avatar ?? INITIAL}
				size={size}
			/>
		) : (
			<ProfileAvatar handle={handle} avatar={faces.byHandle[handle] ?? INITIAL} size={size} />
		)
	if (!ring) return avatar
	return (
		<span className="relative inline-grid shrink-0 place-items-center p-1.5">
			<svg
				viewBox="0 0 64 64"
				className="absolute inset-0 -rotate-90"
				fill="none"
				strokeWidth="2.6"
				aria-hidden
			>
				<circle cx="32" cy="32" r="30.5" stroke={`${ring[1]}55`} />
				<circle
					cx="32"
					cy="32"
					r="30.5"
					stroke={ring[0]}
					pathLength={1}
					strokeDasharray={`${fill} ${1 - fill}`}
					strokeLinecap="round"
				/>
			</svg>
			{avatar}
		</span>
	)
}

export function Name({ handle, className = "" }: { handle: string | null; className?: string }) {
	if (handle === null)
		return <span className={`truncate font-bold text-white ${className}`}>You</span>
	return (
		<Link
			to={`/u/${handle}`}
			className={`truncate font-semibold text-gray-100 hover:text-white hover:underline ${className}`}
		>
			@{handle}
		</Link>
	)
}

export interface BoardView {
	cat: Category
	range: Range
	/** Marks per row key; null without history. */
	marks: Record<string, PastMark> | null
}

/** Podium order 2, 1, 3: the step heights say the place before the numbers do. */
const SPOTS = [
	{ at: 1, step: "h-20 sm:h-24", size: "md", fill: 0.72, delay: 150 },
	{ at: 0, step: "h-28 sm:h-32", size: "lg", fill: 1, delay: 300 },
	{ at: 2, step: "h-14 sm:h-16", size: "md", fill: 0.5, delay: 0 },
] as const

export function PodiumStage({
	rows,
	view,
	action,
}: {
	rows: BoardRow[]
	view: BoardView
	/** Under each name, for Follow on the suggestions. */
	action?: (r: BoardRow) => ReactNode
}) {
	const [light, deep] = hueOf(view.cat.key)
	return (
		<ol className="grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Top three">
			{SPOTS.map(({ at, step, size, fill, delay }) => {
				const r = rows[at]
				if (!r) return <li key={at} aria-hidden />
				const mark = view.marks?.[rowKey(r)]
				const first = at === 0
				return (
					<li
						key={rowKey(r)}
						className="board-rise flex min-w-0 flex-col items-center"
						style={{ animationDelay: `${delay}ms` }}
					>
						<div className="relative">
							{first && (
								<span
									aria-hidden
									className="board-glow pointer-events-none absolute -inset-3 rounded-full blur-xl"
									style={{ background: deep }}
								/>
							)}
							<span className="relative">
								<Face handle={r.handle} size={size} ring={[light, deep]} fill={fill} />
							</span>
							{first && (
								<span
									className="board-pop absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full text-gray-950 shadow-lg ring-4 ring-gray-950 sm:size-9"
									style={{
										background: `linear-gradient(150deg, ${light}, ${deep})`,
										animationDelay: "700ms",
									}}
								>
									<TrophyIcon className="size-5" />
								</span>
							)}
						</div>
						<Name handle={r.handle} className="mt-2 max-w-full text-sm" />
						<span
							className={`text-sm tabular-nums ${first ? "font-bold text-white" : "text-gray-300"}`}
						>
							{amount(view.cat, r.value)}
						</span>
						{mark && (
							<span className="mt-1 flex h-5 items-center gap-1.5">
								<MoveMark move={moveOf(r.rank, mark)} range={view.range} />
								<Streak n={mark.streak} range={view.range} short />
							</span>
						)}
						{action && <span className="mt-2">{action(r)}</span>}
						<div
							className={`relative mt-3 flex w-full items-start justify-center overflow-hidden rounded-t-xl ${step}`}
							style={{
								background: `linear-gradient(180deg, ${deep}${first ? "aa" : "66"}, ${deep}10)`,
								boxShadow: `inset 0 1px 0 ${light}66`,
							}}
						>
							<span
								className="pt-2 text-2xl font-black tabular-nums sm:text-3xl"
								style={{ color: first ? "#fff" : light }}
							>
								<span className="sr-only">Place </span>
								{r.rank}
							</span>
						</div>
					</li>
				)
			})}
		</ol>
	)
}

/** Places 4 and down: place, movement, face, name and flame, the count. */
export function RankRows({
	rows,
	view,
	start = 0,
}: {
	rows: BoardRow[]
	view: BoardView
	start?: number
}) {
	return (
		<ol className="flex flex-col" start={start}>
			{rows.map((r, i) => {
				const mark = view.marks?.[rowKey(r)]
				return (
					<li
						key={rowKey(r)}
						className={`board-in flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 ${r.you ? "bg-white/[0.06] ring-1 ring-white/15" : ""}`}
						style={{ animationDelay: `${(i + 6) * 45}ms` }}
					>
						<span className="w-9 shrink-0 text-sm font-black text-gray-500 tabular-nums">
							{ordinal(r.rank)}
						</span>
						{view.marks && (
							<span className="flex w-8 shrink-0 justify-center">
								<MoveMark move={moveOf(r.rank, mark)} range={view.range} />
							</span>
						)}
						<Face handle={r.handle} />
						<span className="flex min-w-0 flex-1 items-center gap-2">
							<Name handle={r.handle} className="min-w-0 text-sm" />
							{mark && <Streak n={mark.streak} range={view.range} />}
						</span>
						<span className="shrink-0 text-sm text-gray-300 tabular-nums">
							{amount(view.cat, r.value)}
						</span>
					</li>
				)
			})}
		</ol>
	)
}

/** The sentence about the next place: the gap to pass, your lead, or level. */
function nextPlace(cat: Category, c: ReturnType<typeof chase>) {
	if (c.above) {
		const more = amount(cat, c.gap).replace(/^([\d,]+) /, "$1 more ")
		return {
			text: `${more} to pass @${c.above.handle}`,
			progress: (c.you?.value ?? 0) / c.above.value,
		}
	}
	if (c.below)
		return {
			text: c.gap
				? `You lead @${c.below.handle} by ${amount(cat, c.gap)}`
				: `Level with @${c.below.handle}`,
			progress: 1,
		}
	return { text: "You lead", progress: 1 }
}

/**
 * Your own row as a card stuck to the bottom of the screen while the board scrolls: your place, the distance to the
 * next one and a bar that fills as you close it; Share from third place up. Only you see it.
 */
export function YouCard({
	ranking,
	total,
	view,
}: {
	/** Rows around you, in rank order: you, and the members just above and below when there are any. */
	ranking: BoardRow[]
	/** Members on the board, you included, when the page knows it. */
	total?: number
	view: BoardView
}) {
	const c = chase(ranking)
	if (!c.you) return null
	const [light, deep] = hueOf(view.cat.key)
	const next = nextPlace(view.cat, c)
	const move = moveOf(c.you.rank, view.marks?.[""])
	return (
		<div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 lg:bottom-4">
			<div
				className="board-rise flex items-center gap-3 rounded-2xl p-2 pr-3 shadow-[0_18px_40px_-12px_rgba(0,0,0,.9)] ring-1 backdrop-blur-md sm:gap-4 sm:p-3 sm:pr-4"
				style={
					{
						background: `linear-gradient(120deg, ${deep}55, #111827ee 55%)`,
						"--tw-ring-color": `${light}55`,
						animationDelay: "500ms",
					} as CSSProperties
				}
			>
				<span className="max-sm:hidden">
					<Face handle={null} size="sm" ring={[light, deep]} fill={Math.min(1, next.progress)} />
				</span>
				<div className="min-w-0 flex-1">
					<p className="flex items-baseline gap-2">
						<span className="text-xl font-black text-white tabular-nums sm:text-2xl">
							{ordinal(c.you.rank)}
						</span>
						<span className="text-sm text-gray-300">
							{total ? `of ${total} · ` : ""}
							{amount(view.cat, c.you.value)}
						</span>
						<MoveMark move={move} range={view.range} />
					</p>
					<p className="truncate text-sm font-semibold" style={{ color: light }}>
						{next.text}
					</p>
					<Progress value={next.progress} color={light} className="mt-1.5" />
				</div>
				{c.you.rank <= 3 && (
					<ShareButton
						label="Share"
						sheet
						link="https://goodwatch.app/community/leaderboards"
						title={`I'm ${ordinal(c.you.rank)} at ${view.cat.tab.toLowerCase()} on GoodWatch`}
						className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-sm font-bold text-gray-950"
					/>
				)}
			</div>
		</div>
	)
}

const ROW = 60
/** Slower than an entrance: the change is the point. Delays grow with the distance a row travels. */
const SLIDE_MS = 1800
const HOLD_MS = 1400

/**
 * The Replay: every row as a bar in last period's order, sliding to this period's while the bars grow, then back to
 * the podium. Reduced motion never shows it (the button is hidden and the slide has no animation).
 */
export function ReplayBoard({
	rows,
	view,
	onDone,
}: {
	rows: BoardRow[]
	view: BoardView
	onDone: () => void
}) {
	const [light, deep] = hueOf(view.cat.key)
	const offsets = replayOffsets(rows, view.marks ?? {})
	const top = Math.max(1, ...rows.map((r) => r.value))
	const longest = Math.max(0, ...offsets.map(Math.abs))
	useEffect(() => {
		const t = setTimeout(onDone, SLIDE_MS + 300 + longest * 60 + HOLD_MS)
		return () => clearTimeout(t)
	}, [onDone, longest])
	return (
		<ol className="relative flex flex-col gap-1" aria-label={`Places since ${SINCE[view.range]}`}>
			{rows.map((r, i) => {
				const mark = view.marks?.[rowKey(r)]
				return (
					<li
						key={rowKey(r)}
						className="board-slide relative flex items-center gap-3 rounded-xl px-3"
						style={
							{
								height: ROW - 4,
								"--from": `${offsets[i] * ROW}px`,
								animationDuration: `${SLIDE_MS}ms`,
								animationDelay: `${300 + Math.abs(offsets[i]) * 60}ms`,
								zIndex: offsets[i] > 0 ? 2 : 1,
							} as CSSProperties
						}
					>
						<span
							aria-hidden
							className="absolute inset-0 overflow-hidden rounded-xl bg-[#151c2b] shadow-[0_6px_16px_-8px_rgba(0,0,0,.8)]"
						>
							<span
								className="board-grow absolute inset-y-0 left-0 w-full origin-left"
								style={{
									transform: `scaleX(${r.value / top})`,
									background: r.you
										? `linear-gradient(90deg, ${light}66, ${light}26)`
										: r.rank <= 3
											? `linear-gradient(90deg, ${deep}88, ${deep}22)`
											: `linear-gradient(90deg, ${deep}40, ${deep}0d)`,
									animationDuration: `${SLIDE_MS}ms`,
									animationDelay: "300ms",
								}}
							/>
						</span>
						<span className="relative w-9 text-sm font-black text-white tabular-nums">
							{ordinal(r.rank)}
						</span>
						<span className="relative">
							<Face handle={r.handle} />
						</span>
						<Name handle={r.handle} className="relative min-w-0 flex-1 text-sm" />
						<span className="relative w-9 text-right">
							<MoveMark move={moveOf(r.rank, mark)} range={view.range} />
						</span>
						<span className="relative w-24 text-right text-sm font-semibold text-white tabular-nums">
							{amount(view.cat, r.value)}
						</span>
					</li>
				)
			})}
		</ol>
	)
}

/** The Replay button: only with history, never with reduced motion. */
export function ReplayButton({
	range,
	playing,
	onClick,
}: {
	range: Range
	playing: boolean
	onClick: () => void
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10 motion-reduce:hidden"
		>
			{playing ? (
				"Show the podium"
			) : (
				<>
					<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden className="size-4">
						<path d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.34-5.89a1.5 1.5 0 0 0 0-2.54L6.3 2.84Z" />
					</svg>
					Replay since {SINCE[range]}
				</>
			)}
		</button>
	)
}

/** The whole board: podium, the rest, Replay, and your card. */
export function PodiumBoard({
	rows,
	mine,
	around,
	total,
	view,
}: {
	rows: BoardRow[]
	/** Your row when it sits outside `rows`. */
	mine: BoardRow | null
	/** You and the members just above and below you, for your card. */
	around: BoardRow[]
	total?: number
	view: BoardView
}) {
	const [playing, setPlaying] = useState(false)
	const stop = useCallback(() => setPlaying(false), [])
	const shown = mine ? [...rows, mine] : rows
	const canReplay = !!view.marks && shown.some((r) => view.marks?.[rowKey(r)]?.was != null)
	return (
		<div className="flex flex-col gap-6">
			{canReplay && (
				<div className="-mt-3 flex justify-end">
					<ReplayButton range={view.range} playing={playing} onClick={() => setPlaying(!playing)} />
				</div>
			)}
			{!playing && <PodiumStage rows={rows.slice(0, 3)} view={view} />}
			{/* Your card sticks within this block, so it rides over the rows but never over the podium. */}
			<div className="flex flex-col gap-6">
				{playing ? (
					<ReplayBoard rows={shown} view={view} onDone={stop} />
				) : (
					<>
						{rows.length > 3 && <RankRows rows={rows.slice(3)} view={view} />}
						{/* Outside the top ten, your card below is your row. */}
						{mine && (
							<p className="-my-4 pl-4 text-gray-600" aria-hidden>
								⋯
							</p>
						)}
					</>
				)}
				<YouCard ranking={around} total={total} view={view} />
			</div>
		</div>
	)
}

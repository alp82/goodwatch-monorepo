// PROTOTYPE - throwaway. Variant "Leaderboards": this month's boards among people you follow or everyone. Boards rank
// what teaches taste (firsts, chances, finished shows, reviews), never how many titles someone scored.
import { useState } from "react"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { Segmented } from "~/ui/selection/Segmented"
import { ACTIVE_THIS_MONTH, EVERYONE, type Member, type People, YOU, followed } from "../data"
import { Face, Quiet } from "../kit"

type Metric = "firsts" | "chances" | "finished" | "reviews"
type Scope = "following" | "everyone"

const METRICS: Record<Metric, { tab: string; line: string; unit: [string, string] }> = {
	firsts: {
		tab: "Firsts",
		line: "Scoring a first title from a genre, decade or country you hadn't scored before.",
		unit: ["first", "firsts"],
	},
	chances: {
		tab: "Chances",
		line: "Titles outside your usual (a 50–59% match), seen and scored.",
		unit: ["chance", "chances"],
	},
	finished: {
		tab: "Shows finished",
		line: "Shows watched to their last aired episode.",
		unit: ["show", "shows"],
	},
	reviews: {
		tab: "Reviews",
		line: "Reviews of a full sentence or more.",
		unit: ["review", "reviews"],
	},
}

type Row = {
	handle: string
	color: Member["color"]
	value: number
	you: boolean
	following: boolean
}

const ORD = ["1st", "2nd", "3rd"]
const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`

function ranked(rows: Row[]) {
	const sorted = [...rows].sort((a, z) => z.value - a.value || Number(z.you) - Number(a.you))
	let rank = 0
	let last = Number.NaN
	return sorted.map((r, i) => {
		if (r.value !== last) rank = i + 1
		last = r.value
		return { ...r, rank }
	})
}

export default function Boards({ people }: { people: People }) {
	const following = followed(people)
	const [scope, setScope] = useState<Scope>(people === 0 ? "everyone" : "following")
	const [metric, setMetric] = useState<Metric>("firsts")
	const [followNow, setFollowNow] = useState<Record<string, boolean>>({})
	const you: Row = {
		handle: YOU.handle,
		color: YOU.color,
		value: YOU[metric],
		you: true,
		following: false,
	}
	const followedSet = new Set(following.map((m) => m.handle))
	const pool = scope === "following" ? following : EVERYONE
	const rows = ranked([
		you,
		...pool.map((m) => ({
			handle: m.handle,
			color: m.color,
			value: m[metric],
			you: false,
			following: followedSet.has(m.handle),
		})),
	]).filter((r) => r.value > 0 || r.you)
	const top = rows.slice(0, 10)
	const mine = rows.find((r) => r.you)
	const showMine = mine && !top.includes(mine)
	const m = METRICS[metric]
	const words = (n: number) => `${n} ${n === 1 ? m.unit[0] : m.unit[1]}`

	return (
		<div className={`${WRAP} flex flex-col gap-8 pt-6 sm:pt-10 [&>*]:max-w-3xl`}>
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<PageTitle className="text-3xl text-white sm:text-4xl">Leaderboards</PageTitle>
					<p className="mt-1 text-sm text-gray-400">
						December so far. Every board starts over on the 1st.
					</p>
				</div>
				<Segmented<Scope>
					label="Whose board"
					value={scope}
					onChange={setScope}
					options={[
						{ key: "following", label: "People you follow", count: following.length },
						{ key: "everyone", label: "Everyone" },
					]}
				/>
			</div>

			{scope === "following" && following.length > 1 && <Standing following={following} />}

			<div className="flex flex-col gap-3">
				<SegmentedTabs
					label="Board"
					value={metric}
					onChange={(k) => setMetric(k as Metric)}
					tabs={(Object.keys(METRICS) as Metric[]).map((k) => ({ key: k, label: METRICS[k].tab }))}
				/>
				<p className="text-sm text-gray-400">{m.line}</p>
			</div>

			{scope === "following" && following.length === 0 ? (
				<Quiet>
					<p>You don't follow anyone yet, so this board would only have you on it.</p>
					<p className="mt-1 text-gray-400">
						Here's who leads Everyone this month: follow one and they show up here.
					</p>
					<ol className="mt-4 flex flex-col gap-1">
						{ranked(
							EVERYONE.map((x) => ({
								handle: x.handle,
								color: x.color,
								value: x[metric],
								you: false,
								following: false,
							})),
						)
							.slice(0, 3)
							.map((r) => (
								<BoardRow
									key={r.handle}
									r={r}
									words={words}
									follow={followNow}
									setFollow={setFollowNow}
								/>
							))}
					</ol>
				</Quiet>
			) : scope === "following" && following.length === 1 ? (
				<Duel you={you} them={following[0]} metric={metric} />
			) : (
				<ol className="flex flex-col">
					{top.map((r) => (
						<BoardRow
							key={r.handle}
							r={r}
							words={words}
							follow={followNow}
							setFollow={setFollowNow}
							showFollow={scope === "everyone"}
						/>
					))}
					{showMine && mine && (
						<>
							<li className="py-1 pl-4 text-gray-600" aria-hidden>
								⋯
							</li>
							<BoardRow r={mine} words={words} follow={followNow} setFollow={setFollowNow} />
						</>
					)}
				</ol>
			)}
			{scope === "everyone" && (
				<p className="text-sm text-gray-400">
					{ACTIVE_THIS_MONTH} members were active this month. Members who hide their scores don't
					appear on boards.
				</p>
			)}
		</div>
	)
}

function BoardRow({
	r,
	words,
	follow,
	setFollow,
	showFollow = false,
}: {
	r: Row & { rank: number }
	words: (n: number) => string
	follow: Record<string, boolean>
	setFollow: (f: Record<string, boolean>) => void
	showFollow?: boolean
}) {
	const on = r.following || follow[r.handle]
	return (
		<li
			className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${r.you ? "bg-amber-400/10 ring-1 ring-amber-400/40" : ""}`}
		>
			<span
				className={`w-8 text-sm font-black tabular-nums ${r.rank === 1 ? "text-amber-300" : "text-gray-500"}`}
			>
				{ordinal(r.rank)}
			</span>
			<Face handle={r.handle} color={r.color} size="xs" />
			<span
				className={`min-w-0 flex-1 truncate text-sm ${r.you ? "font-bold text-amber-100" : "font-semibold text-white"}`}
			>
				{r.you ? "You" : `@${r.handle}`}
			</span>
			<span className="text-sm text-gray-300 tabular-nums">{words(r.value)}</span>
			{showFollow && !r.you && (
				<button
					type="button"
					aria-pressed={on}
					onClick={() => !r.following && setFollow({ ...follow, [r.handle]: !follow[r.handle] })}
					className={`h-8 shrink-0 rounded-full px-3 text-sm font-bold transition-[background-color,transform] duration-150 active:scale-95 max-sm:hidden ${
						on
							? "bg-white/[0.12] text-white ring-1 ring-white/15"
							: "text-amber-300 ring-1 ring-amber-400/55 ring-inset hover:bg-amber-400/12"
					}`}
				>
					{on ? "Following" : "Follow"}
				</button>
			)}
		</li>
	)
}

/** One person followed: not a table of two, a sentence per board. */
function Duel({ you, them, metric }: { you: Row; them: Member; metric: Metric }) {
	const lines = (Object.keys(METRICS) as Metric[]).map((k) => {
		const a = YOU[k]
		const b = them[k]
		const verdict = a === b ? "level" : a > b ? "you lead" : `@${them.handle} leads`
		return { k, a, b, verdict }
	})
	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-3">
				<Face handle={you.handle} color={you.color} />
				<span className="text-sm text-gray-400">and</span>
				<Face handle={them.handle} color={them.color} />
				<p className="text-sm text-gray-200">
					You and <b className="text-white">@{them.handle}</b> this month
				</p>
			</div>
			<ul className="divide-y divide-white/10 rounded-2xl bg-white/[0.035] px-4 ring-1 ring-white/10">
				{lines.map((l) => (
					<li
						key={l.k}
						className={`flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm ${l.k === metric ? "text-white" : "text-gray-300"}`}
					>
						<span className="font-semibold">{METRICS[l.k].tab}</span>
						<span className="tabular-nums">
							You {l.a} · @{them.handle} {l.b} · <span className="text-amber-300">{l.verdict}</span>
						</span>
					</li>
				))}
			</ul>
		</div>
	)
}

/** Where you stand among people you follow, in one sentence per board where you're near the top. */
function Standing({ following }: { following: Member[] }) {
	const parts = (Object.keys(METRICS) as Metric[])
		.map((k) => {
			const rows = ranked([
				{ handle: YOU.handle, color: YOU.color, value: YOU[k], you: true, following: false },
				...following.map((m) => ({
					handle: m.handle,
					color: m.color,
					value: m[k],
					you: false,
					following: true,
				})),
			])
			const r = rows.find((x) => x.you)
			return { k, rank: r?.rank ?? 99 }
		})
		.sort((a, z) => a.rank - z.rank)
		.slice(0, 2)
	return (
		<p className="text-lg text-gray-200">
			Among the {following.length} people you follow, you're{" "}
			{parts.map((p, i) => (
				<span key={p.k}>
					{i > 0 && " and "}
					<b className="text-amber-300">{ordinal(p.rank)}</b> at {METRICS[p.k].tab.toLowerCase()}
				</span>
			))}
			.
		</p>
	)
}

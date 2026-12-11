// PROTOTYPE - throwaway. Variant "Leaderboards" (round 2): both boards (people you follow, everyone), a date range that
// keeps them moving (this week, this month, this season), and three proposed sets of categories, one per switcher
// entry. No category counts how many titles someone scored. Numbers are invented but steady per member.
import { useState } from "react"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { Segmented } from "~/ui/selection/Segmented"
import { hash as hashOf } from "~/ui/share-card/model"
import { ACTIVE_THIS_MONTH, EVERYONE, type Member, type People, YOU, followed } from "../data"
import { Face, Quiet } from "../kit"

// ---------------------------------------------------------------- ranges

export type Range = "week" | "month" | "season"

const RANGES: Record<
	Range,
	{ label: string; title: string; resets: string; scale: number; active: number }
> = {
	week: {
		label: "This week",
		title: "This week",
		resets: "Starts over on Monday.",
		scale: 1,
		active: 41,
	},
	month: {
		label: "This month",
		title: "December",
		resets: "Starts over on January 1.",
		scale: 3.2,
		active: ACTIVE_THIS_MONTH,
	},
	season: {
		label: "This season",
		title: "Winter",
		resets: "December to February. Starts over on March 1.",
		scale: 7,
		active: 94,
	},
}

// ---------------------------------------------------------------- categories

type Category = {
	key: string
	tab: string
	line: string
	unit: [string, string]
	/** The typical top value this month; others scale from it. */
	top: number
	/** Lower wins (the oldest year). */
	ascending?: boolean
	/** How a value reads, when it isn't "N units". */
	words?: (n: number) => string
}

export type SetKey = "discovery" | "shows" | "voice"

export const SETS: Record<SetKey, { name: string; why: string; cats: Category[] }> = {
	discovery: {
		name: "Discovery",
		why: "Rewards going somewhere new, the scores that teach GoodWatch the most.",
		cats: [
			{
				key: "firsts",
				tab: "Firsts",
				line: "A first title from a genre, decade or country you hadn't scored before.",
				unit: ["first", "firsts"],
				top: 9,
			},
			{
				key: "chances",
				tab: "Chances",
				line: "Titles outside your usual (a 50–59% match), seen and scored. Low scores count too.",
				unit: ["chance", "chances"],
				top: 7,
			},
			{
				key: "gems",
				tab: "Hidden gems",
				line: "Titles you scored 8 or more that fewer than 10,000 people have rated anywhere.",
				unit: ["gem", "gems"],
				top: 4,
			},
			{
				key: "oldest",
				tab: "Furthest back",
				line: "The oldest title you saw and scored in this range.",
				unit: ["", ""],
				top: 1931,
				ascending: true,
				words: (n) => String(n),
			},
		],
	},
	shows: {
		name: "Shows",
		why: "Rewards seeing shows through, which no single score can say.",
		cats: [
			{
				key: "finished",
				tab: "Finished",
				line: "Shows watched to their last aired episode.",
				unit: ["show", "shows"],
				top: 3,
			},
			{
				key: "seasons",
				tab: "Seasons",
				line: "Seasons watched to their last episode.",
				unit: ["season", "seasons"],
				top: 6,
			},
			{
				key: "onair",
				tab: "Kept up",
				line: "Shows on air where you watched each new episode within a week.",
				unit: ["show", "shows"],
				top: 4,
			},
			{
				key: "hold",
				tab: "Back from hold",
				line: "Shows you had put on hold and picked up again.",
				unit: ["show", "shows"],
				top: 2,
			},
		],
	},
	voice: {
		name: "Words and taste",
		why: "Rewards helping other members: reviews, lists, good calls.",
		cats: [
			{
				key: "reviews",
				tab: "Reviews",
				line: "Reviews of a full sentence or more.",
				unit: ["review", "reviews"],
				top: 4,
			},
			{
				key: "helpful",
				tab: "Helpful",
				line: "Reactions other members left on your reviews.",
				unit: ["reaction", "reactions"],
				top: 11,
			},
			{
				key: "calls",
				tab: "Good calls",
				line: "Titles you scored 8 or more that someone who follows you then saw and liked.",
				unit: ["good call", "good calls"],
				top: 5,
			},
			{
				key: "lists",
				tab: "Share lists",
				line: "Share lists made, and saved by at least one other member.",
				unit: ["list", "lists"],
				top: 2,
			},
		],
	},
}

/** A member's value in a category and range: invented, steady, sparse in a week like a real small community. */
function valueOf(handle: string, cat: Category, range: Range): number {
	const h = hashOf(`${handle}:${cat.key}`)
	if (cat.ascending) {
		const spread = { week: 60, month: 45, season: 30 }[range]
		return h % 5 === 0 ? 0 : cat.top + (h % spread) + (range === "week" ? 25 : 0)
	}
	const scale = RANGES[range].scale / RANGES.month.scale
	const raw = ((h % 1000) / 1000) ** 2.4 * cat.top * 2.2 * scale
	const v = Math.floor(raw)
	return range === "week" && h % 3 === 0 ? 0 : v
}

// ---------------------------------------------------------------- the page

type Row = {
	handle: string
	color: Member["color"]
	value: number
	you: boolean
	following: boolean
}
const ORD = ["1st", "2nd", "3rd"]
const ordinal = (n: number) => ORD[n - 1] ?? `${n}th`

function ranked(rows: Row[], cat: Category) {
	const better = (a: Row, z: Row) => (cat.ascending ? a.value - z.value : z.value - a.value)
	const sorted = rows
		.filter((r) => r.value > 0)
		.sort((a, z) => better(a, z) || Number(z.you) - Number(a.you))
	let rank = 0
	let last = Number.NaN
	return sorted.map((r, i) => {
		if (r.value !== last) rank = i + 1
		last = r.value
		return { ...r, rank }
	})
}

type Scope = "following" | "everyone"

export default function Boards({ people, set }: { people: People; set: SetKey }) {
	const following = followed(people)
	const [scope, setScope] = useState<Scope>(people === 0 ? "everyone" : "following")
	const [range, setRange] = useState<Range>("month")
	const cats = SETS[set].cats
	const [catKey, setCatKey] = useState(cats[0].key)
	const [followNow, setFollowNow] = useState<Record<string, boolean>>({})
	const cat = cats.find((c) => c.key === catKey) ?? cats[0]
	const words = (n: number) => cat.words?.(n) ?? `${n} ${n === 1 ? cat.unit[0] : cat.unit[1]}`
	const followedSet = new Set(following.map((m) => m.handle))
	const row = (m: { handle: string; color: Member["color"] }, you = false): Row => ({
		handle: m.handle,
		color: m.color,
		value: valueOf(you ? "you" : m.handle, cat, range),
		you,
		following: followedSet.has(m.handle),
	})
	const pool = scope === "following" ? following : EVERYONE
	const rows = ranked([row(YOU, true), ...pool.map((m) => row(m))], cat)
	const top = rows.slice(0, 10)
	const mine = rows.find((r) => r.you)
	const showMine = mine && !top.includes(mine)
	const others = rows.filter((r) => !r.you)

	return (
		<div className={`${WRAP} flex flex-col gap-7 pt-6 sm:pt-10 [&>*]:max-w-3xl`}>
			<div>
				<PageTitle className="text-3xl text-white sm:text-4xl">Leaderboards</PageTitle>
				<p className="mt-1 text-sm text-gray-400">
					{SETS[set].name}: {SETS[set].why}
				</p>
			</div>

			<div className="flex flex-wrap items-center gap-3">
				<Segmented<Range>
					label="Date range"
					value={range}
					onChange={setRange}
					options={(Object.keys(RANGES) as Range[]).map((k) => ({
						key: k,
						label: RANGES[k].label,
					}))}
				/>
				<Segmented<Scope>
					label="Whose board"
					size="sm"
					value={scope}
					onChange={setScope}
					options={[
						{ key: "following", label: "People you follow", count: following.length },
						{ key: "everyone", label: "Everyone" },
					]}
				/>
			</div>

			{scope === "following" && following.length > 1 && (
				<Standing following={following} range={range} set={set} />
			)}

			<div className="flex flex-col gap-2">
				<SegmentedTabs
					label="Category"
					value={cat.key}
					onChange={setCatKey}
					tabs={cats.map((c) => ({ key: c.key, label: c.tab }))}
				/>
				<p className="text-sm text-gray-400">{cat.line}</p>
			</div>

			{scope === "following" && following.length === 0 ? (
				<Quiet>
					<p>You don't follow anyone yet, so this board would only have you on it.</p>
					<p className="mt-1 text-gray-400">
						Here's who leads Everyone: follow one and they show up here.
					</p>
					<ol className="mt-4 flex flex-col gap-1">
						{ranked(
							EVERYONE.map((m) => row(m)),
							cat,
						)
							.slice(0, 3)
							.map((r) => (
								<BoardRow
									key={r.handle}
									r={r}
									words={words}
									follow={followNow}
									setFollow={setFollowNow}
									showFollow
								/>
							))}
					</ol>
				</Quiet>
			) : scope === "following" && following.length === 1 ? (
				<Duel them={following[0]} range={range} set={set} />
			) : others.length === 0 ? (
				<Quiet>
					Nobody you follow has{" "}
					{cat.tab === "Furthest back" ? "scored an old title" : `any ${cat.unit[1]}`}{" "}
					{RANGES[range].label.toLowerCase()} yet.
					{range === "week" && " The month board has more going on."}
				</Quiet>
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
					{!mine && (
						<li className="px-3 pt-3 text-sm text-gray-400">
							You're not on this board {RANGES[range].label.toLowerCase()} yet.
						</li>
					)}
				</ol>
			)}

			<p className="text-sm text-gray-400">
				{RANGES[range].resets}
				{scope === "everyone" &&
					` ${RANGES[range].active} members were active ${range === "week" ? "this week" : range === "month" ? "this month" : "this season"}. Members who hide their scores don't appear.`}
			</p>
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
			className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${r.you ? "bg-white/[0.06] ring-1 ring-white/15" : ""}`}
		>
			<span
				className={`w-8 text-sm font-black tabular-nums ${r.rank === 1 ? "text-white" : "text-gray-500"}`}
			>
				{ordinal(r.rank)}
			</span>
			<Face handle={r.handle} color={r.color} size="xs" />
			<span
				className={`min-w-0 flex-1 truncate text-sm ${r.you ? "font-bold text-white" : "font-semibold text-gray-100"}`}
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

/** One person followed: a side-by-side per category, not a table of two. */
function Duel({ them, range, set }: { them: Member; range: Range; set: SetKey }) {
	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-3">
				<Face handle={YOU.handle} color={YOU.color} size="xs" />
				<Face handle={them.handle} color={them.color} size="xs" />
				<p className="text-sm text-gray-200">
					You and <b className="text-white">@{them.handle}</b>, {RANGES[range].label.toLowerCase()}
				</p>
			</div>
			<ul className="divide-y divide-white/10 rounded-2xl bg-white/[0.035] px-4 ring-1 ring-white/10">
				{SETS[set].cats.map((c) => {
					const a = valueOf("you", c, range)
					const b = valueOf(them.handle, c, range)
					const fmt = (n: number) => (n === 0 ? "none" : (c.words?.(n) ?? String(n)))
					const lead =
						a === b
							? "level"
							: (c.ascending ? (a || 9999) < (b || 9999) : a > b)
								? "you lead"
								: `@${them.handle} leads`
					return (
						<li
							key={c.key}
							className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm"
						>
							<span className="font-semibold text-gray-100">{c.tab}</span>
							<span className="text-gray-300 tabular-nums">
								You {fmt(a)} · @{them.handle} {fmt(b)} ·{" "}
								<span className="font-semibold text-white">{lead}</span>
							</span>
						</li>
					)
				})}
			</ul>
		</div>
	)
}

/** Where you stand among people you follow: the two categories where you place best, in one sentence. */
function Standing({ following, range, set }: { following: Member[]; range: Range; set: SetKey }) {
	const places = SETS[set].cats
		.map((c) => {
			const rows = ranked(
				[
					{
						handle: YOU.handle,
						color: YOU.color,
						value: valueOf("you", c, range),
						you: true,
						following: false,
					},
					...following.map((m) => ({
						handle: m.handle,
						color: m.color,
						value: valueOf(m.handle, c, range),
						you: false,
						following: true,
					})),
				],
				c,
			)
			return { c, rank: rows.find((r) => r.you)?.rank ?? null }
		})
		.filter((p) => p.rank != null)
		.sort((a, z) => (a.rank ?? 99) - (z.rank ?? 99))
		.slice(0, 2)
	if (places.length === 0)
		return (
			<p className="text-lg text-gray-300">
				You're not on these boards {RANGES[range].label.toLowerCase()} yet.
			</p>
		)
	return (
		<p className="text-lg text-gray-200">
			{RANGES[range].title}, among the {following.length} people you follow, you're{" "}
			{places.map((p, i) => (
				<span key={p.c.key}>
					{i > 0 && " and "}
					<b className="text-white">{ordinal(p.rank ?? 0)}</b> at {p.c.tab.toLowerCase()}
				</span>
			))}
			.
		</p>
	)
}

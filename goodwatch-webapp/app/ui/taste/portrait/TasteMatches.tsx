import { createMediaKey } from "~/types/user-data"
import { usePosterScores } from "~/ui/poster-card/marks"
import { Link } from "@remix-run/react"
import { useRef, useState } from "react"
import { tastePath } from "~/domain/member-paths"
import type { FollowState } from "~/domain/community"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { FollowButton, FollowsYouTag } from "~/ui/community/FollowButton"
import { SectionHeading, PageTitle } from "~/ui/heading"
import { ProfilePoster, TILE } from "~/ui/profile/parts"
import { Pills } from "~/ui/profile/taste/parts"
import { SELECTED_QUIET_CARD } from "~/ui/selection/selected"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { MatchBasis } from "~/ui/profile/MatchBasis"
import { TmdbImage } from "~/ui/TmdbImage"

type Match = SimilarTasteData["matches"][number]
type Title = Match["both"][number] & { score?: number }
type Change = (handle: string, state: FollowState) => void
type PersonProps = { person: Match; change: Change }

export function unratedPicks(m: Match, scores: ReturnType<typeof usePosterScores>) {
	return m.picks.filter((t) => scores?.[createMediaKey(t.mediaType, t.tmdbId)]?.score == null)
}

export function MatchPoster({ title: t, handle }: { title: Title; handle: string }) {
	return (
		<ProfilePoster
			title={{
				...t,
				key: `${t.mediaType}-${t.tmdbId}`,
				date: null,
				score: t.score ?? null,
				gw: t.gw ?? null,
			}}
			owner={handle}
		/>
	)
}

function Handle({ person }: { person: Match }) {
	return (
		<span className="inline-flex max-w-full flex-wrap items-center gap-2">
			<Link to={tastePath(person.handle)} className="relative font-bold break-all hover:underline">
				@{person.handle}
			</Link>
			{person.state === "followsYou" && <FollowsYouTag />}
		</span>
	)
}

function Follow({ person, change }: PersonProps) {
	return (
		<FollowButton
			key={person.handle}
			handle={person.handle}
			state={person.state}
			size="sm"
			onChange={(state) => change(person.handle, state)}
		/>
	)
}
function Backdrop({ title }: { title?: Title }) {
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit] bg-gray-950"
		>
			{title?.backdrop && (
				<TmdbImage
					kind="backdrop"
					path={title.backdrop}
					width={1100}
					alt=""
					className="size-full object-cover opacity-65"
				/>
			)}
			<div className="absolute inset-0 bg-linear-to-r from-gray-950 via-gray-950/75 to-gray-950/50 sm:to-gray-950/20" />
		</div>
	)
}
function Twin({
	person: p,
	change,
	selected,
	select,
}: PersonProps & { selected: boolean; select: () => void }) {
	const [first, ...rest] = p.picks
	return (
		<article className={`${TILE} relative isolate p-4 sm:p-8`}>
			<Backdrop title={first} />
			{/* Keep the row button a sibling of the independent links, follow and poster actions. */}
			<button
				type="button"
				aria-label={"Select @" + p.handle}
				aria-pressed={selected}
				onClick={select}
				className="absolute inset-0 cursor-pointer rounded-[inherit] hover:ring-1 hover:ring-white/40 focus-visible:outline-2 focus-visible:outline-white aria-pressed:ring-2 aria-pressed:ring-emerald-300"
			/>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="min-w-0 space-y-3">
					<div className="flex flex-wrap items-center gap-3">
						<ProfileAvatar handle={p.handle} avatar={p.avatar} size="sm" />
						<div className="min-w-0">
							<h4 className="text-xl">
								<Handle person={p} />
							</h4>
							<div className="flex flex-wrap items-center gap-x-3 text-xs text-gray-300 sm:text-sm">
								<MatchBasis shared={p.shared} percent={p.percent} compact />
								Match {p.percent}
							</div>
						</div>
						<Follow person={p} change={change} />
					</div>
					<p className="text-sm text-gray-300">
						Average rating gap · <b className="text-white">{p.gap.toFixed(2)}</b>{" "}
						{p.gap === 1 ? "point" : "points"}
					</p>
				</div>
				{p.both.length > 0 && (
					<p className="max-w-xl rounded-xl bg-gray-950/60 px-3 py-2 text-sm text-gray-300">
						You both loved{" "}
						{p.both.slice(0, 3).map((t, i) => (
							<span key={t.href}>
								{i > 0 ? " · " : ""}
								<Link to={t.href} className="relative font-semibold text-white hover:underline">
									{t.title}
								</Link>
							</span>
						))}
					</p>
				)}
			</div>
			{first ? (
				<div className="mt-6 grid items-end gap-6 sm:mt-12 lg:grid-cols-[minmax(0,1fr)_auto]">
					<div className="flex min-w-0 items-end gap-4 sm:gap-6">
						<div className="relative w-32 shrink-0 sm:w-48">
							<MatchPoster key={first.href} title={first} handle={p.handle} />
						</div>
						<div className="min-w-0 space-y-2 pb-2">
							<p className="text-xs font-bold tracking-wide text-balance text-teal-300 uppercase">
								Their pick · Unrated by you
							</p>
							<PageTitle
								as="p"
								className="text-2xl leading-tight [overflow-wrap:anywhere] sm:text-5xl"
							>
								<Link to={first.href} className="relative hover:underline">
									{first.title}
								</Link>
							</PageTitle>
							<p className="text-sm text-gray-300">
								{first.year && first.year + " · "}Rated {first.score}/10
							</p>
						</div>
					</div>
					{rest.length > 0 && (
						<div className="w-full max-w-md space-y-3 lg:w-[34vw]">
							<p className="text-sm font-bold">More you haven’t rated</p>
							<div className="flex gap-2 sm:gap-3">
								{rest.map((t) => (
									<div key={t.href} className="relative min-w-0 max-w-36 flex-1">
										<MatchPoster title={t} handle={p.handle} />
									</div>
								))}
							</div>
						</div>
					)}
				</div>
			) : (
				<p className="mt-4 text-sm text-gray-300">No unrated picks to show.</p>
			)}
		</article>
	)
}

function Preview({ person: p, change }: PersonProps) {
	const title = p.picks[0] ?? p.both[0]
	return (
		<article
			aria-live="polite"
			className={`${TILE} relative isolate flex h-full min-w-0 items-center gap-3 p-4`}
		>
			<Backdrop title={title} />
			{title && (
				<div key={title.href} className="w-32 shrink-0">
					<MatchPoster title={title} handle={p.handle} />
				</div>
			)}
			<div className="min-w-0 space-y-2">
				<Handle person={p} />
				<p className="flex flex-wrap items-center gap-x-2 text-xs text-gray-300">
					<MatchBasis shared={p.shared} percent={p.percent} compact />
					Match {p.percent}
				</p>
				{title ? (
					<>
						<p className="text-xs text-gray-300">
							{p.picks.length ? "Their pick · Unrated by you" : "You both loved"}
						</p>
						<Link
							className="block text-lg font-bold leading-tight [overflow-wrap:anywhere] hover:underline"
							to={title.href}
						>
							{title.title}
						</Link>
					</>
				) : (
					<p className="text-sm">No unrated picks to show.</p>
				)}
				<Follow person={p} change={change} />
			</div>
		</article>
	)
}
type GroupProps = { rows: Match[]; change: Change }
const pageSize = 6
function LikeMinded({ rows, change }: GroupProps) {
	const [index, setIndex] = useState(0)
	const preview = useRef<HTMLDivElement>(null)
	const start = Math.floor(index / pageSize) * pageSize
	const end = Math.min(start + pageSize, rows.length)
	const arrow = "rounded-full bg-white/10 px-4 py-3 disabled:opacity-40"
	return (
		<section aria-label="Like-minded" className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<SectionHeading as="h3" size="group">
					<span className="text-lime-400">Like-minded</span>{" "}
					<span className="text-sm text-gray-400">{rows.length}</span>
				</SectionHeading>
				{rows.length > pageSize && (
					<div className="flex items-center gap-2 text-sm text-gray-300">
						<button
							type="button"
							className={arrow}
							aria-label="Previous six"
							disabled={!start}
							onClick={() => setIndex(start - pageSize)}
						>
							←
						</button>
						<span aria-live="polite">
							{start + 1}–{end} of {rows.length}
						</span>
						<button
							type="button"
							className={arrow}
							aria-label="Next six"
							disabled={end === rows.length}
							onClick={() => setIndex(end)}
						>
							→
						</button>
					</div>
				)}
			</div>
			<div className="grid gap-3 lg:grid-cols-2">
				<div ref={preview} className="min-w-0 scroll-mt-24 lg:order-last">
					<Preview person={rows[index]} change={change} />
				</div>
				<div className="space-y-1">
					{rows.slice(start, end).map((p, i) => (
						<button
							type="button"
							key={p.handle}
							aria-pressed={start + i === index}
							aria-label={"Preview @" + p.handle + ", " + p.shared + " in common"}
							onClick={() => {
								setIndex(start + i)
								preview.current?.scrollIntoView({ block: "nearest" })
							}}
							className={`flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-sm focus-visible:outline-2 focus-visible:outline-white ${start + i === index ? SELECTED_QUIET_CARD : "hover:bg-white/5"}`}
						>
							<ProfileAvatar handle={p.handle} avatar={p.avatar} size="xs" />
							<b className="truncate">@{p.handle}</b>
							<span className="ml-auto shrink-0 text-xs text-gray-300">
								{p.shared} in common{" "}
								<span aria-hidden className="ml-1 text-base">
									›
								</span>
							</span>
						</button>
					))}
				</div>
			</div>
		</section>
	)
}
const filters = [
	{ name: "Everyone", test: () => true },
	{ name: "3+ shared shows", test: (m: Match) => m.shows >= 3 },
	{ name: "New picks", test: (m: Match) => m.picks.length > 0 },
	{ name: "4+ shared favorites", test: (m: Match) => m.both.length >= 4 },
]
function Surprise({ rows, change }: GroupProps) {
	const [tier, setTier] = useState(rows[0].tier)
	const [filter, setFilter] = useState(filters[0])
	const [index, setIndex] = useState(0)
	const pool = rows.filter((m) => m.tier === tier && filter.test(m))
	const selected = Math.min(index, pool.length - 1)
	const groups = [...new Set(rows.map((m) => m.tier))]
	return (
		<section
			aria-label="Find someone unexpected"
			className="space-y-4 border-t border-white/10 pt-5"
		>
			<SectionHeading as="h3" size="group">
				Find someone unexpected
			</SectionHeading>
			<div className="grid grid-cols-3 gap-1 sm:flex sm:gap-5">
				{groups.map((name) => (
					<button
						type="button"
						key={name}
						aria-pressed={tier === name}
						onClick={() => {
							setTier(name)
							setFilter(filters[0])
							setIndex(0)
						}}
						className="border-b-2 border-transparent pb-2 text-xs font-semibold aria-pressed:border-white sm:text-base"
					>
						{name}{" "}
						<span className="block text-gray-400 sm:inline">
							{rows.filter((m) => m.tier === name).length}
						</span>
					</button>
				))}
			</div>
			<Pills
				label="Filter members"
				value={filter.name}
				options={filters.map(({ name }) => ({ value: name, label: name }))}
				onChange={(name) => {
					setFilter(filters.find((f) => f.name === name) ?? filters[0])
					setIndex(0)
				}}
			/>
			{pool.length > 1 && (
				<button
					type="button"
					className="rounded-full bg-white/10 px-4 py-3 text-sm font-bold hover:bg-white/20"
					onClick={() =>
						setIndex((selected + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length)
					}
				>
					Surprise me · {pool.length} members
				</button>
			)}
			{pool.length ? (
				<Preview person={pool[selected]} change={change} />
			) : (
				<p className="text-sm text-gray-300">Nobody matches this filter yet.</p>
			)}
		</section>
	)
}

export function TasteMatches({ matches }: { matches: Match[] }) {
	const [selectedTwin, selectTwin] = useState<string | null>(null)
	const [states, setStates] = useState<Map<string, FollowState>>(new Map())
	const change: Change = (handle, state) => setStates((old) => new Map(old).set(handle, state))
	const scores = usePosterScores()
	const rows = matches.map((m) => ({
		...m,
		picks: unratedPicks(m, scores),
		state: states.get(m.handle) ?? m.state,
	}))
	const twins = rows.filter((m) => m.tier === "Taste twins")
	const like = rows.filter((m) => m.tier === "Like-minded")
	const other = rows.slice(twins.length + like.length)
	return (
		<>
			<p className="-mt-4 text-sm text-gray-300">
				{twins.length > 0 && (
					<>
						Taste twins have a match of 95 or higher, at least 30 titles in common and an average
						rating gap of one point or less.{" "}
					</>
				)}{" "}
				Within each group, the most titles in common come first. Ties go by match, then handle.
			</p>
			{twins.length > 0 && (
				<section aria-label="Taste twins" className="space-y-4">
					<SectionHeading as="h3" size="group">
						<span className="text-emerald-300">Taste twins</span>{" "}
						<span className="text-sm text-gray-400">{twins.length}</span>
					</SectionHeading>
					{twins.map((person) => (
						<Twin
							key={person.handle}
							person={person}
							change={change}
							selected={selectedTwin === person.handle}
							select={() => selectTwin(person.handle)}
						/>
					))}
				</section>
			)}
			{like.length > 0 && <LikeMinded rows={like} change={change} />}
			{other.length > 0 && <Surprise rows={other} change={change} />}
		</>
	)
}

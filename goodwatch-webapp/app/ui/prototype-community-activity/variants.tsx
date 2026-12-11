// PROTOTYPE - throwaway (community activity exploration). Seven placements of member activity, each at the size the
// switcher picks (Nobody, 1, 3 or 30 people involved).
import { UserGroupIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import ScoreRing from "~/ui/details/hero/ScoreRing"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { Segmented } from "~/ui/selection/Segmented"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { ShareListTile } from "~/ui/share-lists/ShareListTile"
import {
	type ActivityEvent,
	ALL_EVENTS,
	type EventKind,
	type FeedItem,
	type Member,
	MEMBERS,
	type People,
	TITLE_PAGE,
	TITLES,
	DEFAULT_KINDS,
	K_AVERAGE,
	K_TITLE,
	combineBursts,
	dayOf,
	eventsFor,
	followOpinions,
	involved,
	memberByHandle,
	neighborHistogram,
	neighborsFor,
	onePerPerson,
	shareListOf,
	weekStats,
	whenOf,
} from "./data"
import {
	Avatar,
	AvatarStack,
	CompactRow,
	FeedRow,
	FollowButton,
	Handle,
	Histogram,
	InlineScore,
	MemberSuggestion,
	Panel,
	Placement,
	Poster,
	RateCta,
	Review,
	histogramWords,
} from "./parts"

type VariantProps = { people: People }

// Members with public scores the viewer doesn't follow yet, closest taste first: who to suggest.
const suggestionsFor = (exclude: string[], count = 3) =>
	MEMBERS.filter(
		(x) => !exclude.includes(x.handle) && !x.hides.scores && !x.hides.activity && x.shared >= 30,
	)
		.sort((a, b) => b.match - a.match)
		.slice(0, count)

/** Feed items grouped by Today / Yesterday / Earlier this week. */
function byDay(items: FeedItem[]) {
	const groups: { day: string; items: FeedItem[] }[] = []
	for (const item of items) {
		const ago = item.type === "burst" ? item.ago : item.event.ago
		const day = dayOf(ago)
		const last = groups[groups.length - 1]
		if (last?.day === day) last.items.push(item)
		else groups.push({ day, items: [item] })
	}
	return groups
}

const whoOf = (item: FeedItem) => (item.type === "burst" ? item.who : item.event.who)

function DayFeed({ items, limit }: { items: FeedItem[]; limit?: number }) {
	const [all, setAll] = useState(false)
	const shown = limit && !all ? items.slice(0, limit) : items
	return (
		<div>
			{byDay(shown).map((group) => (
				<section key={group.day} className="mt-6 first:mt-0">
					<SectionHeading as="h3" size="group" className="border-b border-white/10 pb-2">
						{group.day}
					</SectionHeading>
					<ul className="divide-y divide-white/[0.06]">
						{group.items.map((item, i) => (
							<FeedRow
								key={item.type === "burst" ? item.events[0].id : item.event.id}
								item={item}
								showAvatar={i === 0 || whoOf(group.items[i - 1]) !== whoOf(item)}
							/>
						))}
					</ul>
				</section>
			))}
			{limit && items.length > limit && !all && (
				<button
					type="button"
					onClick={() => setAll(true)}
					className="mt-4 h-10 w-full rounded-full bg-white/[0.06] text-sm font-bold text-gray-200 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]"
				>
					Show {items.length - limit} more
				</button>
			)}
		</div>
	)
}

// ============================================================================================================
// 1. Start page section
// ============================================================================================================

function weekSentence(people: People) {
	const s = weekStats(people)
	if (people === 0) return null
	if (people === 1)
		return (
			<>
				Just <Handle handle="ana" /> so far this week: {s.ratings} ratings and a share list.
			</>
		)
	return (
		<>
			{s.members} members rated {s.ratings} titles and finished {s.finished} shows this week.
		</>
	)
}

export function StartSection({ people }: VariantProps) {
	const members = involved(people).map((x) => x.handle)
	const items = combineBursts(eventsFor(members))
	const s = weekStats(people)
	return (
		<div>
			<Placement>Start page, a section under Tonight’s pick</Placement>
			<section>
				<div className="flex items-end justify-between gap-4">
					<SectionHeading>Members this week</SectionHeading>
					{people > 0 && (
						<Link
							to="?v=page"
							className="text-sm font-semibold text-amber-300 hover:text-amber-200"
						>
							See all
						</Link>
					)}
				</div>
				{people === 0 ? (
					<div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 ring-1 ring-white/10">
						<p className="text-[15px] text-gray-300">
							Quiet so far. When members rate something, finish a show or make a share list, it
							shows up here.
						</p>
						<RateCta>Be the first: rate something</RateCta>
					</div>
				) : (
					<>
						<p className="mt-1 text-[15px] text-gray-300">{weekSentence(people)}</p>
						{people === 30 ? (
							<div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
								<div>
									<Caption>What members are watching</Caption>
									<div className="-mx-4 mt-3 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
										<ul className="flex w-max gap-4">
											{s.watching.map((w) => (
												<li key={w.title.key} className="w-[132px] sm:w-[168px]">
													<Poster title={w.title} width={168} className="w-full!" />
													<p className="mt-2 text-sm text-gray-300">
														<span className="font-semibold text-white">{w.members} members</span>{" "}
														watching
													</p>
												</li>
											))}
											{s.loved.map((l) => (
												<li key={`loved-${l.title.key}`} className="w-[132px] sm:w-[168px]">
													<Poster title={l.title} width={168} className="w-full!" />
													<p className="mt-2 text-sm text-gray-300">
														<span className="font-semibold text-white">{l.members} members</span>{" "}
														gave it 8 or more
													</p>
												</li>
											))}
										</ul>
									</div>
								</div>
								<div>
									<Caption>Just rated</Caption>
									<ul className="mt-1">
										{onePerPerson(items, 5).map((item) => (
											<CompactRow
												key={item.type === "burst" ? item.events[0].id : item.event.id}
												item={item}
											/>
										))}
									</ul>
								</div>
							</div>
						) : (
							<ul className="mt-2 divide-y divide-white/[0.06]">
								{onePerPerson(items, 3).map((item) => (
									<FeedRow
										key={item.type === "burst" ? item.events[0].id : item.event.id}
										item={item}
									/>
								))}
							</ul>
						)}
					</>
				)}
			</section>
		</div>
	)
}

// ============================================================================================================
// 2. Members page (new nav entry)
// ============================================================================================================

const PAGE_FILTERS: { key: string; label: string; kinds: EventKind[] }[] = [
	{ key: "all", label: "Everything", kinds: DEFAULT_KINDS },
	{ key: "rated", label: "Ratings", kinds: ["rated"] },
	{ key: "finished", label: "Finished shows", kinds: ["finished"] },
	{ key: "list", label: "Share lists", kinds: ["list"] },
]

export function MembersPage({ people }: VariantProps) {
	const [filter, setFilter] = useState("all")
	const [follows, setFollows] = useState<string[]>([])
	const members = involved(people).map((x) => x.handle)
	const kinds = PAGE_FILTERS.find((f) => f.key === filter)?.kinds ?? DEFAULT_KINDS
	const items = combineBursts(eventsFor(members, kinds))
	const s = weekStats(people)
	const lists = ALL_EVENTS.filter((e) => e.kind === "list" && ["ana", "mika"].includes(e.who))
	const toggle = (handle: string, on: boolean) =>
		setFollows((f) => (on ? [...f, handle] : f.filter((x) => x !== handle)))
	return (
		<div>
			<Placement>A new entry in the main nav: Members</Placement>
			<CardFonts />
			<PageTitle className="text-3xl text-white sm:text-4xl">Members</PageTitle>
			<p className="mt-1 max-w-2xl text-[15px] text-gray-300">
				What people on GoodWatch are rating, finishing and sharing, from public profiles.
			</p>
			<div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
				<div className="min-w-0">
					{people > 0 && (
						<Segmented
							label="Show"
							options={PAGE_FILTERS.map((f) => ({ key: f.key, label: f.label }))}
							value={filter}
							onChange={setFilter}
							size="sm"
							className="mb-5"
						/>
					)}
					{people === 0 ? (
						<>
							<Panel>
								<p className="text-[15px] text-gray-200">
									Nobody has rated anything yet this week.
								</p>
								<p className="mt-1 text-sm text-gray-400">
									Ratings, finished shows and share lists from public profiles land here as they
									happen.
								</p>
							</Panel>
							<SectionHeading as="h2" size="group" className="mt-8 mb-4">
								Share lists from members
							</SectionHeading>
							<ul className="grid grid-cols-1 gap-x-6 gap-y-10 min-[480px]:grid-cols-2">
								{lists.map((e) => {
									const list = shareListOf(e)
									return list ? <ShareListTile key={list.id} list={list} handle={e.who} /> : null
								})}
							</ul>
						</>
					) : items.length ? (
						<DayFeed items={items} limit={people === 30 ? 10 : undefined} />
					) : (
						<p className="text-[15px] text-gray-400">Nothing of this kind yet this week.</p>
					)}
				</div>
				<aside className="flex flex-col gap-5">
					<Panel>
						<SectionHeading as="h2" size="group">
							This week
						</SectionHeading>
						{people === 0 ? (
							<p className="mt-2 text-sm text-gray-400">A quiet week so far.</p>
						) : (
							<ul className="mt-3 space-y-3 text-[15px] leading-6 text-gray-300">
								<li>
									<span className="font-semibold text-white">
										{s.members === 1 ? "One member" : `${s.members} members`}
									</span>{" "}
									rated {s.ratings} titles
								</li>
								{s.watching[0] && (
									<li>
										Most watched:{" "}
										<span className="font-semibold text-white">{s.watching[0].title.title}</span>,
										by {s.watching[0].members} members
									</li>
								)}
								{s.loved[0] && (
									<li>
										Most loved:{" "}
										<span className="font-semibold text-white">{s.loved[0].title.title}</span>,{" "}
										{s.loved[0].members} members gave it 8 or more
									</li>
								)}
								{people < K_TITLE && (
									<li className="text-sm text-gray-400">
										Most watched and most loved show up once 10 members are behind a title.
									</li>
								)}
							</ul>
						)}
					</Panel>
					<Panel>
						<SectionHeading as="h2" size="group">
							People to follow
						</SectionHeading>
						<p className="mt-1 text-sm text-gray-400">
							Public profiles whose scores run closest to yours.
						</p>
						<ul className="mt-2 divide-y divide-white/[0.06]">
							{suggestionsFor([], 4).map((member) => (
								<MemberSuggestion
									key={member.handle}
									member={member}
									reason={`${member.shared} titles in common`}
									following={follows.includes(member.handle)}
									onFollow={(on) => toggle(member.handle, on)}
								/>
							))}
						</ul>
					</Panel>
				</aside>
			</div>
		</div>
	)
}

// ============================================================================================================
// 3. Following feed page
// ============================================================================================================

const KIND_CHOICES: { kind: EventKind; label: string }[] = [
	{ kind: "rated", label: "Ratings and reviews" },
	{ kind: "finished", label: "Finished shows" },
	{ kind: "list", label: "New share lists" },
	{ kind: "achievement", label: "Achievements" },
	{ kind: "wishlist", label: "Wishlist adds" },
	{ kind: "episode", label: "Single episodes" },
]

function Switch({
	on,
	onChange,
	label,
}: {
	on: boolean
	onChange: (on: boolean) => void
	label: string
}) {
	return (
		<label className="flex cursor-pointer items-center justify-between gap-4 py-2 text-[15px] text-gray-200">
			{label}
			<button
				type="button"
				role="switch"
				aria-checked={on}
				aria-label={label}
				onClick={() => onChange(!on)}
				className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${on ? "bg-amber-400" : "bg-white/15"}`}
			>
				<span
					className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200 ${on ? "translate-x-4" : ""}`}
				/>
			</button>
		</label>
	)
}

function KindsMenu({
	kinds,
	setKinds,
}: {
	kinds: EventKind[]
	setKinds: (k: EventKind[]) => void
}) {
	const [open, setOpen] = useState(false)
	const off = KIND_CHOICES.filter((c) => !kinds.includes(c.kind)).map((c) => c.label.toLowerCase())
	return (
		<div className="relative">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className="h-9 rounded-full bg-white/[0.06] px-4 text-sm font-bold text-gray-200 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]"
			>
				What shows here
			</button>
			<div
				className={`absolute right-0 z-20 mt-2 w-72 origin-top-right rounded-2xl bg-gray-900 p-4 shadow-2xl ring-1 ring-white/15 transition-[opacity,transform] duration-150 ${
					open ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"
				}`}
			>
				{KIND_CHOICES.map((c) => (
					<Switch
						key={c.kind}
						label={c.label}
						on={kinds.includes(c.kind)}
						onChange={(on) => setKinds(on ? [...kinds, c.kind] : kinds.filter((k) => k !== c.kind))}
					/>
				))}
				{off.length > 0 && <p className="mt-2 text-xs text-gray-500">Off: {off.join(", ")}.</p>}
			</div>
		</div>
	)
}

export function FollowingFeed({ people }: VariantProps) {
	const start = useMemo(() => involved(people).map((x) => x.handle), [people])
	const [follows, setFollows] = useState<string[]>(start)
	const [kinds, setKinds] = useState<EventKind[]>(DEFAULT_KINDS)
	useEffect(() => setFollows(start), [start])
	const items = combineBursts(eventsFor(follows, kinds))
	const toggle = (handle: string, on: boolean) =>
		setFollows((f) => (on ? [...f, handle] : f.filter((x) => x !== handle)))
	const suggestions = suggestionsFor(start, 3)
	return (
		<div className="mx-auto max-w-3xl">
			<Placement>
				Its own page, /following, linked from the profile menu and the Members page
			</Placement>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<PageTitle className="text-3xl text-white sm:text-4xl">Following</PageTitle>
					<p className="mt-1 text-[15px] text-gray-300">
						{follows.length === 0
							? "Ratings, finished shows and share lists from people you follow."
							: `What the ${follows.length === 1 ? "person" : `${follows.length} people`} you follow rated, finished and shared.`}
					</p>
				</div>
				{follows.length > 0 && <KindsMenu kinds={kinds} setKinds={setKinds} />}
			</div>

			{follows.length === 0 ? (
				<Panel className="mt-6">
					<p className="text-lg font-semibold text-white">You’re not following anyone yet</p>
					<p className="mt-1 text-[15px] text-gray-300">
						Follow a few people whose scores run close to yours. Their ratings, finished shows and
						share lists collect here.
					</p>
					<ul className="mt-3 divide-y divide-white/[0.06]">
						{suggestions.map((member) => (
							<MemberSuggestion
								key={member.handle}
								member={member}
								reason={`${member.shared} titles in common`}
								following={follows.includes(member.handle)}
								onFollow={(on) => toggle(member.handle, on)}
							/>
						))}
					</ul>
				</Panel>
			) : (
				<div className="mt-6">
					{items.length ? (
						<DayFeed items={items} limit={follows.length >= 10 ? 12 : undefined} />
					) : (
						<p className="text-[15px] text-gray-400">Nothing new from them this week.</p>
					)}
					{follows.length < 5 && (
						<Panel className="mt-8">
							<p className="font-semibold text-white">More people with your taste</p>
							<ul className="mt-1 divide-y divide-white/[0.06]">
								{suggestionsFor(follows, 3).map((member) => (
									<MemberSuggestion
										key={member.handle}
										member={member}
										reason={`${member.shared} titles in common`}
										following={follows.includes(member.handle)}
										onFollow={(on) => toggle(member.handle, on)}
									/>
								))}
							</ul>
						</Panel>
					)}
				</div>
			)}
		</div>
	)
}

// ============================================================================================================
// 4. Profile tab
// ============================================================================================================

const PROFILE_TABS = ["Overview", "Taste", "Scores", "Seen", "Wishlist", "Lists", "Following"]

function personSummary(events: ActivityEvent[]) {
	const rated = events.filter((e) => e.kind === "rated").length
	const finished = events.filter((e) => e.kind === "finished")
	const lists = events.filter((e) => e.kind === "list")
	const ach = events.filter((e) => e.kind === "achievement")
	const parts: ReactNode[] = []
	if (rated) parts.push(`rated ${rated === 1 ? "a title" : `${rated} titles`}`)
	if (finished[0]) parts.push(`finished ${finished[0].title?.title}`)
	if (lists[0]) parts.push("made a share list")
	if (ach[0]) parts.push(`reached ${ach[0].achievement?.name}`)
	if (!parts.length) return "Quiet this week"
	const text = parts.join(", ")
	return text.charAt(0).toUpperCase() + text.slice(1)
}

function PersonCard({ member }: { member: Member }) {
	const events = eventsFor([member.handle])
	const summary = member.hides.activity ? "Keeps activity private" : personSummary(events)
	const posters = events.filter((e) => (e.kind === "rated" || e.kind === "finished") && e.title)
	const seen = new Set<string>()
	const unique = posters.filter(
		(e) => !seen.has(e.title?.key ?? "") && seen.add(e.title?.key ?? ""),
	)
	const last = events[0]
	return (
		<li>
			<Panel className="h-full">
				<div className="flex items-center gap-3">
					<Avatar member={member} />
					<div className="min-w-0 flex-1">
						<p className="truncate text-[15px]">
							<Handle handle={member.handle} />
						</p>
						<p className="truncate text-sm text-gray-400">
							{member.hides.scores ? "Keeps scores private" : `${member.match}% match`}
							{last ? ` · active ${whenOf(last.ago)}` : ""}
						</p>
					</div>
					<FollowButton handle={member.handle} size="sm" following />
				</div>
				<p className="mt-3 text-[15px] text-gray-300">{summary}</p>
				{unique.length > 0 && (
					<div className="mt-3 grid grid-cols-4 gap-2">
						{unique.slice(0, 4).map((e) => (
							<Poster
								key={e.id}
								title={e.title as (typeof TITLES)["odyssey"]}
								by={e.who}
								score={e.score}
								width={96}
								className="w-auto!"
							/>
						))}
					</div>
				)}
			</Panel>
		</li>
	)
}

export function ProfileTab({ people }: VariantProps) {
	const follows = involved(people)
	const tabs = useRef<HTMLElement>(null)
	useEffect(() => {
		if (tabs.current) tabs.current.scrollLeft = tabs.current.scrollWidth
	}, [])
	const [all, setAll] = useState(false)
	const shown = all ? follows : follows.slice(0, 8)
	const you = MEMBERS[29]
	return (
		<div>
			<Placement>Your own profile, a Following tab after Lists (only you see it)</Placement>
			<div className="flex items-center gap-4">
				<Avatar member={{ ...you, handle: "you" }} size="md" />
				<div>
					<PageTitle className="text-2xl text-white sm:text-3xl">@you</PageTitle>
					<p className="text-sm text-gray-400">
						Following {people} · {people === 30 ? 12 : people === 3 ? 2 : people === 1 ? 1 : 0}{" "}
						followers
					</p>
				</div>
			</div>
			<nav
				ref={tabs}
				aria-label="Profile"
				className="-mx-4 mt-5 overflow-x-auto border-b border-white/10 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
			>
				<ul className="flex w-max gap-1">
					{PROFILE_TABS.map((tab) => {
						const on = tab === "Following"
						return (
							<li key={tab}>
								<span
									aria-current={on ? "page" : undefined}
									className={`relative flex h-11 items-center px-3 text-[15px] font-semibold ${on ? "text-amber-300" : "text-gray-400"}`}
								>
									{tab}
									{on && (
										<span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-amber-400" />
									)}
								</span>
							</li>
						)
					})}
				</ul>
			</nav>
			<div className="mt-6">
				{follows.length === 0 ? (
					<Panel className="max-w-2xl">
						<p className="text-lg font-semibold text-white">You don’t follow anyone yet</p>
						<p className="mt-1 text-[15px] text-gray-300">
							People you follow show up here, each with what they rated and finished lately.
						</p>
						<ul className="mt-3 divide-y divide-white/[0.06]">
							{suggestionsFor([], 3).map((member) => (
								<MemberSuggestion
									key={member.handle}
									member={member}
									reason={`${member.shared} titles in common`}
								/>
							))}
						</ul>
					</Panel>
				) : (
					<>
						<ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
							{shown.map((member) => (
								<PersonCard key={member.handle} member={member} />
							))}
						</ul>
						{follows.length > shown.length && (
							<button
								type="button"
								onClick={() => setAll(true)}
								className="mt-5 h-10 w-full rounded-full bg-white/[0.06] text-sm font-bold text-gray-200 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12] sm:w-auto sm:px-6"
							>
								Show all {follows.length}
							</button>
						)}
					</>
				)}
			</div>
		</div>
	)
}

// ============================================================================================================
// 5. Drawer from the header
// ============================================================================================================

export function ActivityDrawer({ people }: VariantProps) {
	const [open, setOpen] = useState(false)
	const [tab, setTab] = useState("following")
	useEffect(() => {
		const id = requestAnimationFrame(() => setOpen(true))
		return () => cancelAnimationFrame(id)
	}, [])
	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open])
	const handles = involved(people).map((x) => x.handle)
	const following = combineBursts(eventsFor(handles))
	// All members doesn't depend on follows: it is a typical week at today's size.
	const everyone = combineBursts(eventsFor(involved(30).map((x) => x.handle)))
	const items = tab === "following" ? following : everyone
	const newCount = Math.min(3, items.length)
	const s = weekStats(30)
	return (
		<div>
			<Placement>A people icon in the header opens a drawer, on every page</Placement>
			<div className="flex w-fit items-center gap-4 rounded-2xl bg-white/[0.04] px-4 py-3 ring-1 ring-white/10">
				<p className="text-[15px] text-gray-300">The new header icon:</p>
				<button
					type="button"
					onClick={() => setOpen(true)}
					aria-label="Member activity"
					className="relative flex size-10 items-center justify-center rounded-full bg-white/[0.06] text-gray-200 ring-1 ring-white/15 transition-colors hover:bg-white/[0.12]"
				>
					<UserGroupIcon className="size-5" />
					{people > 0 && (
						<span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-amber-400 ring-2 ring-gray-950" />
					)}
				</button>
			</div>
			<div className="mt-8 max-w-xl">
				<SectionHeading size="group">Any page stays where it is</SectionHeading>
				<p className="mt-1 text-[15px] text-gray-400">
					The drawer slides over the right edge (a sheet from the bottom on phones) and closes with
					Escape or the cross. Open it again with the icon above.
				</p>
			</div>

			<aside
				aria-label="Member activity"
				aria-hidden={!open}
				className={`fixed z-[55] flex flex-col bg-gray-950 shadow-2xl ring-1 ring-white/15 transition-transform duration-300 ease-out motion-reduce:transition-none
					inset-x-0 bottom-0 h-[82vh] rounded-t-2xl
					sm:inset-x-auto sm:top-16 sm:right-0 sm:h-[calc(100%-4rem)] sm:w-[26rem] sm:rounded-none sm:rounded-tl-2xl
					${open ? "translate-y-0 sm:translate-x-0" : "translate-y-full sm:translate-x-full sm:translate-y-0"}`}
			>
				<div className="flex items-center justify-between px-5 pt-4 pb-3">
					<SectionHeading as="h2" size="group">
						Activity
					</SectionHeading>
					<button
						type="button"
						onClick={() => setOpen(false)}
						aria-label="Close"
						className="flex size-9 items-center justify-center rounded-full text-gray-300 hover:bg-white/10"
					>
						<XMarkIcon className="size-5" />
					</button>
				</div>
				<div className="px-5">
					<SegmentedTabs
						label="Whose activity"
						value={tab}
						onChange={setTab}
						tabs={[
							{ key: "following", label: "Following" },
							{ key: "everyone", label: "All members" },
						]}
					/>
				</div>
				<div className="mt-3 flex-1 overflow-y-auto px-5 pb-48 lg:pb-28">
					{tab === "everyone" && (
						<p className="border-b border-white/10 pb-3 text-sm text-gray-400">
							{s.members === 1 ? "One member" : `${s.members} members`} active this week, from
							public profiles.
						</p>
					)}
					{items.length === 0 ? (
						tab === "following" ? (
							<div className="py-4">
								<p className="font-semibold text-white">Nobody to show yet</p>
								<p className="mt-1 text-sm text-gray-400">
									Follow people with your taste and their ratings land here.
								</p>
								<ul className="mt-2 divide-y divide-white/[0.06]">
									{suggestionsFor([], 3).map((member) => (
										<MemberSuggestion
											key={member.handle}
											member={member}
											reason={`${member.match}% match`}
										/>
									))}
								</ul>
							</div>
						) : (
							<p className="py-4 text-sm text-gray-400">
								A quiet week so far. Nobody has rated anything yet.
							</p>
						)
					) : (
						<ul>
							{items.slice(0, 14).map((item, i) => (
								<li
									key={item.type === "burst" ? item.events[0].id : item.event.id}
									className="list-none"
								>
									{i === newCount && newCount > 0 && (
										<p className="my-1 flex items-center gap-2 text-xs font-semibold text-gray-500">
											<span className="h-px flex-1 bg-white/10" />
											Seen before
											<span className="h-px flex-1 bg-white/10" />
										</p>
									)}
									<ul>
										<CompactRow item={item} />
									</ul>
								</li>
							))}
						</ul>
					)}
					{items.length > 0 && (
						<Link
							to={tab === "following" ? "?v=feed" : "?v=page"}
							className="mt-3 inline-block text-sm font-semibold text-amber-300 hover:text-amber-200"
						>
							Open the full page
						</Link>
					)}
				</div>
			</aside>
		</div>
	)
}

// ============================================================================================================
// 6 + 7. Title page
// ============================================================================================================

/** Members who rated the title page's title, all of GoodWatch: a title stat needs 10, an average 25. */
const membersRated = (people: People) => ({ 0: 2, 1: 4, 3: 12, 30: 31 })[people]

function TitleHero({ children }: { children: ReactNode }) {
	const t = TITLE_PAGE
	return (
		<div className="flex flex-col gap-5 sm:flex-row sm:gap-8">
			<Poster title={t} width={200} className="hidden sm:block" />
			<div className="min-w-0 flex-1">
				<div className="flex gap-4">
					<Poster title={t} width={104} className="sm:hidden" />
					<div>
						<PageTitle className="text-3xl text-white sm:text-5xl">{t.title}</PageTitle>
						<p className="mt-1 text-[15px] text-gray-400">
							2026 · Movie · 2 h 53 min · Adventure, Drama
						</p>
					</div>
				</div>
				<div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-4">
					<ScoreRing media={{ details: { goodwatch_overall_score_normalized_percent: t.gw } }} />
					{children}
				</div>
			</div>
		</div>
	)
}

export function TitleBeside({ people }: VariantProps) {
	const opinions = followOpinions(people)
	const [open, setOpen] = useState(false)
	const neighbors = neighborsFor(people)
	const counts = neighborHistogram(neighbors)
	const members = opinions.map((o) => memberByHandle(o.who))
	const named = opinions.slice(0, opinions.length > 2 ? 1 : 2)
	return (
		<div>
			<Placement>Title page, beside the GoodWatch score</Placement>
			<TitleHero>
				{opinions.length > 0 && (
					<button
						type="button"
						aria-expanded={open}
						onClick={() => setOpen(!open)}
						className="group flex items-center gap-3 rounded-xl py-1 pr-2 text-left transition-colors hover:bg-white/[0.04]"
					>
						<AvatarStack members={members} max={4} />
						<span className="flex flex-col leading-tight">
							<span className="text-base font-semibold text-white">
								{named.map((o, i) => (
									<span key={o.who}>
										{i ? (opinions.length > 2 ? ", " : " and ") : ""}@{o.who}{" "}
										<InlineScore score={o.score} by={o.who} />
									</span>
								))}
								{opinions.length > 2 && <> and {opinions.length - 1} more</>}
							</span>
							<span className="text-xs text-gray-300 group-hover:text-white">
								People you follow
							</span>
						</span>
					</button>
				)}
				{neighbors >= K_TITLE && (
					<div className="flex items-center gap-3" title={`${neighbors} taste neighbors rated it`}>
						<div className="w-[5.5rem]">
							<Histogram counts={counts} height={36} compact />
						</div>
						<span className="flex flex-col leading-tight">
							<span className="text-base font-semibold text-white">{histogramWords(counts)}</span>
							<span className="text-xs text-gray-300">Your taste neighbors</span>
						</span>
					</div>
				)}
			</TitleHero>
			{opinions.length === 0 && (
				<p className="mt-5 text-sm text-gray-400 sm:pl-[232px]">
					Nobody you follow has rated it yet.{" "}
					<Link to="?v=page" className="font-semibold text-amber-300 hover:text-amber-200">
						Find people with your taste
					</Link>
				</p>
			)}
			<div
				className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${open && opinions.length ? "mt-6 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
			>
				<div className="overflow-hidden">
					<Panel className="sm:ml-[232px]">
						<ul className="divide-y divide-white/[0.06]">
							{[...opinions]
								.sort((a, b) => Number(!!b.review) - Number(!!a.review))
								.map((o) => (
									<li key={o.who} className="flex gap-3 py-3">
										<Avatar member={memberByHandle(o.who)} size="xs" />
										<div className="min-w-0 flex-1">
											<p className="text-[15px] text-gray-300">
												<Handle handle={o.who} /> <InlineScore score={o.score} by={o.who} />
												<span className="ml-2 text-sm text-gray-500">{whenOf(o.ago)}</span>
											</p>
											{o.review && <Review text={o.review} className="mt-1.5" />}
										</div>
									</li>
								))}
						</ul>
					</Panel>
				</div>
			</div>
			{neighbors > 0 && neighbors < K_TITLE && (
				<p className="mt-4 text-sm text-gray-500 sm:pl-[232px]">
					(Prototype note: {neighbors} taste neighbors rated it; the chart waits for 10.)
				</p>
			)}
		</div>
	)
}

export function TitleSection({ people }: VariantProps) {
	const opinions = [...followOpinions(people)].sort(
		(a, b) => Number(!!b.review) - Number(!!a.review),
	)
	const withText = opinions.filter((o) => o.review)
	const scoresOnly = opinions.filter((o) => !o.review)
	const neighbors = neighborsFor(people)
	const counts = neighborHistogram(neighbors)
	const rated = membersRated(people)
	const lovers = MEMBERS.filter((x) => ["yara", "wren", "ida"].includes(x.handle))
	return (
		<div>
			<Placement>Title page, its own section below Where to watch</Placement>
			<div className="mb-8 flex items-center gap-4 border-b border-white/10 pb-5">
				<Poster title={TITLE_PAGE} width={64} />
				<div>
					<p className="text-lg font-semibold text-white">{TITLE_PAGE.title}</p>
					<p className="text-sm text-gray-400">2026 · Movie · the title page above this section</p>
				</div>
			</div>
			<SectionHeading>What members think</SectionHeading>
			<div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
				<div className="min-w-0">
					<SectionHeading as="h3" size="group">
						People you follow
					</SectionHeading>
					{opinions.length === 0 ? (
						<div className="mt-3">
							<p className="text-[15px] text-gray-300">Nobody you follow has rated it yet.</p>
							<p className="mt-4 text-sm font-semibold text-gray-200">Members who loved it</p>
							<ul className="mt-1 max-w-md divide-y divide-white/[0.06]">
								{lovers.map((member) => (
									<MemberSuggestion key={member.handle} member={member} reason="scored it 10" />
								))}
							</ul>
						</div>
					) : (
						<>
							<ul className="mt-2 divide-y divide-white/[0.06]">
								{withText.slice(0, 4).map((o) => (
									<li key={o.who} className="flex gap-3 py-4">
										<Avatar member={memberByHandle(o.who)} />
										<div className="min-w-0 flex-1">
											<p className="text-[15px] text-gray-300">
												<Handle handle={o.who} /> <InlineScore score={o.score} by={o.who} />
												<span className="ml-2 text-sm text-gray-500">{whenOf(o.ago)}</span>
											</p>
											<Review text={o.review as string} className="mt-2" />
										</div>
									</li>
								))}
							</ul>
							{scoresOnly.length > 0 && (
								<div className="mt-3">
									<p className="text-sm text-gray-400">
										{withText.length ? "Scores without a review" : "Their scores"}
									</p>
									<ul className="mt-2 flex flex-wrap gap-x-5 gap-y-3">
										{scoresOnly.map((o) => (
											<li key={o.who} className="flex items-center gap-2">
												<Avatar member={memberByHandle(o.who)} size="xs" />
												<Handle handle={o.who} className="text-sm" />
												<InlineScore score={o.score} by={o.who} />
											</li>
										))}
									</ul>
								</div>
							)}
						</>
					)}
				</div>
				<div className="flex flex-col gap-5">
					<Panel>
						<SectionHeading as="h3" size="group">
							Your taste neighbors
						</SectionHeading>
						{neighbors >= K_TITLE ? (
							<>
								<p className="mt-1 text-[15px] text-gray-200">{histogramWords(counts)}</p>
								<p className="text-sm text-gray-400">
									{neighbors} members whose scores run close to yours rated it.
								</p>
								<div className="mt-6">
									<Histogram counts={counts} />
								</div>
							</>
						) : (
							<p className="mt-1 text-sm text-gray-400">
								Not enough of your taste neighbors have rated it yet. The chart shows once 10 have.
							</p>
						)}
					</Panel>
					{rated >= K_TITLE && (
						<p className="px-1 text-sm text-gray-400">
							<span className="font-semibold text-gray-200">{rated} members</span> rated it on
							GoodWatch
							{rated >= K_AVERAGE ? ", 8.4 on average" : ""}.
						</p>
					)}
				</div>
			</div>
		</div>
	)
}

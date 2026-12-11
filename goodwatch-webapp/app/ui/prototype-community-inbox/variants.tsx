// PROTOTYPE - throwaway. Three ways to arrange the same inbox:
//   bell  - a bell left of Menu opens a short list by day, on any page
//   page  - the number rides on the Profile key; the inbox is a Profile tab, grouped by kind, settings beside it
//   week  - a dot on Menu; the inbox is a page told a week at a time, like the weekly email
import { ChevronDownIcon, Cog6ToothIcon } from "@heroicons/react/24/outline"
import { useSearchParams } from "@remix-run/react"
import { type ReactNode, useState } from "react"
import { SectionHeading, PageTitle } from "~/ui/heading"
import { Poster } from "~/ui/prototype-community-activity/parts"
import { Segmented } from "~/ui/selection/Segmented"
import { Switch } from "~/ui/toggle/Switch"
import { TAB_ROW } from "~/ui/navigation/bar-layers"
import { scoreLabels } from "~/utils/ratings"
import {
	type Entry,
	KINDS,
	type Kind,
	THIS_WEEK,
	type Title,
	counts,
	dayOf,
	reactionTotal,
	tierOf,
	agoWords,
	wishlistByTitle,
} from "./data"
import {
	Avatar,
	EntryLead,
	EntryWords,
	FollowBack,
	Handle,
	Names,
	NavStandIn,
	Notes,
	Placement,
	Quote,
	ReactionCounts,
	Thumb,
	TitleName,
	TrophyMark,
	UnreadDot,
	When,
	mostly,
} from "./parts"
import { useInbox } from "./store"

export function useGoPage() {
	const [params, setParams] = useSearchParams()
	return (page: "inbox" | "settings" | "email") => {
		const p = new URLSearchParams(params)
		p.set("page", page)
		setParams(p, { replace: true, preventScrollReset: true })
		window.scrollTo({ top: 0 })
	}
}

const textButton =
	"cursor-pointer rounded-full px-2.5 py-1 text-sm font-semibold text-gray-300 hover:bg-white/[0.07] hover:text-white"

/** The extra line an entry carries in a list: the reply, the reactions, a Follow back. */
function Extra({ e }: { e: Entry }) {
	if (e.kind === "reply" && e.text)
		return (
			<div className="mt-1.5">
				<Quote>{e.text}</Quote>
			</div>
		)
	if (e.kind === "reaction")
		return (
			<div className="mt-1.5">
				<ReactionCounts e={e} />
			</div>
		)
	return null
}

/** What to do when nobody did anything yet: honest, short, one or two ways for people to find you. */
function NobodyYet({ compact = false }: { compact?: boolean }) {
	return (
		<div className={compact ? "px-3 py-4" : "rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10"}>
			<p className="font-semibold text-gray-100">Nothing from other members yet</p>
			<p className="mt-1 text-sm text-gray-400">
				When someone follows you, replies to you or reacts to something you wrote, it shows here.
				Members find you through your reviews and share lists.
			</p>
			<div className="mt-3 flex flex-wrap gap-2">
				<span className="inline-flex h-8 items-center rounded-full px-3 text-sm font-bold text-amber-300 ring-1 ring-amber-400/55 ring-inset">
					Make a share list
				</span>
				<span className="inline-flex h-8 items-center rounded-full px-3 text-sm font-bold text-gray-200 ring-1 ring-white/15 ring-inset">
					See your taste neighbors
				</span>
			</div>
		</div>
	)
}

// ===================================================================================================================
// bell: a bell left of Menu, a short list by day

function BellRow({ e }: { e: Entry }) {
	const inbox = useInbox()
	const isNew = inbox.isNew(e)
	return (
		<li
			className={`ib-in flex gap-3 rounded-xl px-3 py-2.5 transition-colors ${isNew ? "bg-sky-400/[0.06]" : ""}`}
		>
			<EntryLead e={e} />
			<div className="min-w-0 flex-1">
				<button
					type="button"
					onClick={() => inbox.open(e.id)}
					className="block w-full cursor-pointer text-left text-[14.5px] leading-snug text-gray-300"
				>
					<EntryWords e={e} /> <When e={e} />
				</button>
				<Extra e={e} />
				{e.kind === "follow" && e.who.length === 1 && (
					<div className="mt-2">
						<FollowBack member={e.who[0]} />
					</div>
				)}
			</div>
			{e.title && e.kind !== "available" && <Thumb title={e.title} w={36} />}
			<UnreadDot on={isNew} />
		</li>
	)
}

function BellPanel() {
	const inbox = useInbox()
	const go = useGoPage()
	const community = inbox.entries.filter(counts)
	const days = ["Today", "Yesterday", "Earlier this week", "Last week"]
	return (
		<div className="flex flex-col overflow-hidden lg:max-h-[min(44rem,calc(100vh-10rem))] rounded-2xl bg-gray-950 shadow-2xl ring-1 ring-white/15">
			<div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
				<SectionHeading as="h2" size="group" className="flex-1">
					Inbox
				</SectionHeading>
				{inbox.unread > 0 && (
					<button type="button" onClick={inbox.readAll} className={textButton}>
						Mark all read
					</button>
				)}
				<button
					type="button"
					onClick={() => go("settings")}
					aria-label="Inbox settings"
					className="flex size-9 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-white/[0.07] hover:text-white"
				>
					<Cog6ToothIcon className="size-5" />
				</button>
			</div>
			<div className="overflow-y-auto px-1 pb-2">
				{community.length === 0 && <NobodyYet compact />}
				{days.map((day) => {
					const list = inbox.entries.filter((e) => dayOf(e.ago) === day)
					if (!list.length) return null
					return (
						<section key={day} className="pt-2">
							<h3 className="px-3 pb-1 text-xs font-semibold text-gray-500">{day}</h3>
							<ul>
								{list.map((e) => (
									<BellRow key={e.id} e={e} />
								))}
							</ul>
						</section>
					)
				})}
			</div>
			<EmailLine />
		</div>
	)
}

/** The panel's last line: offer the weekly email, or say it's on. */
function EmailLine() {
	const inbox = useInbox()
	const go = useGoPage()
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.07] px-4 py-3 text-sm text-gray-400">
			{inbox.email === "off" ? (
				<>
					<span className="flex-1">Want this as an email on Mondays?</span>
					<button
						type="button"
						onClick={() => inbox.setEmail("weekly")}
						className="h-8 cursor-pointer rounded-full bg-white px-3 font-semibold text-black hover:bg-gray-200"
					>
						Send me a weekly email
					</button>
				</>
			) : (
				<>
					<span className="flex-1">Weekly email on, Mondays.</span>
					<button type="button" onClick={() => go("email")} className={textButton}>
						See this week's
					</button>
				</>
			)}
		</div>
	)
}

export function Bell() {
	const [open, setOpen] = useState(true)
	return (
		<div>
			<Placement>
				A bell left of Menu, on every page. It opens a short list over the page.
			</Placement>
			<NavStandIn entrance="bell" lit="watch" pressed={open} onPress={() => setOpen((o) => !o)} />
			<div className="mt-2 flex flex-col-reverse gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_27rem] lg:items-start lg:gap-10">
				<Notes
					items={[
						"The number counts unread things from members and your achievements. Newly available titles show in the list but don't add to the number: the Watch key already announces them.",
						"Gathered per day: six follows in an afternoon are one line. Tap a line to mark it read; the blue dot fades.",
						"Phones: the bell sits in the top bar next to search and opens the same list as a sheet.",
						"Press the bell to close and open it.",
					]}
				/>
				<div
					className={`origin-top transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none lg:origin-top-right ${open ? "opacity-100" : "pointer-events-none -translate-y-1 scale-[.98] opacity-0"}`}
				>
					<BellPanel />
				</div>
			</div>
		</div>
	)
}

// ===================================================================================================================
// page: the number on the Profile key, a Profile tab grouped by kind, settings beside it

const PROFILE_TABS = ["Taste", "Tropes", "Scores", "Rate more", "Lists", "Stats"]

function ProfileTabs() {
	const { unread } = useInbox()
	return (
		<div className={`mt-3 overflow-x-auto rounded-2xl [scrollbar-width:none] ${TAB_ROW}`}>
			<div className="flex h-12 items-stretch gap-1 px-3">
				{PROFILE_TABS.map((t) => (
					<span
						key={t}
						className="flex shrink-0 items-center border-b-2 border-transparent px-3 text-[15px] font-semibold text-gray-400"
					>
						{t}
					</span>
				))}
				<span className="flex shrink-0 items-center gap-2 border-b-2 border-amber-400 px-3 text-[15px] font-semibold text-white">
					Inbox
					{unread > 0 && (
						<span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sky-400 px-1.5 text-[11px] font-black tabular-nums leading-none text-black">
							{unread}
						</span>
					)}
				</span>
			</div>
		</div>
	)
}

function NewTag({ on }: { on: boolean }) {
	if (!on) return null
	return (
		<span className="ib-pop ml-2 rounded-full bg-sky-400/15 px-2 py-0.5 text-[11px] font-bold text-sky-300">
			New
		</span>
	)
}

/** A card in the grouped layout. Clicking anywhere in its words marks it read. */
function Card({ e, children }: { e: Entry; children: ReactNode }) {
	const inbox = useInbox()
	const isNew = inbox.isNew(e)
	return (
		<li
			className={`ib-in rounded-2xl p-4 ring-1 transition-colors duration-200 ${isNew ? "bg-sky-400/[0.05] ring-sky-400/25" : "bg-white/[0.03] ring-white/10"}`}
		>
			<button
				type="button"
				onClick={() => inbox.open(e.id)}
				className="block w-full cursor-pointer text-left"
			>
				{children}
			</button>
		</li>
	)
}

function PeopleGroup({ list }: { list: Entry[] }) {
	const inbox = useInbox()
	const rows = list.flatMap((e) => e.who.map((m) => ({ m, e })))
	const [all, setAll] = useState(false)
	const shown = all ? rows : rows.slice(0, 5)
	return (
		<ul className="divide-y divide-white/[0.06] rounded-2xl bg-white/[0.03] px-4 ring-1 ring-white/10">
			{shown.map(({ m, e }) => (
				<li key={m.handle} className="ib-in flex items-center gap-3 py-3">
					<Avatar member={m} />
					<div className="min-w-0 flex-1">
						<p className="truncate text-[15px]">
							<Handle handle={m.handle} />
							<NewTag on={inbox.isNew(e)} />
						</p>
						<p className="truncate text-sm text-gray-400">
							{tierOf(m)} · followed you {agoWords(e.ago)}
						</p>
					</div>
					<FollowBack member={m} />
				</li>
			))}
			{rows.length > 5 && (
				<li className="py-2">
					<button type="button" onClick={() => setAll(!all)} className={textButton}>
						{all ? "Show fewer" : `Show all ${rows.length}`}
					</button>
				</li>
			)}
		</ul>
	)
}

function TalkGroup({ list }: { list: Entry[] }) {
	const inbox = useInbox()
	return (
		<ul className="flex flex-col gap-3">
			{list.map((e) => (
				<Card key={e.id} e={e}>
					<div className="flex gap-3">
						{e.kind === "reply" ? <Avatar member={e.who[0]} /> : <EntryLead e={e} />}
						<div className="min-w-0 flex-1 space-y-2">
							<p className="text-[15px] leading-snug text-gray-300">
								<EntryWords e={e} /> <When e={e} />
								<NewTag on={inbox.isNew(e)} />
							</p>
							{e.yours && <Quote mine>{e.yours}</Quote>}
							{e.text && <Quote>{e.text}</Quote>}
							{e.kind === "reaction" && <ReactionCounts e={e} />}
							{e.kind === "reply" && (
								<span className="inline-flex h-8 items-center rounded-full px-3 text-sm font-bold text-gray-200 ring-1 ring-white/15 ring-inset">
									Answer on the title page
								</span>
							)}
						</div>
						{e.title && <Thumb title={e.title} w={44} />}
					</div>
				</Card>
			))}
		</ul>
	)
}

function WishlistGroup({ list }: { list: Entry[] }) {
	const inbox = useInbox()
	return (
		<ul className="grid gap-3 sm:grid-cols-2">
			{list.map((e) => (
				<Card key={e.id} e={e}>
					<div className="flex gap-4">
						<Poster title={e.title as Title} width={92} />
						<div className="min-w-0 flex-1 text-[15px] leading-snug text-gray-300">
							<p>
								<EntryWords e={e} />
								<NewTag on={inbox.isNew(e)} />
							</p>
							{e.kind === "neighbor" && e.who.length > 1 && (
								<div className="mt-2 flex items-center gap-2">
									<span className="flex -space-x-3">
										{e.who.slice(0, 4).map((m) => (
											<Avatar key={m.handle} member={m} size="xs" />
										))}
									</span>
									<span className="text-xs text-gray-400">
										<Names members={e.who} max={1} />
									</span>
								</div>
							)}
							<p className="mt-1.5">
								<When e={e} />
							</p>
						</div>
					</div>
				</Card>
			))}
		</ul>
	)
}

function AchievementGroup({ list }: { list: Entry[] }) {
	const inbox = useInbox()
	return (
		<ul className="flex flex-col gap-3">
			{list.map((e) => (
				<Card key={e.id} e={e}>
					<div className="flex items-center gap-3">
						<TrophyMark />
						<div className="min-w-0 flex-1">
							<p className="font-semibold text-white">
								{e.achievement?.name}
								<NewTag on={inbox.isNew(e)} />
							</p>
							<p className="text-sm text-gray-400">
								{e.achievement?.line} {e.achievement?.next}
							</p>
						</div>
						<When e={e} />
					</div>
				</Card>
			))}
		</ul>
	)
}

/** Settings beside the inbox: which kinds show, and the weekly email. */
function ReachesYou() {
	const inbox = useInbox()
	const go = useGoPage()
	return (
		<div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
			<SectionHeading as="h2" size="group">
				What shows here
			</SectionHeading>
			<ul className="mt-2 divide-y divide-white/[0.06]">
				{KINDS.map((k) => (
					<li key={k.kind} className="flex items-center gap-3 py-1.5">
						<span id={`rk-${k.kind}`} className="min-w-0 flex-1 text-sm text-gray-200">
							{k.label}
						</span>
						<Switch
							checked={inbox.on[k.kind]}
							onChange={(v) => inbox.setOn(k.kind, v)}
							labelledBy={`rk-${k.kind}`}
						/>
					</li>
				))}
			</ul>
			<p className="mt-4 mb-2 text-sm font-semibold text-gray-100">Weekly email</p>
			<Segmented
				label="Weekly email"
				size="sm"
				value={inbox.email}
				onChange={inbox.setEmail}
				options={[
					{ key: "off", label: "Off" },
					{ key: "weekly", label: "Weekly" },
				]}
			/>
			<p className="mt-2 text-xs text-gray-400">Mondays, only when something happened.</p>
			<div className="mt-3 flex flex-wrap gap-1">
				<button type="button" onClick={() => go("email")} className={textButton}>
					Preview the email
				</button>
				<button type="button" onClick={() => go("settings")} className={textButton}>
					All settings
				</button>
			</div>
		</div>
	)
}

const GROUPS: { title: string; kinds: Kind[]; Body: (p: { list: Entry[] }) => ReactNode }[] = [
	{ title: "New followers", kinds: ["follow"], Body: PeopleGroup },
	{ title: "Replies and reactions", kinds: ["reply", "reaction"], Body: TalkGroup },
	{ title: "Your Wishlist", kinds: ["neighbor", "available"], Body: WishlistGroup },
	{ title: "Achievements", kinds: ["achievement"], Body: AchievementGroup },
]

export function ProfileInbox() {
	const inbox = useInbox()
	const community = inbox.entries.filter(counts)
	return (
		<div>
			<Placement>
				The number rides on the Profile key. The inbox is a Profile tab, grouped by kind.
			</Placement>
			<NavStandIn entrance="profile" lit="taste" />
			<ProfileTabs />
			<div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
				<div className="flex min-w-0 flex-col gap-8">
					<div className="flex items-center gap-3">
						<p className="flex-1 text-[15px] text-gray-400">
							{inbox.unread > 0
								? `${inbox.unread} new since your last visit.`
								: "You're all caught up."}
						</p>
						{inbox.unread > 0 && (
							<button type="button" onClick={inbox.readAll} className={textButton}>
								Mark all read
							</button>
						)}
					</div>
					{community.length === 0 && <NobodyYet />}
					{GROUPS.map((g) => {
						const list = inbox.entries.filter((e) => g.kinds.includes(e.kind))
						if (!list.length) return null
						return (
							<section key={g.title}>
								<SectionHeading as="h2" size="group" className="mb-3">
									{g.title}
								</SectionHeading>
								<g.Body list={list} />
							</section>
						)
					})}
				</div>
				<div className="lg:sticky lg:top-24 lg:self-start">
					<ReachesYou />
				</div>
			</div>
			<Notes
				items={[
					"Grouped by kind instead of by time: followers together with Follow back, then what people said, then your Wishlist.",
					"Lives on your own profile, so it needs no new header key. Visitors never see this tab.",
					"Switch a kind off on the right and it leaves the inbox at once.",
				]}
			/>
		</div>
	)
}

// ===================================================================================================================
// week: a dot on Menu; a page told a week at a time

function MenuStandIn({ onInbox }: { onInbox: () => void }) {
	const { unread } = useInbox()
	const row = "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-gray-200"
	return (
		<div className="ib-in w-full rounded-2xl bg-gray-950 p-2 shadow-2xl ring-1 ring-white/15 lg:w-72">
			<span className={row}>Your profile</span>
			<button
				type="button"
				onClick={onInbox}
				className={`${row} w-full cursor-pointer bg-white/[0.07] text-white`}
			>
				<span className="flex-1 text-left">Inbox</span>
				{unread > 0 && <span className="text-sm font-bold text-sky-300">{unread} new</span>}
			</button>
			<span className={row}>Settings</span>
			<span className={row}>Help and feedback</span>
			<span className={`${row} text-gray-400`}>Sign out</span>
		</div>
	)
}

/** One sentence for a week: "6 people followed you, 2 people replied and 23 reactions came in." */
function weekSentence(list: Entry[]) {
	const follows = list.filter((e) => e.kind === "follow").reduce((n, e) => n + e.who.length, 0)
	const replies = list.filter((e) => e.kind === "reply").length
	const reactions = list
		.filter((e) => e.kind === "reaction")
		.reduce((n, e) => n + reactionTotal(e), 0)
	const parts = [
		follows && `${follows === 1 ? "one person" : `${follows} people`} followed you`,
		replies && `${replies === 1 ? "one person" : `${replies} people`} replied`,
		reactions && `${reactions === 1 ? "one reaction" : `${reactions} reactions`} came in`,
	].filter(Boolean) as string[]
	if (!parts.length) return null
	const text =
		parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
	return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

function Block({ title, isNew, children }: { title: string; isNew: boolean; children: ReactNode }) {
	return (
		<section className="ib-in border-t border-white/[0.07] pt-5">
			<h3 className="mb-3 flex items-center text-[15px] font-semibold text-gray-100">
				{title}
				<NewTag on={isNew} />
			</h3>
			{children}
		</section>
	)
}

function Week({ list }: { list: Entry[] }) {
	const inbox = useInbox()
	const anyNew = (l: Entry[]) => l.some((e) => inbox.isNew(e))
	const follows = list.filter((e) => e.kind === "follow")
	const followers = follows.flatMap((e) => e.who)
	const replies = list.filter((e) => e.kind === "reply")
	const reactions = list.filter((e) => e.kind === "reaction")
	const wishlist = list.filter((e) => e.kind === "neighbor" || e.kind === "available")
	const achievements = list.filter((e) => e.kind === "achievement")
	return (
		<div className="flex flex-col gap-5">
			{followers.length > 0 && (
				<Block title="New followers" isNew={anyNew(follows)}>
					<div className="flex flex-wrap items-center gap-3">
						<span className="flex -space-x-3">
							{followers.slice(0, 6).map((m) => (
								<Avatar key={m.handle} member={m} />
							))}
						</span>
						<p className="min-w-0 flex-1 text-[15px] text-gray-300">
							<Names members={followers} max={3} /> followed you.
						</p>
						{followers.length === 1 && <FollowBack member={followers[0]} />}
					</div>
				</Block>
			)}
			{replies.length > 0 && (
				<Block title={replies.length === 1 ? "A reply" : "Replies"} isNew={anyNew(replies)}>
					<ul className="flex flex-col gap-4">
						{replies.map((e) => (
							<li key={e.id} className="flex gap-3">
								<Avatar member={e.who[0]} />
								<div className="min-w-0 flex-1 space-y-1.5 text-[15px] text-gray-300">
									<p>
										<EntryWords e={e} />
									</p>
									{e.text && <Quote>{e.text}</Quote>}
								</div>
							</li>
						))}
					</ul>
				</Block>
			)}
			{reactions.length > 0 && (
				<Block title="Reactions" isNew={anyNew(reactions)}>
					<ul className="flex flex-col gap-2.5">
						{reactions.map((e) => (
							<li
								key={e.id}
								className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-gray-300"
							>
								<span className="min-w-0">
									{e.about?.replace(/^your/, "Your")} {e.title && <TitleName title={e.title} />}
									{e.aboutDetail && (
										<span className="font-semibold text-white">
											{e.title ? ` · ${e.aboutDetail}` : e.aboutDetail}
										</span>
									)}
								</span>
								<ReactionCounts e={e} />
								<span className="text-xs text-gray-500">
									from <Names members={e.who} />
								</span>
							</li>
						))}
					</ul>
				</Block>
			)}
			{wishlist.length > 0 && (
				<Block title="Your Wishlist" isNew={anyNew(wishlist)}>
					<ul className="flex flex-wrap gap-x-4 gap-y-5">
						{wishlistByTitle(wishlist).map(({ title, available, neighbor }) => {
							const one = neighbor && neighbor.who.length === 1 ? neighbor : undefined
							return (
								<li key={title.key} className="w-[148px] max-sm:w-[calc(50%-0.5rem)]">
									<Poster
										title={title}
										width={148}
										className="max-sm:!w-full"
										by={one?.who[0].handle}
										score={one?.scores?.[0]}
									/>
									<p className="mt-2 text-sm leading-snug text-gray-300">
										{available && <span className="block">On {available.service} now</span>}
										{one ? (
											<span className="block">
												<Handle handle={one.who[0].handle} /> gave it{" "}
												{scoreLabels[one.scores?.[0] ?? 0]}
											</span>
										) : (
											neighbor && (
												<span className="block">
													{neighbor.who.length} taste neighbors: mostly{" "}
													{mostly(neighbor.scores ?? [])}
												</span>
											)
										)}
									</p>
								</li>
							)
						})}
					</ul>
				</Block>
			)}
			{achievements.length > 0 && (
				<Block title="Achievements" isNew={anyNew(achievements)}>
					<ul className="flex flex-col gap-3">
						{achievements.map((e) => (
							<li key={e.id} className="flex items-center gap-3">
								<TrophyMark size={40} />
								<p className="text-[15px] text-gray-300">
									<span className="font-semibold text-white">{e.achievement?.name}</span>.{" "}
									{e.achievement?.line}
								</p>
							</li>
						))}
					</ul>
				</Block>
			)}
		</div>
	)
}

export function WeeklyInbox() {
	const inbox = useInbox()
	const [menu, setMenu] = useState(true)
	const [older, setOlder] = useState(false)
	const thisWeek = inbox.entries.filter((e) => e.ago < THIS_WEEK)
	const lastWeek = inbox.entries.filter((e) => e.ago >= THIS_WEEK)
	const sentence = weekSentence(thisWeek)
	const lastSentence = weekSentence(lastWeek)
	return (
		<div className="relative">
			<Placement>
				A dot on Menu, no number. Inbox is a row in the menu and opens a page told a week at a time.
			</Placement>
			<NavStandIn entrance="menu" pressed={menu} onPress={() => setMenu((m) => !m)} />
			{menu && (
				<div className="relative z-10 mt-2 lg:absolute lg:right-0 lg:mt-2">
					<MenuStandIn onInbox={() => setMenu(false)} />
				</div>
			)}
			<div className="mt-8 max-w-3xl">
				<PageTitle className="text-4xl text-white md:text-5xl">Inbox</PageTitle>
				<p className="mt-2 text-base text-gray-400">What happened around you, a week at a time.</p>

				<div className="mt-8 flex items-baseline gap-3">
					<SectionHeading className="flex-1">This week</SectionHeading>
					{inbox.unread > 0 && (
						<button type="button" onClick={inbox.readAll} className={textButton}>
							Mark all read
						</button>
					)}
				</div>
				<p className="mt-1 mb-5 text-[17px] text-gray-200">
					{sentence ?? "A quiet week: nobody followed, replied or reacted yet."}
				</p>
				{!thisWeek.some(counts) && (
					<div className="mb-5">
						<NobodyYet />
					</div>
				)}
				<Week list={thisWeek} />

				{lastWeek.length > 0 && (
					<div className="mt-10">
						<button
							type="button"
							onClick={() => setOlder(!older)}
							aria-expanded={older}
							className="flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 text-left ring-1 ring-white/10 hover:bg-white/[0.06]"
						>
							<span className="min-w-0 flex-1">
								<span className="block font-semibold text-gray-100">Last week</span>
								<span className="block text-sm text-gray-400">{lastSentence}</span>
							</span>
							<ChevronDownIcon
								className={`size-5 text-gray-400 transition-transform duration-200 ${older ? "rotate-180" : ""}`}
							/>
						</button>
						{older && (
							<div className="mt-5">
								<Week list={lastWeek} />
							</div>
						)}
					</div>
				)}
			</div>
			<Notes
				items={[
					"No running count: a dot says something is new, the page says what in one sentence. Fits a community where a week brings 0 to 3 things.",
					"Reads like the weekly email, so the email can be this page sent out.",
					"Older weeks fold into one line each.",
				]}
			/>
		</div>
	)
}

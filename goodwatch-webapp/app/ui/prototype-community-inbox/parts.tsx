// PROTOTYPE - throwaway. Pieces every inbox layout shares: an entry in words, its picture on the left, reaction
// counts, quotes, the unread dot, and a stand-in for the site header and phone dock showing where the inbox opens.
// Looks come from the site: ProfileAvatar, OwnerScore, the header's area keys and Menu key, the new-episodes mark.
import {
	Bars3Icon,
	BellIcon,
	GlobeAltIcon,
	HomeIcon,
	MagnifyingGlassIcon,
	PlayIcon,
	TrophyIcon,
	UserCircleIcon,
} from "@heroicons/react/24/outline"
import { BellIcon as BellSolid } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import { Fragment, type ReactNode } from "react"
import { ProfileKeyIcon } from "~/ui/account/AccountKey"
import { SiteEmblem, SiteWordmark } from "~/ui/brand/SiteArtwork"
import { HEADER_BAR, PHONE_BAR } from "~/ui/navigation/bar-layers"
import { tmdbImage } from "~/ui/navigation/bits"
import {
	Avatar,
	AvatarStack,
	FollowButton,
	Handle,
	InlineScore,
	hrefOf,
} from "~/ui/prototype-community-activity/parts"
import { NAV_PILL } from "~/ui/selection/selected"
import { scoreLabels } from "~/utils/ratings"
import {
	type Entry,
	type Member,
	REACTION_EMOJI,
	type ReactionKey,
	type Title,
	reactionTotal,
	tierOf,
	whenOf,
} from "./data"
import { useInbox } from "./store"

export { Avatar, AvatarStack, FollowButton, Handle }

// ---------- Words ----------

/** "@ana", "@ana and @lou", "@ana, @lou and 4 others". */
export function Names({ members, max = 2 }: { members: Member[]; max?: number }) {
	if (members.length > max + 1) {
		const shown = members.slice(0, max)
		return (
			<>
				{shown.map((m, i) => (
					<Fragment key={m.handle}>
						{i > 0 && ", "}
						<Handle handle={m.handle} />
					</Fragment>
				))}{" "}
				and {members.length - max} others
			</>
		)
	}
	return (
		<>
			{members.map((m, i) => (
				<Fragment key={m.handle}>
					{i > 0 && (i === members.length - 1 ? " and " : ", ")}
					<Handle handle={m.handle} />
				</Fragment>
			))}
		</>
	)
}

export function TitleName({ title }: { title: Title }) {
	return (
		<Link
			to={hrefOf(title)}
			className="font-semibold text-white decoration-white/40 underline-offset-2 hover:underline"
		>
			{title.title}
		</Link>
	)
}

/** What of yours an entry is about: "your review of Slow Horses", "your share list Best of 2026 so far". */
function About({ e }: { e: Entry }) {
	return (
		<>
			{e.about} {e.title && <TitleName title={e.title} />}
			{e.aboutDetail && (
				<span className="font-semibold text-white">
					{e.title ? ` · ${e.aboutDetail}` : e.aboutDetail}
				</span>
			)}
		</>
	)
}

/** The middle score of several, as its word: "mostly Excellent". */
export const mostly = (scores: number[]) =>
	scoreLabels[[...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)]]

/** One entry as a sentence. */
export function EntryWords({ e }: { e: Entry }) {
	switch (e.kind) {
		case "follow":
			return (
				<>
					<Names members={e.who} /> followed you
					{e.who.length === 1 && (
						<span className="text-gray-400"> · {tierOf(e.who[0])} with you</span>
					)}
				</>
			)
		case "reaction":
			return (
				<>
					<Names members={e.who} /> reacted to <About e={e} />
				</>
			)
		case "reply":
			return (
				<>
					<Names members={e.who} /> replied to <About e={e} />
				</>
			)
		case "neighbor": {
			const title = e.title as Title
			const scores = e.scores ?? []
			if (e.who.length === 1)
				return (
					<>
						<Handle handle={e.who[0].handle} />, {tierOf(e.who[0]).toLowerCase()} with you, gave{" "}
						<TitleName title={title} /> <InlineScore score={scores[0]} by={e.who[0].handle} />{" "}
						{scoreLabels[scores[0]]}. It's on your Wishlist.
					</>
				)
			return (
				<>
					{e.who.length} of your taste neighbors rated <TitleName title={title} />, mostly{" "}
					{mostly(scores)}. It's on your Wishlist.
				</>
			)
		}
		case "achievement":
			return (
				<>
					You earned <span className="font-semibold text-white">{e.achievement?.name}</span>.{" "}
					<span className="text-gray-400">{e.achievement?.line}</span>
				</>
			)
		case "available":
			return (
				<>
					<TitleName title={e.title as Title} /> is on {e.service} now. It's on your Wishlist.
				</>
			)
	}
}

// ---------- Pictures and extras ----------

/** A poster at thumbnail size, never tinted. */
export function Thumb({ title, w = 40 }: { title: Title; w?: number }) {
	return (
		<img
			src={tmdbImage(title.poster, "w92")}
			alt=""
			width={w}
			height={Math.round(w * 1.5)}
			loading="lazy"
			className="shrink-0 rounded-md bg-gray-800 object-cover ring-1 ring-white/10"
			style={{ width: w, height: Math.round(w * 1.5) }}
		/>
	)
}

export function TrophyMark({ size = 44 }: { size?: number }) {
	return (
		<span
			aria-hidden
			className="flex shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/40"
			style={{ width: size, height: size }}
		>
			<TrophyIcon style={{ width: size * 0.5, height: size * 0.5 }} />
		</span>
	)
}

/** The picture left of an entry: who did it, a trophy, or the title for Newly available. */
export function EntryLead({ e }: { e: Entry }) {
	if (e.kind === "achievement") return <TrophyMark />
	if (e.kind === "available" && e.title) return <Thumb title={e.title} w={44} />
	if (e.who.length === 1) return <Avatar member={e.who[0]} />
	return (
		<span className="flex w-11 shrink-0 justify-center pt-1.5">
			<span className="flex -space-x-4">
				{e.who.slice(0, 2).map((m) => (
					<Avatar key={m.handle} member={m} size="xs" />
				))}
			</span>
		</span>
	)
}

export function ReactionCounts({ e }: { e: Entry }) {
	const list = (Object.entries(e.reactions ?? {}) as [ReactionKey, number][]).filter(
		([, n]) => n > 0,
	)
	if (!list.length) return null
	return (
		<span className="inline-flex flex-wrap items-center gap-1.5">
			{list.map(([key, n]) => (
				<span
					key={key}
					title={REACTION_EMOJI[key].label}
					className="inline-flex h-6 items-center gap-1 rounded-full bg-white/[0.05] px-2 text-xs font-bold tabular-nums text-gray-300 ring-1 ring-white/10"
				>
					<span aria-hidden>{REACTION_EMOJI[key].emoji}</span>
					{n}
					<span className="sr-only">{REACTION_EMOJI[key].label}</span>
				</span>
			))}
			{reactionTotal(e) > 1 && list.length > 1 && (
				<span className="text-xs text-gray-500">{reactionTotal(e)} in all</span>
			)}
		</span>
	)
}

/** Words someone wrote, as a quote. `mine` is quieter: what you wrote that they answered. */
export function Quote({ children, mine = false }: { children: ReactNode; mine?: boolean }) {
	return (
		<p
			className={`border-l-2 pl-3 ${mine ? "border-white/10 text-[13px] text-gray-500" : "border-amber-400/50 text-[15px] text-gray-100"}`}
		>
			{mine ? <>You: “{children}”</> : <>“{children}”</>}
		</p>
	)
}

export function UnreadDot({ on }: { on: boolean }) {
	return (
		<span
			aria-label={on ? "New" : undefined}
			className={`mt-2 size-2.5 shrink-0 rounded-full bg-sky-400 transition-[opacity,transform] duration-200 ${on ? "opacity-100" : "scale-50 opacity-0"}`}
		/>
	)
}

/** Follow back for a single new follower; Following once you do. */
export function FollowBack({ member }: { member: Member }) {
	const inbox = useInbox()
	const on = !!inbox.followsBack[member.handle]
	// FollowButton's look, with "Follow back" for someone who already follows you.
	return (
		<button
			type="button"
			aria-pressed={on}
			onClick={() => inbox.setFollowBack(member.handle, !on)}
			className={`h-8 shrink-0 cursor-pointer rounded-full px-3 text-sm font-bold transition-[background-color,color,transform] duration-150 active:scale-95 ${
				on
					? "bg-white/[0.12] text-white ring-1 ring-white/15 hover:bg-white/20"
					: "bg-transparent text-amber-300 ring-1 ring-amber-400/55 ring-inset hover:bg-amber-400/12"
			}`}
		>
			{on ? "Following" : "Follow back"}
		</button>
	)
}

/** The quiet line under an entry: the time, and "New" while unread. */
export function When({ e }: { e: Entry }) {
	return <span className="text-xs text-gray-500 tabular-nums">{whenOf(e.ago)}</span>
}

// ---------- Where it opens: header and dock stand-ins ----------

/** The sky number of the new-episodes mark, for the inbox. */
export function CountMark({ n, className = "" }: { n: number; className?: string }) {
	if (n <= 0) return null
	return (
		<span
			className={`ib-pop flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-400 px-1.5 text-[11.5px] font-black tabular-nums leading-none text-black ring-2 ring-gray-950 ${className}`}
		>
			<span aria-hidden>{n}</span>
			<span className="sr-only">{n} new in your inbox</span>
		</span>
	)
}

function Dot({ on, className = "" }: { on: boolean; className?: string }) {
	if (!on) return null
	return (
		<span
			aria-label="New in your inbox"
			className={`ib-pop size-2.5 rounded-full bg-sky-400 ring-2 ring-gray-950 ${className}`}
		/>
	)
}

export type Entrance = "bell" | "profile" | "menu"

/**
 * The site header (desktop) and the phone bar plus dock, redrawn with the inbox's way in: a bell left of Menu, the
 * number on the Profile key, or a dot on Menu. The real header above stays as it is today.
 */
export function NavStandIn({
	entrance,
	lit,
	pressed,
	onPress,
}: {
	entrance: Entrance
	lit?: "watch" | "explore" | "taste"
	pressed?: boolean
	onPress?: () => void
}) {
	const { unread } = useInbox()
	const keyCls = (on: boolean) =>
		`header-area ${on ? NAV_PILL : "text-gray-300 hover:bg-white/[0.07] hover:text-white"}`
	const bell = (size: string) => (
		<button
			type="button"
			onClick={onPress}
			aria-expanded={pressed}
			aria-label="Inbox"
			className={`relative flex ${size} shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 ring-white/10 transition-colors ${pressed ? "bg-white/10" : "hover:bg-white/[0.07]"}`}
		>
			{pressed ? (
				<BellSolid className="size-5 text-white" aria-hidden />
			) : (
				<BellIcon className="size-5 text-gray-300" aria-hidden />
			)}
			<CountMark n={unread} className="absolute -top-1.5 -right-1.5" />
		</button>
	)
	const menuKey = (
		<button
			type="button"
			onClick={entrance === "menu" ? onPress : undefined}
			aria-expanded={entrance === "menu" ? pressed : undefined}
			className={`relative flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full pr-3.5 pl-3 text-[14px] font-bold ring-1 ring-white/10 ${pressed && entrance === "menu" ? "bg-white/10" : "hover:bg-white/[0.07]"}`}
		>
			<SiteEmblem height={18} />
			Menu
			<Bars3Icon className="size-5 text-gray-400" aria-hidden />
			<Dot on={entrance === "menu" && unread > 0} className="absolute -top-0.5 -right-0.5" />
		</button>
	)
	return (
		<div>
			{/* Desktop header */}
			<div className={`hidden rounded-2xl lg:block ${HEADER_BAR}`}>
				<div className="flex h-16 items-center gap-[18px] px-6">
					<SiteWordmark fontSize={30} />
					<nav
						aria-label="Areas (stand-in)"
						className="flex shrink-0 items-center gap-1 rounded-xl bg-white/[0.04] p-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
					>
						<span className={keyCls(lit === "watch")}>
							<PlayIcon
								className={`h-[18px] w-[18px] ${lit === "watch" ? "text-amber-300" : "text-gray-500"}`}
								aria-hidden
							/>
							Watch
						</span>
						<span className={keyCls(lit === "explore")}>
							<GlobeAltIcon
								className={`h-[18px] w-[18px] ${lit === "explore" ? "text-amber-300" : "text-gray-500"}`}
								aria-hidden
							/>
							Explore
						</span>
						<button
							type="button"
							onClick={entrance === "profile" ? onPress : undefined}
							className={`${keyCls(lit === "taste")} cursor-pointer`}
						>
							<ProfileKeyIcon size={22} on={lit === "taste"} fallback={UserCircleIcon} />
							Profile
							{entrance === "profile" && (
								<CountMark n={unread} className="absolute -top-2 -right-2" />
							)}
						</button>
					</nav>
					<div className="flex min-w-0 flex-1 justify-center">
						<span className="flex h-10 w-full max-w-[400px] items-center gap-2.5 rounded-full bg-white/[0.06] px-4 text-sm text-gray-500 ring-1 ring-white/10">
							<MagnifyingGlassIcon className="size-5" aria-hidden />
							Search titles, people, moods
						</span>
					</div>
					{entrance === "bell" && bell("size-10")}
					{menuKey}
				</div>
			</div>
			{/* Phone bar; the bell sits next to search */}
			<div className={`flex h-16 items-center gap-3 rounded-2xl px-4 lg:hidden ${PHONE_BAR}`}>
				<SiteWordmark fontSize={20} />
				<span className="flex-1" />
				<span className="flex size-10 items-center justify-center rounded-full ring-1 ring-white/10">
					<MagnifyingGlassIcon className="size-5 text-gray-300" aria-hidden />
				</span>
				{entrance === "bell" && bell("size-10")}
			</div>
			{entrance !== "bell" && <DockStandIn entrance={entrance} lit={lit} onPress={onPress} />}
		</div>
	)
}

/** The phone dock (Home · Watch · G · Explore · Profile), drawn in place under the bar so it can be seen here. */
function DockStandIn({
	entrance,
	lit,
	onPress,
}: {
	entrance: Entrance
	lit?: "watch" | "explore" | "taste"
	onPress?: () => void
}) {
	const { unread } = useInbox()
	const key = (on: boolean) => `dock-area ${on ? NAV_PILL : "text-gray-400"}`
	return (
		<div className="mt-3 lg:hidden">
			<p className="mb-8 text-xs text-gray-500">The dock at the bottom of the screen:</p>
			<div className="relative rounded-3xl bg-gray-950 pt-1 ring-1 ring-white/[0.07]">
				<div className="relative flex h-[76px] items-center px-2">
					<div className="grid h-[62px] flex-1 grid-cols-[1fr_1fr_80px_1fr_1fr] items-center gap-0.5 rounded-[22px] bg-white/[0.04] p-1 ring-1 ring-white/[0.07]">
						<span className={key(false)}>
							<HomeIcon className="h-[22px] w-[22px]" aria-hidden />
							Home
						</span>
						<span className={key(lit === "watch")}>
							<PlayIcon className="h-[22px] w-[22px]" aria-hidden />
							Watch
						</span>
						<span aria-hidden />
						<span className={key(lit === "explore")}>
							<GlobeAltIcon className="h-[22px] w-[22px]" aria-hidden />
							Explore
						</span>
						<button
							type="button"
							onClick={entrance === "profile" ? onPress : undefined}
							className={`${key(lit === "taste")} cursor-pointer`}
						>
							<span className="relative">
								<ProfileKeyIcon size={24} on={lit === "taste"} fallback={UserCircleIcon} />
								{entrance === "profile" && (
									<CountMark n={unread} className="absolute -top-2 -right-3.5" />
								)}
							</span>
							Profile
						</button>
					</div>
					<button
						type="button"
						onClick={entrance === "menu" ? onPress : undefined}
						aria-label="Menu"
						className="absolute -top-[22px] left-1/2 flex size-[72px] -translate-x-1/2 cursor-pointer items-center justify-center rounded-full bg-gray-950"
					>
						<span className="relative flex size-[58px] items-center justify-center rounded-full bg-gradient-to-br from-white/[0.14] to-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] ring-1 ring-white/15">
							<SiteEmblem height={27} />
							<Dot on={entrance === "menu" && unread > 0} className="absolute top-0.5 right-0.5" />
						</span>
					</button>
				</div>
			</div>
		</div>
	)
}

// ---------- Layout ----------

/** Where this layout puts the inbox, in one quiet line. */
export function Placement({ children }: { children: ReactNode }) {
	return (
		<p className="mb-3 flex items-center gap-2 text-sm text-gray-400">
			<span className="size-1.5 shrink-0 rounded-full bg-fuchsia-400" aria-hidden />
			{children}
		</p>
	)
}

/** Prototype notes for the owner, under a layout. */
export function Notes({ items }: { items: string[] }) {
	return (
		<aside className="mt-10 max-w-2xl rounded-2xl bg-fuchsia-500/[0.06] p-4 text-sm text-gray-300 ring-1 ring-fuchsia-400/20">
			<p className="mb-1.5 font-semibold text-fuchsia-200">About this layout</p>
			<ul className="list-disc space-y-1 pl-5">
				{items.map((n) => (
					<li key={n}>{n}</li>
				))}
			</ul>
		</aside>
	)
}

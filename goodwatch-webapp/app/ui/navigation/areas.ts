// The areas of the site navigation (Watch · Explore · Community, and Profile): which area a page belongs to, each area's
// tabs, the views under Watch's tabs and on Scores (drawn by SubNav.tsx), and the places of the account menu and the
// Settings column (SETTINGS_COLUMN). Pure: the header, the dock, the area layouts and the account menu read from here;
// AreaTabs.tsx draws the rows.
//
// Members reach Profile and Settings through their picture (ui/account), so their header and dock have three area keys;
// guests, whose taste lives in the browser, keep Profile as a fourth.
//
// The Profile area keeps the key "taste" in code (route ids, tests and the other modules name it so); only what people
// see says Profile. Someone else's profile: a member on /u/:other gets the Profile area's chrome (the key lit, the tab
// row) with the visitor's tabs and that profile's header; a guest gets the same tabs under "@other" with no area key
// lit, since a guest has no profile of their own there.
import {
	ArrowDownTrayIcon,
	HomeIcon,
	BellIcon,
	ArrowUpTrayIcon,
	BookmarkIcon,
	CalendarDaysIcon,
	ChartBarIcon,
	ChatBubbleLeftEllipsisIcon,
	CheckBadgeIcon,
	ClockIcon,
	Cog6ToothIcon,
	EyeIcon,
	FilmIcon,
	FingerPrintIcon,
	FireIcon,
	GlobeAltIcon,
	GlobeEuropeAfricaIcon,
	InformationCircleIcon,
	KeyIcon,
	LanguageIcon,
	LifebuoyIcon,
	ListBulletIcon,
	MagnifyingGlassIcon,
	MapIcon,
	NoSymbolIcon,
	PencilSquareIcon,
	PlayCircleIcon,
	PlayIcon,
	PuzzlePieceIcon,
	QuestionMarkCircleIcon,
	ShieldCheckIcon,
	SparklesIcon,
	StarIcon,
	TagIcon,
	TrophyIcon,
	TvIcon,
	UserCircleIcon,
	UserGroupIcon,
} from "@heroicons/react/24/outline"
import {
	GlobeAltIcon as GlobeAltSolid,
	PlayIcon as PlaySolid,
	UserGroupIcon as UserGroupSolid,
	UserCircleIcon as UserCircleSolid,
} from "@heroicons/react/24/solid"
import type { ComponentType, SVGProps } from "react"
import {
	type PathViewer,
	COMMUNITY_PATHS,
	SHOW_COMMUNITY_LEADERBOARDS,
	RATE_FALLBACK_PATH,
	SETTINGS_PATHS,
	TASTE_FALLBACK_PATH,
	WATCH_PATHS,
	WATCH_PREFIX,
	handleOf,
	tasteHome,
	tastePath,
} from "../../domain/member-paths.ts"

export type NavIcon = ComponentType<SVGProps<SVGSVGElement>>

// ---------------------------------------------------------------------------------------------------------
// Areas

export type AreaKey = "watch" | "explore" | "community" | "taste"

export interface AreaDef {
	key: AreaKey
	label: string
	/** Where the area key leads this viewer: the area's first page. */
	href: string
	icon: NavIcon
	/** The filled icon of the lit key. */
	iconOn: NavIcon
}

/** Every area's key, in order, for this viewer (Profile: the profile, or /taste without a handle). */
const allAreaKeys = (viewer: PathViewer): AreaDef[] => [
	{
		key: "watch",
		label: "Watch",
		href: WATCH_PATHS.nextEpisodes,
		icon: PlayIcon,
		iconOn: PlaySolid,
	},
	{
		key: "explore",
		label: "Explore",
		href: "/all",
		icon: GlobeAltIcon,
		iconOn: GlobeAltSolid,
	},
	{
		key: "community",
		label: "Community",
		href: COMMUNITY_PATHS.overview,
		icon: UserGroupIcon,
		iconOn: UserGroupSolid,
	},
	{
		key: "taste",
		label: "Profile",
		href: tasteHome(viewer),
		icon: UserCircleIcon,
		iconOn: UserCircleSolid,
	},
]

/** The area keys the header and the dock show: a member's Profile is behind their picture. */
export const areaKeys = (viewer: PathViewer): AreaDef[] =>
	allAreaKeys(viewer).filter((area) => area.key !== "taste" || viewer.kind === "guest")

const under = (pathname: string, prefix: string) =>
	pathname === prefix || pathname.startsWith(`${prefix}/`)

const EXPLORE_PREFIXES = [
	"/discover",
	"/new",
	"/hot",
	"/movies",
	"/shows",
	"/all",
	"/people",
	"/map",
	"/explore",
	"/awards",
]
const TASTE_PREFIXES = ["/u", "/settings", "/taste", "/lists"]

/**
 * The area a page belongs to, from its path alone: Watch for /watch/*, Explore for the browsing pages, Profile for
 * profiles (/u/:handle/*, anyone's), Settings, /taste, /taste/quiz and the list pages. Null for pages outside the
 * areas: home, title and person pages, Help and the apps pages.
 */
export function areaOf(pathname: string): AreaKey | null {
	if (under(pathname, COMMUNITY_PATHS.overview)) return "community"
	if (under(pathname, WATCH_PREFIX)) return "watch"
	if (EXPLORE_PREFIXES.some((p) => under(pathname, p))) return "explore"
	if (TASTE_PREFIXES.some((p) => under(pathname, p))) return "taste"
	return null
}

/** The area key to light for this viewer: as areaOf, except a guest on a profile lights none. */
export function litArea(pathname: string, viewer: PathViewer): AreaKey | null {
	const area = areaOf(pathname)
	if (area === "taste" && viewer.kind === "guest" && under(pathname, "/u")) return null
	return area
}

// ---------------------------------------------------------------------------------------------------------
// Tabs, chips and switches (AreaTabs.tsx draws them)

export interface AreaTab {
	key: string
	label: string
	/** The tab's icon, left of its label (of both lines on a two-line tab). */
	icon?: NavIcon
	/** A second, smaller line under the label (Watch: "Up next", "Ready to watch", "Curated For You"). */
	sub?: string
	/** A shorter label for phones, where the whole row has to fit (Watch: "For you" for "Recommendations"). */
	short?: string
	href: string
	here: boolean
	count?: number
	/** The owner's mark on a narrowed part: only you see it, or members only. */
	mark?: "me" | "members"
	/** Something new behind the tab (Up next: shows with a new episode): the sky badge and what a screen reader hears. */
	news?: { badge: string; label: string }
}

/** One chip, or one side of a switch: the same shape. */
export interface NavChoice {
	news?: AreaTab["news"]
	key: string
	label: string
	href: string
	here: boolean
	count?: number
}

/** A chip row or a switch, with the name screen readers hear. */
export interface NavChoices {
	label: string
	choices: NavChoice[]
}

// Watch ----------------------------------------------------------------------------------------------------

export type WatchTabKey = "up-next" | "ready" | "for-you" | "want"
export type WatchChipKey = "next-episodes" | "watching" | "on-hold" | "dropped"

/** Where a Watch page sits: its tab, My shows' To watch | Seen side (null on the others), and the chip under To watch. */
export interface WatchPlace {
	tab: WatchTabKey
	side: "to-watch" | "seen" | null
	chip: WatchChipKey | null
}

const UP_NEXT_CHIPS: [WatchChipKey, string, string][] = [
	["next-episodes", "Next episodes", WATCH_PATHS.nextEpisodes],
	["watching", "Watching", WATCH_PATHS.watching],
	["on-hold", "On hold", WATCH_PATHS.onHold],
	["dropped", "Dropped", WATCH_PATHS.dropped],
]

const trim = (pathname: string) =>
	pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname

/** The Watch page a path names, or null outside Watch (and for an unknown /watch/* slug). */
export function watchPlaceOf(pathname: string): WatchPlace | null {
	const path = trim(pathname)
	if (path === WATCH_PATHS.forYou || path === WATCH_PATHS.forYouTropes)
		return { tab: "for-you", side: null, chip: null }
	if (path === WATCH_PATHS.wantToSee) return { tab: "want", side: null, chip: null }
	if (path === WATCH_PATHS.showsSeen) return { tab: "up-next", side: "seen", chip: null }
	const show = UP_NEXT_CHIPS.find(([, , href]) => href === path)
	if (show) return { tab: "up-next", side: "to-watch", chip: show[0] }
	if (path === WATCH_PATHS.tonight) return { tab: "ready", side: null, chip: null }
	return null
}

/** Watch's two-line tabs (Seen comes after them: ui/watch/watch-views.ts). */
export function watchTabs(pathname: string): AreaTab[] {
	const tab = watchPlaceOf(pathname)?.tab
	return [
		{
			key: "up-next",
			label: "My shows",
			sub: "Up next",
			icon: TvIcon,
			href: WATCH_PATHS.nextEpisodes,
			here: tab === "up-next",
		},
		{
			key: "ready",
			label: "My movies",
			sub: "Ready to watch",
			icon: FilmIcon,
			href: WATCH_PATHS.tonight,
			here: tab === "ready",
		},
		{
			key: "for-you",
			label: "Recommendations",
			short: "For you",
			sub: "Curated For You",
			icon: SparklesIcon,
			href: WATCH_PATHS.forYou,
			here: tab === "for-you",
		},
		{
			key: "want",
			label: "Want to See",
			sub: "Your whole list",
			icon: BookmarkIcon,
			href: WATCH_PATHS.wantToSee,
			here: tab === "want",
		},
	]
}

/** The chips under My shows' To watch; null elsewhere. Leave counts out for guests. */
export function watchChips(
	pathname: string,
	counts: Partial<Record<WatchChipKey, number>> = {},
): NavChoices | null {
	const place = watchPlaceOf(pathname)
	if (!place || place.side !== "to-watch") return null
	return {
		label: "Shows to watch",
		choices: UP_NEXT_CHIPS.map(([key, label, href]) => ({
			key,
			label,
			href,
			here: place.chip === key,
			count: counts[key],
		})),
	}
}

// Explore --------------------------------------------------------------------------------------------------

export type ExploreTabKey =
	| "browse"
	| "new"
	| "hot"
	| "top"
	| "awards"
	| "people"
	| "map"
	| "discover"

/** The Browse pages: every page under a kind (`/movies`, `/shows`, `/all`) but Top. */
const BROWSE_KINDS = ["/movies", "/shows", "/all"]
const TOP_PATH = /^\/(?:movies|shows|all)\/top$/
const isTop = (path: string) => TOP_PATH.test(path)
const isBrowse = (path: string) => BROWSE_KINDS.some((k) => under(path, k)) && !isTop(path)

export const COMMUNITY_TABS = (
	[
		{ key: "overview", label: "Overview", icon: SparklesIcon },
		{ key: "activity", label: "Activity", icon: ClockIcon },
		{ key: "leaderboards", label: "Leaderboards", icon: TrophyIcon },
		{ key: "find", label: "Find members", icon: MagnifyingGlassIcon },
	] as const
).filter((tab) => tab.key !== "leaderboards" || SHOW_COMMUNITY_LEADERBOARDS)

export function communityTabs(path: string): AreaTab[] {
	return COMMUNITY_TABS.map((tab) => ({
		...tab,
		href: COMMUNITY_PATHS[tab.key],
		here: path.replace(/\/$/, "") === COMMUNITY_PATHS[tab.key],
	}))
}

const EXPLORE_TABS: {
	key: ExploreTabKey
	label: string
	href: string
	icon: NavIcon
	here: (path: string) => boolean
}[] = [
	{
		key: "browse",
		label: "Browse",
		href: "/all",
		icon: GlobeAltIcon,
		here: isBrowse,
	},
	{
		key: "new",
		label: "New",
		href: "/new",
		icon: CalendarDaysIcon,
		here: (p) => under(p, "/new"),
	},
	{
		key: "hot",
		label: "Hot",
		href: "/hot",
		icon: FireIcon,
		here: (p) => under(p, "/hot"),
	},
	{
		key: "top",
		label: "Top",
		href: "/movies/top",
		icon: CheckBadgeIcon,
		here: isTop,
	},
	{
		key: "awards",
		label: "Awards",
		href: "/awards",
		icon: TrophyIcon,
		here: (p) => under(p, "/awards"),
	},
	{
		key: "people",
		label: "People",
		href: "/people",
		icon: UserGroupIcon,
		here: (p) => under(p, "/people"),
	},
	{
		key: "map",
		label: "Map",
		href: "/map",
		icon: MapIcon,
		here: (p) => under(p, "/map"),
	},
	{
		key: "discover",
		label: "Discover",
		href: "/discover",
		icon: MagnifyingGlassIcon,
		here: (p) => under(p, "/discover"),
	},
]

/** Explore's tabs. `newHref`: `/new` for members, `countryPath(country)` for guests (as the hub did). */
export function exploreTabs(
	pathname: string,
	{ newHref = "/new" }: { newHref?: string } = {},
): AreaTab[] {
	const path = trim(pathname)
	return EXPLORE_TABS.map((t) => ({
		key: t.key,
		label: t.label,
		icon: t.icon,
		href: t.key === "new" ? newHref : t.href,
		here: t.here(path),
	}))
}

// Profile (key "taste") ------------------------------------------------------------------------------------

/** "rate" remains a top-level choice only for people without a profile (/taste/quiz). */
export type TasteTabKey =
	| "profile"
	| "tropes"
	| "badges"
	| "scores"
	| "reviews"
	| "stats"
	| "lists"
	| "seen"
	| "wishlist"
	| "shows"
	| "rate"

type TasteTabDef = { key: TasteTabKey; label: string; icon: NavIcon }

/** The profile's tabs, for the owner and visitors alike. */
export const OWNER_TASTE_TABS: TasteTabDef[] = [
	{ key: "profile", label: "Taste", icon: FingerPrintIcon },
	{ key: "tropes", label: "Tropes", icon: TagIcon },
	{ key: "scores", label: "Scores", icon: StarIcon },
	{ key: "reviews", label: "Reviews", icon: ChatBubbleLeftEllipsisIcon },
	{ key: "lists", label: "Lists", icon: ListBulletIcon },
	{ key: "badges", label: "Badges", icon: CheckBadgeIcon },
	{ key: "stats", label: "Stats", icon: ChartBarIcon },
]

/** Tabs only visitors get, set apart at the row's end: the owner keeps these in Watch. */
export const VISITOR_TASTE_TABS: TasteTabDef[] = [
	{ key: "seen", label: "Seen", icon: EyeIcon },
	{ key: "wishlist", label: "Want to See", icon: BookmarkIcon },
	{ key: "shows", label: "Shows", icon: TvIcon },
]

/** How the Profile row is drawn for this page and viewer. */
export interface TasteRow {
	/** The row's name at its start on desktop: "Profile" (also in the owner's visitor view) or "@handle". */
	label: string
	/** False for a guest on a profile: no area icon, no lit key. */
	areaIcon: boolean
	/** The profile the row belongs to; null on the rows without one (/taste, /taste/quiz, the list pages). */
	handle: string | null
	/** True when the viewer sees their own profile as visitors do (?as=visitor). */
	asVisitor: boolean
	tabs: AreaTab[]
	/** The visitors-only tabs (Seen · Want to See · Shows), after a thin divider. */
	trailing: AreaTab[]
}

const PROFILE_PATH = /^\/u\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?/

/** Subpages keep the parent profile tab selected. */
function profileTabOf(rest: string | undefined): TasteTabKey | null {
	if (!rest) return "profile"
	if (rest === "taste") return "stats"
	if (rest === "want") return "wishlist"
	return (
		(["badges", "tropes", "scores", "reviews", "stats", "lists", "seen", "shows"] as const).find(
			(t) => t === rest,
		) ?? null
	)
}

export interface TasteRowOptions {
	pathname: string
	search?: string | URLSearchParams
	viewer: PathViewer
	/** Counts after the tab labels (Scores, Lists, Seen, Want to See, Shows). */
	counts?: Partial<Record<TasteTabKey, number>>
	/** Leave a tab out (a part this viewer may not see). Default: all shown. */
	visible?: (tab: TasteTabKey) => boolean
	/** The owner's lock or members mark on a narrowed part. */
	mark?: (tab: TasteTabKey) => AreaTab["mark"]
}

/**
 * The Profile row for a page in the Profile area, or null outside it and on Settings, which has its own column. On a
 * profile: the owner's tabs; visitors (and the owner with ?as=visitor) get the same tabs plus Seen · Want to See ·
 * Shows, every link keeping ?as=visitor. Without a profile (/taste, /taste/quiz and list pages for guests and members
 * without a handle): Taste → /taste, Rate more → /taste/quiz and Lists (/lists/mine for members, /lists/new for guests).
 */
export function tasteRow({
	pathname,
	search,
	viewer,
	counts = {},
	visible = () => true,
	mark,
}: TasteRowOptions): TasteRow | null {
	const path = trim(pathname)
	if (areaOf(path) !== "taste" || under(path, SETTINGS_PATHS.home)) return null
	const own = handleOf(viewer)
	const member = viewer.kind === "member"

	const profile = PROFILE_PATH.exec(path)
	const handle = profile ? decodeURIComponent(profile[1]) : own
	const here: TasteTabKey | null = profile
		? profileTabOf(profile[2])
		: under(path, "/lists")
			? "lists"
			: under(path, RATE_FALLBACK_PATH)
				? "rate"
				: path === TASTE_FALLBACK_PATH
					? "profile"
					: null

	if (!handle) {
		const tabs: AreaTab[] = [
			{
				key: "profile",
				label: "Taste",
				icon: FingerPrintIcon,
				href: TASTE_FALLBACK_PATH,
				here: here === "profile",
			},
			{
				key: "rate",
				label: "Rate more",
				icon: StarIcon,
				href: RATE_FALLBACK_PATH,
				here: here === "rate",
			},
			{
				key: "lists",
				label: "Lists",
				icon: ListBulletIcon,
				href: member ? "/lists/mine" : "/lists/new",
				here: here === "lists",
			},
		]
		return {
			label: "Profile",
			areaIcon: true,
			handle: null,
			asVisitor: false,
			tabs,
			trailing: [],
		}
	}

	const isOwner = own != null && own.toLowerCase() === handle.toLowerCase()
	const asVisitor = isOwner && new URLSearchParams(search).get("as") === "visitor"
	const visitorView = !isOwner || asVisitor
	const query = asVisitor ? { as: "visitor" } : undefined
	const tab = (t: TasteTabDef): AreaTab => ({
		key: t.key,
		label: t.label,
		icon: t.icon,
		href: tastePath(handle, t.key, query),
		here: here === t.key,
		count: counts[t.key],
		mark: isOwner ? mark?.(t.key) : undefined,
	})
	const tabs = OWNER_TASTE_TABS.filter((t) => visible(t.key)).map(tab)
	if (!visitorView)
		return {
			label: "Profile",
			areaIcon: true,
			handle,
			asVisitor: false,
			tabs,
			trailing: [],
		}
	return {
		// The owner's own row keeps its name in the visitor's view: the view is a preview, not what visitors see.
		label: asVisitor ? "Profile" : `@${handle}`,
		areaIcon: viewer.kind === "member",
		handle,
		asVisitor,
		tabs,
		trailing: VISITOR_TASTE_TABS.filter((t) => visible(t.key)).map(tab),
	}
}

/** Owner-only subnavigation. Each action keeps its section selected. */
export function reviewsSwitch(handle: string, pathname: string): NavChoices {
	const write = tastePath(handle, "review")
	const writing = trim(pathname).toLowerCase() === write.toLowerCase()
	return {
		label: "Your reviews",
		choices: [
			{ key: "reviews", label: "All reviews", href: tastePath(handle, "reviews"), here: !writing },
			{ key: "review", label: "Review more", href: write, here: writing },
		],
	}
}

export function scoresSwitch(
	handle: string,
	pathname: string,
	counts: { scored?: number; notRated?: number } = {},
): NavChoices | null {
	const path = trim(pathname)
	const scored = tastePath(handle, "scores")
	const notRated = tastePath(handle, "not-rated")
	const lower = path.toLowerCase()
	const rate = tastePath(handle, "rate")
	const rating = lower === rate.toLowerCase()
	if (!rating && lower !== scored.toLowerCase() && lower !== notRated.toLowerCase()) return null
	const onNotRated = lower === notRated.toLowerCase()
	return {
		label: "Your scores",
		choices: [
			{
				key: "scored",
				label: "Scored",
				href: scored,
				here: !onNotRated && !rating,
				count: counts.scored,
			},
			{
				key: "not-rated",
				label: "Not rated",
				href: notRated,
				here: onNotRated,
				count: counts.notRated,
			},
			{ key: "rate", label: "Rate more", href: rate, here: rating },
		],
	}
}

// ---------------------------------------------------------------------------------------------------------
// Places: the account menu and the Settings column

export interface Place {
	id: string
	label: string
	icon: NavIcon
	/** Where the row leads. Absent for a row that acts instead (Feedback). */
	href?: string
	/** Feedback opens the Feedback tab (`openFeedback` in ui/feedback/FeedbackTab.tsx) instead of navigating. */
	action?: "feedback"
	/** A small tag after the label ("Soon"). */
	tag?: string
	/** The count after the label, read by the caller: Not interested's number of titles. */
	count?: "not-interested"
	/** What is new behind the place, read by the caller: the shows' number or the movies' (useWatchNews). */
	news?: "shows" | "movies"
}

/** Settings rows, most used first. */
export const SETTINGS_PLACES: Place[] = [
	{
		id: "services",
		label: "Streaming services",
		icon: TvIcon,
		href: SETTINGS_PATHS.services,
	},
	{
		id: "country",
		label: "Watching from",
		icon: GlobeEuropeAfricaIcon,
		href: SETTINGS_PATHS.country,
	},
	{
		id: "language",
		label: "Show titles in",
		icon: LanguageIcon,
		href: SETTINGS_PATHS.language,
	},
	{
		id: "inbox",
		label: "Inbox and email",
		icon: BellIcon,
		href: SETTINGS_PATHS.inbox,
	},
	{
		id: "account",
		label: "Account",
		icon: KeyIcon,
		href: SETTINGS_PATHS.account,
	},
	{
		id: "connected-apps",
		label: "Connected apps",
		icon: PuzzlePieceIcon,
		href: SETTINGS_PATHS.connectedApps,
	},
	{
		id: "privacy",
		label: "Privacy",
		icon: ShieldCheckIcon,
		href: SETTINGS_PATHS.privacy,
	},
]

export const ALL_SETTINGS: Place = {
	id: "settings",
	label: "All settings",
	icon: Cog6ToothIcon,
	href: SETTINGS_PATHS.home,
}

export const EDIT_PROFILE: Place = {
	id: "profile",
	label: "Edit profile",
	icon: PencilSquareIcon,
	href: SETTINGS_PATHS.profile,
}

/** Your data: the tools you rarely open. Their pages live under Settings. */
export const DATA_PLACES: Place[] = [
	{
		id: "imports",
		label: "Import",
		icon: ArrowDownTrayIcon,
		href: SETTINGS_PATHS.imports,
	},
	{
		id: "not-interested",
		label: "Not interested",
		icon: NoSymbolIcon,
		href: SETTINGS_PATHS.notInterested,
		count: "not-interested",
	},
	{
		id: "export",
		label: "Export",
		icon: ArrowUpTrayIcon,
		href: SETTINGS_PATHS.export,
	},
]

export const MENU_START: Place = { id: "start", label: "Start", icon: HomeIcon, href: "/" }
/** The account menu's tiles: the member's own pages worth one tap from everywhere. */
export const menuTiles = (viewer: PathViewer): Place[] => {
	const handle = handleOf(viewer)
	return [
		{
			id: "next-episodes",
			label: "Next episodes",
			icon: TvIcon,
			href: WATCH_PATHS.nextEpisodes,
			news: "shows",
		},
		{
			id: "next-movie",
			label: "Next movie",
			icon: FilmIcon,
			href: WATCH_PATHS.tonight,
			news: "movies",
		},
		{ id: "for-you", label: "For you", icon: SparklesIcon, href: WATCH_PATHS.forYou },
		{
			id: "new-on-services",
			label: "New on my services",
			icon: CalendarDaysIcon,
			href: "/new",
		},
		{
			id: "my-reviews",
			label: "My reviews",
			icon: ChatBubbleLeftEllipsisIcon,
			// Reviews live on the profile; without a handle, Edit profile is where one is picked.
			href: handle ? tastePath(handle, "reviews") : SETTINGS_PATHS.profile,
		},
		{
			id: "my-services",
			label: "My services",
			icon: PlayCircleIcon,
			href: SETTINGS_PATHS.services,
		},
	]
}

/** The account menu's rows under the tiles: Settings, Import, and GoodWatch in AI apps. */
export const MENU_SETUP: Place[] = [
	{ id: "settings", label: "Settings", icon: Cog6ToothIcon, href: SETTINGS_PATHS.home },
	{ id: "imports", label: "Import", icon: ArrowDownTrayIcon, href: SETTINGS_PATHS.imports },
	{ id: "use-with-ai", label: "Use with AI", icon: SparklesIcon, href: "/use-with-ai" },
]

/** The account menu's footer links, before Sign out. Feedback opens the Feedback tab. */
export const MENU_FOOTER: Place[] = [
	{
		id: "feedback",
		label: "Feedback",
		icon: ChatBubbleLeftEllipsisIcon,
		action: "feedback",
	},
	{
		id: "how-it-works",
		label: "How it works",
		icon: QuestionMarkCircleIcon,
		href: "/how-it-works",
	},
	{ id: "about", label: "About", icon: InformationCircleIcon, href: "/about" },
]

export interface PlaceGroup {
	/** The group's small uppercase name. */
	name: string
	places: Place[]
}

/** The Settings column (desktop) and chip row (phone): All settings, Edit profile, the settings rows, then Your data. */
export const SETTINGS_COLUMN: PlaceGroup[] = [
	{
		name: "Settings",
		places: [ALL_SETTINGS, EDIT_PROFILE, ...SETTINGS_PLACES],
	},
	{ name: "Your data", places: DATA_PLACES },
]

/** True when the place is the page at `pathname`: All settings on /settings only, the others on their page and below. */
export function placeHere(place: Place, pathname: string): boolean {
	if (!place.href) return false
	const path = trim(pathname)
	return place.href === SETTINGS_PATHS.home ? path === place.href : under(path, place.href)
}

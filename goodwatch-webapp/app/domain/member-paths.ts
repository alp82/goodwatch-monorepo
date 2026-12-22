// Every address of the member navigation (Watch · Explore · Taste), and where each old address goes now. Pure: the
// redirect routes, the MCP links, the navigation and the tests all read from here, so an address is written once.
//
// Watch holds what you watch next and what you watched (`/watch/*`). Taste is your profile (`/u/:handle/*`), with
// Settings as its last tab (`/settings/*`). A member without a handle has no profile yet: their Taste is `/taste`,
// and every redirect that needs a handle sends them there. Handles are never claimed on someone's behalf.
import type { LibraryKind, LibrarySort, LibraryStatus } from "./my-library.ts"

// ---------------------------------------------------------------------------------------------------------
// Who asks

/** Who is asking for an address. Redirects that depend on it are 302 with `private, no-store`. */
export type PathViewer =
	| { kind: "guest" }
	| {
			kind: "member"
			/** Null until the member picks one in Settings › Edit profile. */
			handle: string | null
	  }

export const GUEST: PathViewer = { kind: "guest" }
export const member = (handle: string | null): PathViewer => ({
	kind: "member",
	handle,
})

/** The viewer's handle, or null for guests and for members without one. */
export const handleOf = (viewer: PathViewer) => (viewer.kind === "member" ? viewer.handle : null)

const sameHandle = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

// ---------------------------------------------------------------------------------------------------------
// Watch

export const WATCH_PATHS = {
	/** Up next › Next episodes: the area's first page. */
	nextEpisodes: "/watch/shows",
	watching: "/watch/shows/watching",
	onHold: "/watch/shows/on-hold",
	dropped: "/watch/shows/dropped",
	/** Up next › Seen: every show you watched. */
	showsSeen: "/watch/seen",
	/** Ready to watch: the movies to choose from. */
	tonight: "/watch/movies",
	/** Want to See: every movie and show on the member's list, with Discover's filters over it. */
	wantToSee: "/watch/want-to-see",
	/** Recommendations › For you. */
	forYou: "/watch/for-you",
	/** Recommendations › By your tropes (`?trope=` narrows it to one trope, ui/trope-recs). */
	forYouTropes: "/watch/for-you/tropes",
} as const

/** Prefix for classifying every Watch page, including its root redirect. */
export const WATCH_PREFIX = "/watch"
export const WATCH_PATH = WATCH_PATHS.nextEpisodes
export const WATCH_MOVIES_PATH = WATCH_PATHS.tonight
export const FOR_YOU_PATH = WATCH_PATHS.forYou

/** The Seen page with one kind selected. */
export const watchSeenPath = (kind: "movie" | "show") => `${WATCH_PATHS.showsSeen}?type=${kind}`

/** What one Watch list page shows: a library status, a fixed kind ("all" keeps the kind control), and its sort. */
export interface WatchList {
	status: LibraryStatus
	kind: LibraryKind
	/** Null: the status's default sort. */
	sort: LibrarySort | null
}

/** The `$list` pages under `/watch/shows` (Up next): shows only. An unknown slug is a 404. */
export const WATCH_SHOW_LISTS: Record<string, WatchList> = {
	watching: { status: "watching", kind: "show", sort: null },
	"on-hold": { status: "on_hold", kind: "show", sort: null },
	dropped: { status: "dropped", kind: "show", sort: null },
}

// ---------------------------------------------------------------------------------------------------------
// Taste

/** The Taste area's pages on a profile. Seen, Wishlist and Shows are tabs only visitors get. */
export type TasteTab =
	| "follows"
	| "profile"
	| "tropes"
	| "badges"
	| "scores"
	| "reviews"
	| "not-rated"
	| "rate"
	| "review"
	| "stats"
	| "lists"
	| "seen"
	| "wishlist"
	| "shows"

const TASTE_SUFFIX: Record<TasteTab, string> = {
	follows: "/follows",
	profile: "",
	tropes: "/tropes",
	badges: "/badges",
	scores: "/scores",
	reviews: "/reviews",
	"not-rated": "/scores/not-rated",
	rate: "/scores/rate",
	review: "/reviews/write",
	stats: "/stats",
	lists: "/lists",
	seen: "/seen",
	wishlist: "/want",
	shows: "/shows",
}

type Query = Record<string, string | null | undefined>

const withQuery = (path: string, query?: Query) => {
	const params = new URLSearchParams()
	for (const [key, value] of Object.entries(query ?? {}))
		if (value != null && value !== "") params.set(key, value)
	const q = params.toString()
	return q ? `${path}?${q}` : path
}

/** The Want to See page: everything, or one kind; `sort` and `find` (words of a title's name) as the page reads them. */
export const wantToSeePath = (
	kind: LibraryKind = "all",
	query: { sort?: string | null; find?: string | null } = {},
) => withQuery(WATCH_PATHS.wantToSee, { type: kind === "all" ? null : kind, ...query })

/**
 * A Taste page on a profile: `tastePath("ana")` is the Taste profile, `tastePath("ana", "rate", { mode: "quick" })` is
 * Rate more's Quick list, `{ view: "taste" }` its taste view, and `{ as: "visitor" }` any tab as visitors see it.
 */
export const tastePath = (handle: string, tab: TasteTab = "profile", query?: Query) =>
	withQuery(`/u/${handle}${TASTE_SUFFIX[tab]}`, query)

/** One of a profile's Top 5 lists, under the profile header with the Lists tab lit. */
export const tasteListPath = (handle: string, id: string) => `/u/${handle}/lists/${id}`

/** A Top 5 list's editor, inside the profile like the list. */
export const tasteListEditPath = (handle: string, id: string) => `${tasteListPath(handle, id)}/edit`

/** The editor for a new list, inside the owner's profile. Guests and members without a handle use `/lists/new`. */
export const tasteNewListPath = (handle: string) => `/u/${handle}/lists/new`

/** The new-list editor outside a profile: guests (their draft lives in the browser) and members without a handle. */
export const NEW_LIST_FALLBACK_PATH = "/lists/new"

/** Taste for guests and members without a handle: the taste page that lives in the browser for guests. */
export const TASTE_FALLBACK_PATH = "/taste"
/** Rating for guests and members without a handle. Account transfer returns here after sign-up. */
export const RATE_FALLBACK_PATH = "/taste/quiz"

/** Where the Taste key leads this viewer: their profile, or `/taste` without one. */
export const tasteHome = (viewer: PathViewer) => {
	const handle = handleOf(viewer)
	return handle ? tastePath(handle) : TASTE_FALLBACK_PATH
}

/** Rate more for this viewer, with Quick list's `mode` or the taste `view` in the query. */
export const ratePath = (viewer: PathViewer, query?: Query) => {
	const handle = handleOf(viewer)
	return handle ? tastePath(handle, "rate", query) : withQuery(RATE_FALLBACK_PATH, query)
}

/** A Taste tab that needs a profile, or `/taste` for a viewer without a handle. */
export const tasteTabFor = (viewer: PathViewer, tab: TasteTab, query?: Query) => {
	const handle = handleOf(viewer)
	return handle ? tastePath(handle, tab, query) : TASTE_FALLBACK_PATH
}

// ---------------------------------------------------------------------------------------------------------
// Settings (behind the member's picture)

export const SETTINGS_PATHS = {
	home: "/settings",
	services: "/settings/services",
	country: "/settings/country",
	language: "/settings/language",
	account: "/settings/account",
	connectedApps: "/settings/connected-apps",
	privacy: "/settings/discover-privacy",
	/** Edit profile, where a member without a handle picks one. */
	profile: "/settings/profile",
	/** Unchanged address: OAuth returns and the MCP import link point here. */
	imports: "/settings/imports",
	notInterested: "/settings/not-interested",
	export: "/settings/export",
	/** Settings › Inbox and email: what reaches the member's Inbox. */
	inbox: "/settings/inbox",
} as const

export const SETTINGS_PATH = SETTINGS_PATHS.home
export const IMPORTS_PATH = SETTINGS_PATHS.imports
export const NOT_INTERESTED_PATH = SETTINGS_PATHS.notInterested
export const EXPORT_PATH = SETTINGS_PATHS.export
export const EDIT_PROFILE_PATH = SETTINGS_PATHS.profile

/** The Inbox page: every kept line, a page at a time (the bell keeps the short list). */
export const INBOX_PATH = "/inbox"

// ---------------------------------------------------------------------------------------------------------
// Library statuses → their new pages (old `?status=` links, `statusPage`, MCP's get_library)

/**
 * The page of a library status for this viewer. Want to see keeps its kind in the address, Seen in the query it was
 * asked with; the show statuses are My shows' chips; Not rated is a Taste page, so it needs a handle.
 */
export function statusHome(status: LibraryStatus, kind: LibraryKind, viewer: PathViewer): string {
	if (status === "want") return wantToSeePath(kind)
	if (status === "seen") return WATCH_PATHS.showsSeen
	if (status === "watching") return WATCH_PATHS.watching
	if (status === "on_hold") return WATCH_PATHS.onHold
	if (status === "dropped") return WATCH_PATHS.dropped
	return tasteTabFor(viewer, "not-rated")
}

/** True when `statusHome` gives every viewer the same page. */
const statusIsShared = (status: LibraryStatus) => status !== "unrated"

// ---------------------------------------------------------------------------------------------------------
// Old addresses → new ones

/**
 * A redirect: `status` 301 when the target is the same for everyone (cacheable, no Cache-Control), 302 with
 * `private, no-store` when it depends on who asks (docs/cache-identity.md), so a browser never keeps a signed-in
 * target across a sign-out.
 */
export interface Move {
	to: string
	status: 301 | 302
	private: boolean
}

const shared = (to: string): Move => ({ to, status: 301, private: false })
const personal = (to: string): Move => ({ to, status: 302, private: true })

/** The old query on the new address, without the keys the new page names by its path. */
const carry = (to: string, search: URLSearchParams, drop: string[] = []) => {
	const params = new URLSearchParams(search)
	for (const key of drop) params.delete(key)
	const q = params.toString()
	const hash = to.indexOf("#")
	if (!q) return to
	return hash < 0 ? `${to}?${q}` : `${to.slice(0, hash)}?${q}${to.slice(hash)}`
}

const OLD_STATUS: Record<string, LibraryStatus> = {
	want: "want",
	seen: "seen",
	watching: "watching",
	on_hold: "on_hold",
	dropped: "dropped",
	unrated: "unrated",
}

const OLD_LIST_SLUG: Record<string, LibraryStatus> = {
	want: "want",
	seen: "seen",
	watching: "watching",
	"on-hold": "on_hold",
	dropped: "dropped",
	"not-rated": "unrated",
}

const kindOf = (search: URLSearchParams): LibraryKind => {
	const type = search.get("type")
	return type === "movie" || type === "show" ? type : "all"
}

/**
 * An old Wishlist address on the Want to See page: its kind, its Title sort (last added is the page's own order) and
 * its search (`q`, now `find`). Everything else it carried is gone with the lists.
 */
const wantMove = (search: URLSearchParams, kind: LibraryKind = kindOf(search)) =>
	wantToSeePath(kind, {
		sort: search.get("sort") === "title" ? "title" : null,
		find: search.get("q")?.trim(),
	})

/** A status page fixes its kind except Seen, which keeps the query's type control. */
function statusMove(
	status: LibraryStatus,
	search: URLSearchParams,
	viewer: PathViewer,
	drop: string[] = [],
): Move {
	if (status === "want") return shared(wantMove(search))
	const to = statusHome(status, kindOf(search), viewer)
	const query = carry(to, search, status === "seen" ? drop : [...drop, "type"])
	if (!statusIsShared(status)) return personal(to === TASTE_FALLBACK_PATH ? to : query)
	return shared(query)
}

/** Watch's own Wishlist lists before the Want to See page: movies under My movies, shows under My shows. */
const OLD_WANT_LISTS: Record<string, LibraryKind> = {
	"/watch/movies/want": "movie",
	"/watch/shows/not-started": "show",
}

const FIXED: Record<string, string> = {
	"/watch": WATCH_PATHS.nextEpisodes,
	"/hot-on-socials": "/hot",
	"/explorer": "/map",
	"/my-shows": WATCH_PATHS.nextEpisodes,
	"/my-movies": WATCH_PATHS.tonight,
	"/for-you": WATCH_PATHS.forYou,
	"/for-you/tropes": WATCH_PATHS.forYouTropes,
	"/my-library/hidden": NOT_INTERESTED_PATH,
	"/settings/hidden": NOT_INTERESTED_PATH,
	"/settings/streaming": SETTINGS_PATHS.services,
	"/settings/where-you-watch": SETTINGS_PATHS.country,
	// Watch next is retired for everyone (guests' Ready to watch fills from the browser).
	"/watch-next": WATCH_PATHS.tonight,
}

/** The old Taste tabs go straight to a section of the viewer's final Taste page. */
const TASTE_SECTIONS: Record<string, string> = {
	"/taste/everyone": "/taste#everyone",
	"/taste/fingerprint": "/taste#fingerprint",
}

/**
 * Where an old address goes now, or null when it stays (a page, or a new address). `search` is the request's query
 * (with or without "?"); it carries over, minus the keys the new address names in its path. A `#fragment` in the
 * browser survives a redirect whose Location has none, so `/taste#everyone` lands on `/u/:handle#everyone`.
 */
export function oldToNew(
	pathname: string,
	search: string | URLSearchParams,
	viewer: PathViewer,
): Move | null {
	const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname
	const params = new URLSearchParams(search)
	const handle = handleOf(viewer)

	const fixed = FIXED[path]
	if (fixed) return shared(carry(fixed, params))

	const wantKind = OLD_WANT_LISTS[path]
	if (wantKind) return shared(wantMove(params, wantKind))

	// Activity was the Community page until the Overview took its place; its filters say which one was meant.
	if (path === COMMUNITY_PATHS.overview && (params.has("scope") || params.has("show")))
		return shared(carry(COMMUNITY_PATHS.activity, params))

	const section = TASTE_SECTIONS[path]
	if (section) {
		const destination = handle ? section.replace("/taste", tastePath(handle)) : section
		return personal(carry(destination, params))
	}

	if (path === "/my-library") {
		const old = params.get("status")
		if (old !== null) return statusMove(OLD_STATUS[old] ?? "want", params, viewer, ["status"])
		if (viewer.kind === "guest") return personal(carry(WATCH_PATH, params))
		return personal(handle ? carry(tastePath(handle), params) : TASTE_FALLBACK_PATH)
	}

	if (path === "/my-library/scores")
		return personal(handle ? carry(tastePath(handle, "scores"), params) : TASTE_FALLBACK_PATH)

	if (path.startsWith("/my-library/")) {
		const status = OLD_LIST_SLUG[path.slice("/my-library/".length)]
		return status ? statusMove(status, params, viewer) : null
	}

	if (path === "/taste") return handle ? personal(carry(tastePath(handle), params)) : null

	if (path === "/taste/quiz")
		return handle ? personal(carry(tastePath(handle, "rate"), params)) : null

	// The list editor moved into the profile; ?remix, ?from=ratings and ?share=1 come along.
	if (path === NEW_LIST_FALLBACK_PATH)
		return handle ? personal(carry(tasteNewListPath(handle), params)) : null

	// Someone else's new-list address leads to your own editor (or the one outside a profile).
	const newList = /^\/u\/([^/]+)\/lists\/new$/.exec(path)
	if (newList) {
		if (handle && sameHandle(handle, decodeURIComponent(newList[1]))) return null
		return personal(carry(handle ? tasteNewListPath(handle) : NEW_LIST_FALLBACK_PATH, params))
	}

	if (path === "/wishlist") {
		if (viewer.kind === "member") return personal(wantMove(params))
		params.delete("sortBy")
		return personal(carry(WATCH_PATHS.tonight, params))
	}

	const profileTaste = /^\/u\/([^/]+)\/taste(?:\/([^/]+))?$/.exec(path)
	if (profileTaste) {
		const [, owner, view] = profileTaste
		return shared(carry(`${tastePath(owner, "stats")}${view ? `/${view}` : ""}`, params))
	}

	const profileTab = /^\/u\/([^/]+)\/(seen|wishlist|want|shows)$/.exec(path)
	if (profileTab) {
		const [, owner, tab] = profileTab
		const own = handle != null && sameHandle(handle, decodeURIComponent(owner))
		if (!own || params.get("as") === "visitor")
			return tab === "wishlist"
				? shared(carry(tastePath(decodeURIComponent(owner).toLowerCase(), "wishlist"), params))
				: null
		// The owner's own Seen, Want to See and Shows live in Watch.
		if (tab === "seen") return personal(carry(WATCH_PATHS.showsSeen, params))
		if (tab === "shows") return personal(carry(WATCH_PATHS.watching, params))
		return personal(wantMove(params))
	}

	return null
}

/** The response for a move: Location, plus `private, no-store` and `Vary: Cookie` when it depends on who asks. */
export function moveResponse(move: Move): Response {
	const headers = new Headers({ Location: move.to })
	if (move.private) {
		headers.set("Cache-Control", "private, no-store")
		headers.set("Vary", "Cookie")
	}
	return new Response(null, { status: move.status, headers })
}

// Keep counting rankings while there are too few members to fill the public boards.
export const SHOW_COMMUNITY_LEADERBOARDS = false

export const COMMUNITY_PATHS = {
	overview: "/community",
	activity: "/community/activity",
	leaderboards: "/community/leaderboards",
	find: "/community/find",
} as const

/** The members who score like you, on Find members. */
export const SIMILAR_TASTE_PATH = `${COMMUNITY_PATHS.find}#similar-taste`

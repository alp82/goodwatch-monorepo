// The top of the Profile area: the profile header (the fingerprint and picture, @handle, the profile's essence, Share,
// and for the owner a way to view the profile as visitors see it) and the Profile tab row under it. The header has one
// height on every tab, list page and Settings page, so moving between them never shifts the page. A member without a
// handle gets a strip of the same height that asks for one. While the owner views as a visitor, the amber bar sticks
// under the site header (header/VisitorView.tsx).
import { UserCircleIcon } from "@heroicons/react/24/outline"
import { useLocation } from "@remix-run/react"
import { EDIT_PROFILE_PATH, type PathViewer } from "~/domain/member-paths"
import { AUDIENCES, type Audience, type ProfileShell, canSee, seesPart } from "~/domain/profile"
import { inviteVisible } from "~/domain/taste-invite"
import type { HeaderMatch } from "~/server/profile/header.server"
import { BUTTON_BOX, WRAP } from "~/ui/my-pages/style"
import { TasteTabs } from "~/ui/navigation/AreaTabs"
import { type AreaTab, type TasteTabKey, tasteRow } from "~/ui/navigation/areas"
import type { ShareTarget } from "./header/Controls"
import { Frame, InlineHeader } from "./header/Layouts"
import { VisitorBar, viewSwitchHref } from "./header/VisitorView"
import { headerFacts, joinedMonth } from "./header/facts"
import { PROFILE_TAB_PARTS, type ProfileTab } from "./paths"
import type { WhorlAttribute } from "./taste/Whorl"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"

/**
 * The shell as a signed-out visitor sees it: the owner's own shell with every part guests may not see emptied. The
 * owner's "View as visitor" draws the header from it without loading the profile again.
 */
export function asGuestSees(shell: ProfileShell): ProfileShell {
	if (shell.viewer === "guest") return shell
	const see = (part: Parameters<typeof canSee>[1]) => canSee(shell.visibility, part, "guest")
	const c = shell.counts
	return {
		...shell,
		viewer: "guest",
		since: shell.since,
		counts: {
			seen: see("seen") ? c.seen : 0,
			seenMovies: see("seen") ? c.seenMovies : 0,
			rated: c.rated,
			wishlist: see("wishlist") ? c.wishlist : 0,
			lists: see("lists") ? c.lists : 0,
			hours: see("hours") ? c.hours : 0,
			episodes: see("hours") ? c.episodes : 0,
			average: c.average,
		},
		spread: shell.spread,
		dismissedImports: [],
	}
}

/** The profile tab each Taste tab is, for the parts it needs. */
const TAB_OF: Partial<Record<TasteTabKey, ProfileTab>> = {
	profile: "overview",
	tropes: "tropes",
	badges: "badges",
	scores: "scores",
	reviews: "reviews",
	stats: "stats",
	lists: "lists",
	seen: "seen",
	wishlist: "wishlist",
	shows: "shows",
}

const partsOf = (tab: TasteTabKey) => {
	const profileTab = TAB_OF[tab]
	return profileTab ? PROFILE_TAB_PARTS[profileTab] : []
}

/** The strictest audience of a tab's parts, for the owner's lock or members mark. */
function audienceOf(shell: ProfileShell, tab: TasteTabKey): Audience {
	return partsOf(tab)
		.map((p) => shell.visibility[p])
		.reduce<Audience>((a, b) => (AUDIENCES.indexOf(b) > AUDIENCES.indexOf(a) ? b : a), "everyone")
}

/** In place of the profile header for a member without a handle: the same height, and the way to pick one. */
export function HandleStrip() {
	return (
		<Frame ring={false} strip>
			<div className={`${WRAP} flex h-full items-center gap-3 sm:gap-5`}>
				<UserCircleIcon className="size-11 shrink-0 text-gray-500 sm:size-16" aria-hidden />
				<div className="min-w-0 flex-1">
					<PageTitle className="truncate text-xl leading-tight text-white sm:text-3xl">
						Your taste
					</PageTitle>
					<p className="truncate text-xs text-gray-400 sm:text-sm">
						Pick a handle to get a profile you can share.
					</p>
				</div>
				<PrimaryButton
					to={EDIT_PROFILE_PATH}
					prefetch="intent"
					className={`${BUTTON_BOX} shrink-0`}
				>
					Pick your handle
				</PrimaryButton>
			</div>
		</Frame>
	)
}

/** Whether the owner is viewing their profile as a visitor (?as=visitor on a profile page; never on Settings). */
export function isVisitorView(
	shell: Pick<ProfileShell, "viewer">,
	pathname: string,
	search: string,
) {
	return (
		shell.viewer === "owner" &&
		/^\/u\/[^/]+/.test(pathname) &&
		new URLSearchParams(search).get("as") === "visitor"
	)
}

/**
 * The profile header and the Profile row. `shell` is the real one (the owner's own on their profile); with
 * ?as=visitor the header and the tabs show what a signed-out visitor sees. Settings never has the visitor view.
 */
export function ProfileChrome({
	shell,
	identity,
	print = null,
	match = null,
	pathname,
	search,
	news,
}: {
	shell: ProfileShell
	/** The viewer type, from the owner's taste; shown when the viewer may see the taste. */
	identity: string | null
	/** The taste print, under the same rule. */
	print?: WhorlAttribute[] | null
	/** The signed-in visitor's match, on someone else's profile. */
	match?: HeaderMatch | null
	pathname: string
	search: string
	/** Something new behind a tab: the Badges tab's New mark while the badge notice waits there. */
	news?: Partial<Record<TasteTabKey, AreaTab["news"]>>
}) {
	const location = useLocation()
	const owner = shell.viewer === "owner"
	const onProfile = /^\/u\/[^/]+/.test(pathname)
	const asVisitor = isVisitorView(shell, pathname, search)
	const view = asVisitor ? asGuestSees(shell) : shell
	const viewer: PathViewer = owner
		? { kind: "member", handle: shell.handle }
		: { kind: shell.viewer === "member" ? "member" : "guest", handle: null }
	const plainRow = tasteRow({
		pathname,
		search,
		viewer,
		counts: {
			scores: view.counts.rated,
			lists: view.counts.lists,
			seen: view.counts.seen,
			wishlist: view.counts.wishlist,
		},
		visible: (tab) => partsOf(tab).every((part) => seesPart(view, part)),
		mark: (tab) => {
			const audience = audienceOf(shell, tab)
			return audience === "everyone" ? undefined : audience
		},
	})

	const row = plainRow && {
		...plainRow,
		tabs: plainRow.tabs.map((tab) => {
			const mark = news?.[tab.key as TasteTabKey]
			return mark ? { ...tab, news: mark } : tab
		}),
	}

	// The owner's way to view as a visitor: on the profile's pages only, never on Settings.
	const share = shareTargets(shell.handle, row?.tabs ?? [], location.pathname)
	if (owner && !asVisitor && shell.counts.rated >= 5 && inviteVisible(shell.visibility, false)) {
		share.unshift({
			name: "Taste link",
			path: `/u/${shell.handle}/taste/invite`,
		})
	}
	const controls = {
		share,
		handle: shell.handle,
		view:
			owner && onProfile
				? {
						own: viewSwitchHref(shell.handle, pathname, false),
						visitor: viewSwitchHref(shell.handle, pathname, true),
						on: asVisitor,
					}
				: null,
		edit: owner && !asVisitor,
	}
	const query = asVisitor ? { as: "visitor" } : undefined
	return (
		<>
			{asVisitor && controls.view && <VisitorBar own={controls.view.own} />}
			<InlineHeader
				key={`${shell.handle}-${shell.viewer}-${shell.followState}`}
				shell={view}
				identity={seesPart(view, "taste") ? identity : null}
				print={seesPart(view, "taste") ? print : null}
				facts={headerFacts(view, query)}
				since={joinedMonth(view)}
				controls={controls}
				match={shell.viewer === "member" ? match : null}
				ring={asVisitor}
			/>
			{row && <TasteTabs row={row} />}
		</>
	)
}

/**
 * What Share offers: the profile, and the page you're on when it is a tab or a list. A tab shares its own address (a
 * Stats view included); Not rated shares Scores, Rate more and Review more only the profile.
 */
function shareTargets(
	handle: string,
	tabs: { key: string; label: string; href: string; here: boolean }[],
	pathname: string,
): ShareTarget[] {
	const profile = { name: "Profile", path: `/u/${handle}` }
	const path = pathname.replace(/\/$/, "")
	if (/^(\/u\/[^/]+)?\/lists\/(?!new$|mine$)[^/]+$/.test(path))
		return [profile, { name: "This list", path }]
	const tab = tabs.find((t) => t.here)
	// Rate more and Review more are owner-only: nothing there to share but the profile.
	if (
		!tab ||
		tab.key === "profile" ||
		/\/(scores\/rate|reviews\/write)$/.test(path) ||
		!path.startsWith("/u/")
	)
		return [profile]
	const tabPath = new URL(tab.href, "https://goodwatch.app").pathname
	return [
		profile,
		{
			name: `${tab.label} tab`,
			path:
				path.startsWith(tabPath) &&
				!path.startsWith(`${tabPath}/rate`) &&
				!path.startsWith(`${tabPath}/not-rated`)
					? path
					: tabPath,
		},
	]
}

/** The handle strip and the Taste row without a profile (/taste, the list pages), for a member without a handle. */
export function NoHandleChrome({ pathname, search }: { pathname: string; search: string }) {
	const row = tasteRow({
		pathname,
		search,
		viewer: { kind: "member", handle: null },
	})
	return (
		<>
			<HandleStrip />
			{row && <TasteTabs row={row} />}
		</>
	)
}

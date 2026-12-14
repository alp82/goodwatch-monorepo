// The Profile area on a member's profile: /u/:handle and its tabs. The profile header and the Profile row stay put while
// the tabs change under them (the Outlet). Handles are permanent: a differently cased handle redirects to the lowercase
// one, unknown and deleted handles answer 404. List pages (/u/:handle/lists/new, /:id, /:id/edit) render inside it.
// Spec: docs/implementation/member-profile/README.md
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { Unblock } from "~/ui/community/BlockMenu"
import {
	isRouteErrorResponse,
	useRouteError,
	Outlet,
	type ShouldRevalidateFunction,
	useLoaderData,
	useLocation,
} from "@remix-run/react"
import { type ProfileHeaderData, loadProfileHeader } from "~/server/profile/header.server"
import { profileCacheControl } from "~/server/profile/page.server"
import { ProfileChrome, isVisitorView } from "~/ui/profile/ProfileHeader"
import { withRequestTiming } from "~/utils/request-work"
import { visitorBarStyle } from "~/ui/profile/header/VisitorView"
import { badgeNoticeDue } from "~/domain/badge-notice"
import { BadgeNoticeProvider, useBadgesTabNews } from "~/ui/badges/BadgeNotice"

export { pageHeaders as headers } from "~/utils/headers"

export const loader = withRequestTiming(async ({ request, params }: LoaderFunctionArgs) => {
	const loaded = await loadProfileHeader(request, params.handle ?? "")
	if (loaded instanceof Response) return loaded
	return json<ProfileHeaderData>(loaded.header, {
		headers: { "Cache-Control": profileCacheControl(loaded.viewerId) },
	})
})

// The header belongs to the profile: another tab, a tab's own query (?sort, ?side) or ?as=visitor keep it. A save
// (a score, a list) or a revalidation of the page reads it again, for the counts.
export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentUrl,
	nextUrl,
	currentParams,
	nextParams,
	formMethod,
	defaultShouldRevalidate,
}) =>
	formMethod || currentUrl.href === nextUrl.href || currentParams.handle !== nextParams.handle
		? defaultShouldRevalidate
		: false

export default function ProfileLayout() {
	const { shell, identity, print, match } = useLoaderData<typeof loader>() as ProfileHeaderData
	const { pathname, search } = useLocation()
	const asVisitor = isVisitorView(shell, pathname, search)
	const due = badgeNoticeDue({ viewer: shell.viewer, asVisitor, seen: !!shell.badgeNoticeSeen })
	// --visitor-bar-h: the sticky visitor bar's height while it shows, for the sticky rows under it.
	return (
		<div className="min-h-screen overflow-x-clip text-white" style={visitorBarStyle(asVisitor)}>
			{/* The badge notice waits on the Badges tab; the tab row's New mark goes with it. */}
			<BadgeNoticeProvider due={due}>
				<Chrome data={{ shell, identity, print, match }} pathname={pathname} search={search} />
				<Outlet />
			</BadgeNoticeProvider>
		</div>
	)
}

/** The profile's header and tabs; the Badges tab carries the badge notice's New mark while it waits. */
function Chrome({
	data: { shell, identity, print, match },
	pathname,
	search,
}: {
	data: Pick<ProfileHeaderData, "shell" | "identity" | "print" | "match">
	pathname: string
	search: string
}) {
	const badges = useBadgesTabNews()
	return (
		<ProfileChrome
			shell={shell}
			identity={identity}
			print={print}
			match={match}
			pathname={pathname}
			search={search}
			news={badges ? { badges } : undefined}
		/>
	)
}

export function ErrorBoundary() {
	const error = useRouteError()
	if (isRouteErrorResponse(error)) {
		if (error.status === 403 && typeof error.data?.blockedHandle === "string") {
			const handle = error.data.blockedHandle
			return (
				<div className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-4 px-4 py-24 text-gray-200">
					You blocked @{handle}. <Unblock handle={handle} />
				</div>
			)
		}
		if (error.status === 404)
			return (
				<h1 className="py-24 text-center text-xl font-bold text-white">
					No profile at this address
				</h1>
			)
	}
	throw error
}

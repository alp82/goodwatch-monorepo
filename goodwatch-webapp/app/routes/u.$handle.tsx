import { query } from "~/utils/crate"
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
	useFetcher,
	Link,
	useLocation,
} from "@remix-run/react"
import { type ProfileHeaderData, loadProfileHeader } from "~/server/profile/header.server"
import { profileCacheControl } from "~/server/profile/page.server"
import { ProfileChrome, isVisitorView } from "~/ui/profile/ProfileHeader"
import { withRequestTiming } from "~/utils/request-work"
import { visitorBarStyle } from "~/ui/profile/header/VisitorView"

export { pageHeaders as headers } from "~/utils/headers"

export const loader = withRequestTiming(async ({ request, params }: LoaderFunctionArgs) => {
	const loaded = await loadProfileHeader(request, params.handle ?? "")
	if (loaded instanceof Response) return loaded
	if (loaded.header.shell.viewer === "owner") {
		const [line] = await query<{ inbox_line: string }>(
			"SELECT inbox_line FROM doc.user_badge_launch WHERE user_id=? AND opened_at IS NULL",
			[loaded.ownerId],
		)
		if (line?.inbox_line) loaded.header.shell.badgeInbox = line.inbox_line
	}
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
	// --visitor-bar-h: the sticky visitor bar's height while it shows, for the sticky rows under it.
	return (
		<div
			className="min-h-screen overflow-x-clip text-white"
			style={visitorBarStyle(isVisitorView(shell, pathname, search))}
		>
			<ProfileChrome
				shell={shell}
				identity={identity}
				print={print}
				match={match}
				pathname={pathname}
				search={search}
			/>
			{shell.viewer === "owner" &&
				!shell.badgeNoticeSeen &&
				!isVisitorView(shell, pathname, search) && <BadgeNotice />}
			{shell.viewer === "owner" &&
				shell.badgeInbox &&
				!isVisitorView(shell, pathname, search) &&
				!pathname.endsWith("/badges") && (
					<Link
						className="mx-auto my-3 block max-w-4xl px-4 text-teal-200 underline"
						to={"/u/" + shell.handle + "/badges"}
					>
						{shell.badgeInbox}
					</Link>
				)}
			<Outlet />
		</div>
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

function BadgeNotice() {
	const save = useFetcher<{ ok: boolean }>()
	if (save.data?.ok) return null
	return (
		<aside className="mx-auto my-5 max-w-4xl rounded-xl border border-teal-300/25 bg-teal-950/60 p-5 text-sm text-teal-50">
			<strong className="text-lg">Badges are here</strong>
			<p className="my-2">
				Earn badges as you score titles and explore Shows. After you confirm, earned badges follow
				your Public profile settings. Everyone can see them by default. Scores and Seen control
				which titles appear. Progress stays private.
			</p>
			<div className="flex flex-wrap items-center gap-5">
				<Link className="underline" to="/settings/profile?confirm=1">
					Choose who sees Badges
				</Link>
				<button
					type="button"
					className="rounded-full bg-teal-200 px-4 py-2 font-semibold text-teal-950"
					disabled={save.state !== "idle"}
					onClick={() =>
						save.submit(
							{ badgeNotice: "seen" },
							{ method: "post", action: "/api/profile/settings", encType: "application/json" },
						)
					}
				>
					Confirm settings
				</button>
				{save.data?.ok === false && <span role="alert">Couldn’t save. Try again.</span>}
			</div>
		</aside>
	)
}

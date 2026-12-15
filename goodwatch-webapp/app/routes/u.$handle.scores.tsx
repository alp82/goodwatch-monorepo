// The Scores tab: /u/:handle/scores and its pages. The owner gets the SubNav between Scored (/scores) and Not rated
// (/scores/not-rated), right under the tab row, then the head. Rate more (/scores/rate) is the owner's own tab after
// Scores (ui/navigation/areas.ts) and has its own head.
// Visitors, and the owner with ?as=visitor, get the public Scores page under a plain head.
import { Link, Outlet, useLocation, useRouteLoaderData } from "@remix-run/react"
import { useMemo } from "react"
import { tastePath } from "~/domain/member-paths"
import { unratedTitles } from "~/domain/unrated-titles"
import { useUserData } from "~/routes/api.user-data"
import type { ProfileHeaderData } from "~/server/profile/header.server"
import { SubNav } from "~/ui/navigation/SubNav"
import { scoresSwitch } from "~/ui/navigation/areas"
import { ProfileTabPage, TabHead } from "~/ui/profile/ProfileFrame"
import { asGuestSees } from "~/ui/profile/ProfileHeader"
import { count } from "~/ui/profile/parts"
import { ProfileReviews } from "~/ui/talk/ProfileReviews"

export { pageHeaders as headers } from "~/utils/headers"

export default function ProfileScoresLayout() {
	const layout = useRouteLoaderData<ProfileHeaderData>("routes/u.$handle")
	const scored = useRouteLoaderData<{ remaining?: number }>("routes/u.$handle.scores._index")
	const { pathname, search } = useLocation()
	const { data } = useUserData()
	const unrated = useMemo(() => (data ? unratedTitles(data).length : undefined), [data])
	if (!layout) return <Outlet />
	const real = layout.shell
	const asVisitor = real.viewer === "owner" && new URLSearchParams(search).get("as") === "visitor"
	const shell = asVisitor ? asGuestSees(real) : real
	const average = shell.counts.average != null ? `, average ${shell.counts.average}` : ""

	if (shell.viewer !== "owner")
		return (
			<ProfileTabPage
				shell={shell}
				title="Scores"
				line={`${count(shell.counts.rated)} titles${average}.`}
			>
				<ProfileReviews handle={shell.handle} own={false} />
				<Outlet />
			</ProfileTabPage>
		)

	if (pathname.replace(/\/$/, "").endsWith("/scores/rate"))
		return (
			<>
				<TabHead title="Rate more" line="Titles you've likely seen, best guesses first." />
				<Outlet />
			</>
		)

	if (pathname.replace(/\/$/, "").endsWith("/scores/review")) return <Outlet />
	const notRated = pathname.replace(/\/$/, "").endsWith("/scores/not-rated")
	const choices = scoresSwitch(shell.handle, pathname, {
		scored: shell.counts.rated,
		notRated: unrated,
	})
	return (
		<>
			{choices && <SubNav label={choices.label} items={choices.choices} />}
			<TabHead
				title="Scores"
				links={
					!notRated &&
					scored?.remaining != null && (
						<Link
							prefetch="intent"
							className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400/10 px-4 font-semibold text-amber-300 hover:bg-amber-400/20"
							to={tastePath(shell.handle, "review")}
						>
							Review more <span className="tabular-nums">{count(scored.remaining)}</span>
						</Link>
					)
				}
				line={
					notRated
						? "What you've seen without a score yet."
						: `${count(shell.counts.rated)} titles${average}. Change any score right in the list.`
				}
			/>
			{!notRated && (
				<ProfileReviews handle={shell.handle} own={!asVisitor} limit={50} heading="Your reviews" />
			)}
			<Outlet />
		</>
	)
}

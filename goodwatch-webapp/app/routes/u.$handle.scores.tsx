// Owners switch between Scored, Not rated and Rate more. Visitors only see public scores.
import { Outlet, useLocation, useRouteLoaderData } from "@remix-run/react"
import { useMemo } from "react"
import { unratedTitles } from "~/domain/unrated-titles"
import { useUserData } from "~/routes/api.user-data"
import type { ProfileHeaderData } from "~/server/profile/header.server"
import { SubNav } from "~/ui/navigation/SubNav"
import { scoresSwitch } from "~/ui/navigation/areas"
import { ProfileTabPage, TabHead } from "~/ui/profile/ProfileFrame"
import { asGuestSees } from "~/ui/profile/ProfileHeader"
import { count } from "~/ui/profile/parts"

export { pageHeaders as headers } from "~/utils/headers"

export default function ProfileScoresLayout() {
	const layout = useRouteLoaderData<ProfileHeaderData>("routes/u.$handle")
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
				<Outlet />
			</ProfileTabPage>
		)

	const rating = pathname.replace(/\/$/, "").endsWith("/scores/rate")
	const notRated = pathname.replace(/\/$/, "").endsWith("/scores/not-rated")
	const choices = scoresSwitch(shell.handle, pathname, {
		scored: shell.counts.rated,
		notRated: unrated,
	})
	return (
		<>
			{choices && <SubNav label={choices.label} items={choices.choices} />}
			{rating ? (
				<TabHead title="Rate more" line="Titles you've likely seen, best guesses first." />
			) : (
				<TabHead
					title="Scores"
					line={
						notRated
							? "What you've seen without a score yet."
							: `${count(shell.counts.rated)} titles${average}. Change any score right in the list.`
					}
				/>
			)}

			<Outlet />
		</>
	)
}

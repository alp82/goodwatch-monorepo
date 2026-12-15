import { Outlet, useLocation, useRouteLoaderData } from "@remix-run/react"
import type { ProfileHeaderData } from "~/server/profile/header.server"
import { SubNav } from "~/ui/navigation/SubNav"
import { reviewsSwitch } from "~/ui/navigation/areas"
import { isVisitorView } from "~/ui/profile/ProfileHeader"

export { pageHeaders as headers } from "~/utils/headers"

export default function ProfileReviewsLayout() {
	const layout = useRouteLoaderData<ProfileHeaderData>("routes/u.$handle")
	const { pathname, search } = useLocation()
	const shell = layout?.shell
	if (!shell || shell.viewer !== "owner" || isVisitorView(shell, pathname, search))
		return <Outlet />
	const choices = reviewsSwitch(shell.handle, pathname)
	return (
		<>
			<SubNav label={choices.label} items={choices.choices} />
			<Outlet />
		</>
	)
}

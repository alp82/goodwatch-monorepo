import { UserGroupIcon } from "@heroicons/react/24/solid"
import { Outlet, useLocation } from "@remix-run/react"
import { AreaTabs } from "~/ui/navigation/AreaTabs"
import { communityTabs } from "~/ui/navigation/areas"
export default function Community() {
	const { pathname } = useLocation()
	return (
		<>
			<AreaTabs label="Community" icon={UserGroupIcon} tabs={communityTabs(pathname)} />
			<Outlet />
		</>
	)
}

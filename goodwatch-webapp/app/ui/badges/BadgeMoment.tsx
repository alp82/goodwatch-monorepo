// Where the earned banners show: on the page the member scored on, until they close them or leave the page. The bars,
// the badge marks and the step effects load only once there is a banner.
import { useLocation } from "@remix-run/react"
import { Suspense, lazy, useEffect } from "react"
import { leavePage, useBanners } from "./moment-store"

const EarnedBanners = lazy(() => import("./EarnedBanners"))

export function BadgeMoment() {
	const { pathname } = useLocation()
	const banners = useBanners()
	useEffect(() => leavePage(pathname), [pathname])
	const here = banners.filter((b) => b.path === pathname)
	if (!here.length) return null
	return (
		<Suspense fallback={null}>
			<EarnedBanners banners={here} />
		</Suspense>
	)
}

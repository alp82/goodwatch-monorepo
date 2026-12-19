// The owner's admin pages: a side menu beside the area that is open. Loaders run side by side, so this one can't
// guard the others: every admin route calls requireOwner itself.
import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node"
import { json } from "@remix-run/node"
import { NavLink, Outlet, useLocation } from "@remix-run/react"
import { useEffect, useRef } from "react"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import { Controls } from "~/ui/admin/controls"
import { Caption } from "~/ui/eyebrow"
import { WRAP } from "~/ui/my-pages/style"
import { NAV_PILL } from "~/ui/selection/selected"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	return json(null, { headers })
}

export const meta: MetaFunction = () => [
	{ title: "Admin | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

const AREAS = [
	{ to: "/admin", label: "Overview", end: true },
	{ to: "/admin/growth", label: "Growth" },
	{ to: "/admin/activity", label: "Daily activity" },
	{ to: "/admin/members", label: "Members" },
	{ to: "/admin/community", label: "Community" },
	{ to: "/admin/product", label: "Product" },
	{ to: "/admin/system", label: "System" },
	{ to: "/admin/weekly-email", label: "Weekly email" },
]

export default function Admin() {
	const { pathname } = useLocation()
	const menu = useRef<HTMLElement>(null)
	// On a phone the menu is one scrolling row: bring the open area into it.
	useEffect(() => {
		const row = menu.current?.firstElementChild
		const open = row?.querySelector<HTMLElement>('[aria-current="page"]')
		if (row && open) row.scrollLeft = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2
	}, [pathname])
	return (
		<div
			className={`${WRAP} grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-4 pt-6 pb-16 lg:grid-cols-[180px_minmax(0,1fr)]`}
		>
			<nav ref={menu} aria-label="Admin" className="min-w-0">
				<div className="relative flex gap-1 overflow-x-auto [scrollbar-width:none] lg:sticky lg:top-24 lg:flex-col">
					<Caption className="mb-2 px-3 max-lg:hidden">Admin</Caption>
					{AREAS.map((area) => (
						<NavLink
							key={area.to}
							to={area.to}
							end={area.end}
							prefetch="intent"
							className={({ isActive }) =>
								`flex h-10 shrink-0 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
									isActive ? NAV_PILL : "text-gray-300 hover:bg-white/5 hover:text-white"
								}`
							}
						>
							{area.label}
						</NavLink>
					))}
				</div>
			</nav>
			<div className="flex min-w-0 flex-col gap-4">
				<Controls>
					<Outlet />
				</Controls>
			</div>
		</div>
	)
}

// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The one quiet way to "search by anything": a text link to Discover, in the site's amber link style (DESIGN.md:
// amber is for links and the primary action; no second filled button).
import { Link } from "@remix-run/react"
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import type { ReactNode } from "react"

export function DiscoverLink({
	children = "Search by anything in Discover",
	className = "",
}: {
	children?: ReactNode
	className?: string
}) {
	return (
		<Link
			to="/discover"
			discover="none"
			className={`group inline-flex items-center gap-1.5 rounded text-sm font-semibold text-amber-400 transition-colors hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${className}`}
		>
			{children}
			<ArrowRightIcon
				aria-hidden
				className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
			/>
		</Link>
	)
}

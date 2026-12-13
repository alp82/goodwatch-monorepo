// How a signed-in visitor sees their match with the profile in the header. Its home is the orbit's open pill
// (Pills.tsx), with a small percent tag on the orbit while it is closed; a profile without a fingerprint (no orbit to
// open) keeps the chip next to the handle. Every form leads to the comparison at the top of the Taste tab
// (../compare-link.ts): on the Taste tab it opens the comparison in place and scrolls to it; from another tab it goes
// there with #compare, which opens it on arrival. Guests and the owner never see it.
import { Link, useLocation } from "@remix-run/react"
import type { MouseEvent, ReactNode } from "react"
import { tastePath } from "~/domain/member-paths"
import { basisLabel, type MatchTier } from "~/domain/profile-taste"
import type { HeaderMatch } from "~/server/profile/header.server"
import { MatchBasis } from "../MatchBasis"
import { TierWord } from "../TierWord"
import { COMPARE_ID, requestCompare } from "../compare-link"
import { matchColor, matchStrength } from "../match"

const plainClick = (event: MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

/** The match as the header shows it: the percent, its tier, color and strength. */
export interface MatchView {
	percent: number
	shared: number
	tier: MatchTier
	color: string
	/** 0..1 */
	strength: number
}

export function matchView(match: HeaderMatch | null): MatchView | null {
	if (!match) return null
	const percent = match.percent
	return {
		percent,
		tier: match.tier,
		shared: match.shared,
		color: matchColor(percent),
		strength: matchStrength(percent),
	}
}

/** A link to the comparison on the Taste tab, opening it in place when already there. */
export function MatchLink({
	handle,
	view,
	className,
	style,
	children,
	tabIndex,
}: {
	handle: string
	view: MatchView
	className: string
	style?: React.CSSProperties
	children: ReactNode
	tabIndex?: number
}) {
	const { pathname } = useLocation()
	const taste = tastePath(handle)
	const here = pathname.replace(/\/$/, "").toLowerCase() === taste.toLowerCase()
	return (
		<Link
			to={`${taste}#${COMPARE_ID}`}
			prefetch="intent"
			onClick={(event) => {
				if (!here || !plainClick(event)) return
				event.preventDefault()
				requestCompare()
			}}
			aria-label={`${view.percent}% match with you, ${view.tier}, ${basisLabel(view.shared)}. Compare your tastes`}
			className={className}
			style={style}
			tabIndex={tabIndex}
			data-header-match="pill"
		>
			{children}
		</Link>
	)
}

export function MatchChip({
	handle,
	match,
	orbit = false,
}: {
	handle: string
	match: HeaderMatch
	orbit?: boolean
}) {
	const view = matchView(match)
	if (!view) return null
	return (
		<MatchLink
			handle={handle}
			view={view}
			className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg text-[11px] font-bold hover:underline sm:text-sm"
		>
			{!orbit && <b>{view.percent}%</b>}
			<TierWord percent={view.percent} />
			<MatchBasis percent={view.percent} shared={view.shared} compact />
		</MatchLink>
	)
}

/** The closed hint: a small percent tag on the orbit's lower edge, in the match color. It hides while the pill is open,
 * where the badge takes over. Decorative: the orbit key's label names the match. */
export function OrbitMatchTag({ view, open }: { view: MatchView; open: boolean }) {
	return (
		<span
			aria-hidden
			className={`pointer-events-none absolute -bottom-1 left-1/2 z-10 inline-flex h-5 -translate-x-1/2 items-center gap-1 rounded-full bg-gray-950 px-1.5 text-[11px] leading-none font-black whitespace-nowrap tabular-nums ring-1 transition-[opacity,transform] duration-300 ease-out sm:-bottom-0.5 sm:h-6 sm:px-2 sm:text-xs ${open ? "translate-y-1 opacity-0" : "opacity-100"}`}
			style={{
				color: view.color,
				boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${view.color} 55%, transparent)`,
			}}
			data-orbit-match
		>
			<MatchBasis percent={view.percent} shared={view.shared} barsOnly />
			{view.percent}%
		</span>
	)
}

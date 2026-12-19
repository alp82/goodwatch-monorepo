// The admin pages' shared pieces: the panel, the headline numbers, the range picker, and a member's name as a link.
import { Link, useLocation, useSearchParams } from "@remix-run/react"
import type { ReactNode } from "react"
import { PageTitle } from "~/ui/heading"
import { Segmented } from "~/ui/selection/Segmented"
import { RANGES, change, count, rangeOf } from "./days"

export const TWO = "grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2"
export const LINE = "border-t border-white/10 first:border-t-0"

export function Panel({
	title,
	aside,
	children,
}: {
	title: string
	aside?: ReactNode
	children: ReactNode
}) {
	return (
		<section className="min-w-0 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 sm:p-5">
			<div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<h2 className="text-lg font-semibold text-white">{title}</h2>
				{aside}
			</div>
			{children}
		</section>
	)
}

/** Names with their value, one a line. */
export const Facts = ({ rows }: { rows: [string, string][] }) => (
	<dl className="text-sm">
		{rows.map(([name, value]) => (
			<div key={name} className={`${LINE} flex justify-between gap-4 py-2`}>
				<dt className="text-gray-400">{name}</dt>
				<dd className="text-right tabular-nums text-white">{value}</dd>
			</div>
		))}
	</dl>
)

export const useRange = () => rangeOf(useSearchParams()[0])

export function Head({ title, range = true }: { title: string; range?: boolean }) {
	const days = useRange()
	const { pathname } = useLocation()
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<PageTitle className="text-3xl text-white">{title}</PageTitle>
			{range && (
				<Segmented
					label="Range"
					size="sm"
					value={String(days)}
					replace
					options={RANGES.map((r) => ({
						key: String(r.days),
						label: r.label,
						href: `${pathname}?days=${r.days}`,
					}))}
				/>
			)}
		</div>
	)
}

/** A number over the range and its change from the range before. `average` shows the number a day. */
export function Tile({
	label,
	series,
	to,
	average = false,
}: {
	label: string
	/** Null when it couldn't be read. */
	series: number[] | null
	to: string
	average?: boolean
}) {
	const days = useRange()
	const result = series && change(series, days)
	return (
		<Link
			to={`${to}?days=${days}`}
			prefetch="intent"
			className="min-w-0 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 transition-colors hover:bg-white/[0.08] sm:p-5"
		>
			<span className="block text-sm text-gray-400">{label}</span>
			<span className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
				<span className="text-3xl font-bold text-white">
					{result ? count(average ? result.now / days : result.now) : "–"}
				</span>
				{result?.percent != null && (
					<span
						className={`text-xs font-semibold tabular-nums ${
							result.percent > 0
								? "text-emerald-300"
								: result.percent < 0
									? "text-red-300"
									: "text-gray-400"
						}`}
					>
						{result.percent > 0 ? "↑ " : result.percent < 0 ? "↓ " : ""}
						{Math.abs(result.percent).toLocaleString("en-US")}%
					</span>
				)}
			</span>
		</Link>
	)
}

export const memberName = (member: { id: string; handle: string | null }) =>
	member.handle ?? `No handle (${member.id.slice(0, 8)})`

export function MemberLink({ member }: { member: { id: string; handle: string | null } }) {
	return (
		<Link
			to={`/admin/members/${member.id}`}
			prefetch="intent"
			className={`font-semibold hover:text-amber-300 ${member.handle ? "text-white" : "text-gray-400"}`}
		>
			{memberName(member)}
		</Link>
	)
}

export const Unread = ({ what }: { what: string }) => (
	<p className="text-gray-400">{what} couldn't be read. Try again in a minute.</p>
)

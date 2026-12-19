// Admin, Daily activity: visits to the site, who was active each day, what they saved, and when they rate.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { Fragment, useState } from "react"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import { adminData, memberIds, memberRow, ratingHours } from "~/server/admin/read.server"
import { siteVisits } from "~/server/admin/visits.server"
import { BarList, COLOR, DayChart, Legend, type Line, heat } from "~/ui/admin/charts"
import { rangeOf, savedText } from "~/ui/admin/days"
import { Head, LINE, MemberLink, Panel, TWO, Unread, useRange } from "~/ui/admin/parts"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const data = await adminData()
	const days = rangeOf(new URL(request.url).searchParams)
	const [hours, visits] = await Promise.all([
		ratingHours().catch((): Record<string, number> | null => null),
		siteVisits(data.today, days),
	])
	const { returning, first, back, ratings, watches, want, favorites, skips } = data.series
	const { ratings_import, watches_import } = data.series
	const saved = (id: string) => data.saves.get(id)?.byDay.get(data.today)
	const total = (id: string) => Object.values(saved(id) ?? {}).reduce((a, b) => a + b, 0)
	return json(
		{
			today: data.today,
			who: { returning, first, back },
			saved: { ratings, watches, want, favorites, skips, ratings_import, watches_import },
			hours,
			visits,
			now: memberIds(data)
				.filter(saved)
				.sort((a, b) => total(b) - total(a))
				.map((id) => ({ member: memberRow(data, id), saved: saved(id) ?? {} })),
		},
		{ headers },
	)
}

const COUNTS = [
	{ key: "visitors", label: "Visitors" },
	{ key: "visits", label: "Visits" },
	{ key: "views", label: "Page views" },
] as const

function SiteVisits() {
	const { visits, today } = useLoaderData<typeof loader>()
	const days = useRange()
	const [picked, setPicked] = useState<string>("visitors")
	if (visits === undefined) return null
	if (!visits)
		return (
			<Panel title="Visits to the site">
				<Unread what="Visits" />
			</Panel>
		)
	const kind = COUNTS.find((k) => k.key === picked) ?? COUNTS[0]
	const values = visits[kind.key].slice(-days)
	return (
		<>
			<Panel
				title="Visits to the site"
				aside={
					<SegmentedTabs
						label="Count"
						value={kind.key}
						onChange={setPicked}
						tabs={COUNTS.map(({ key, label }) => ({ key, label }))}
					/>
				}
			>
				{values.length ? (
					<DayChart
						kind="columns"
						lines={[{ label: kind.label, color: COLOR.blue, values }]}
						today={today}
					/>
				) : (
					<p className="text-gray-400">No visits yet.</p>
				)}
			</Panel>
			{visits.sources.length > 0 && (
				<Panel title="Where visits come from">
					<BarList rows={visits.sources} />
				</Panel>
			)}
		</>
	)
}

const KINDS = [
	{ key: "ratings", label: "Ratings", imported: "ratings_import" },
	{ key: "watches", label: "Watches", imported: "watches_import" },
	{ key: "want", label: "Want to See" },
	{ key: "favorites", label: "Favorites" },
	{ key: "skips", label: "Skips" },
] as const

function Saved() {
	const { saved, today } = useLoaderData<typeof loader>()
	const days = useRange()
	const [picked, setPicked] = useState<string>("ratings")
	const kind = KINDS.find((k) => k.key === picked) ?? KINDS[0]
	const lines: Line[] = [
		{ label: "By hand", color: COLOR.blue, values: saved[kind.key].slice(-days) },
	]
	if ("imported" in kind)
		lines.push({
			label: "Imported or in bulk",
			color: COLOR.gray,
			values: saved[kind.imported].slice(-days),
		})
	return (
		<Panel
			title="What members saved"
			aside={
				<SegmentedTabs
					label="Kind"
					value={kind.key}
					onChange={setPicked}
					tabs={KINDS.map(({ key, label }) => ({ key, label }))}
				/>
			}
		>
			<DayChart kind="columns" lines={lines} today={today} />
			{lines.length > 1 && (
				<div className="mt-3">
					<Legend lines={lines} />
				</div>
			)}
		</Panel>
	)
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
function Hours({ hours }: { hours: Record<string, number> }) {
	const max = Math.max(1, ...Object.values(hours))
	return (
		<div className="grid grid-cols-[32px_repeat(24,minmax(0,1fr))] gap-0.5 text-[11px] text-gray-400">
			{WEEK.map((name) => (
				<Fragment key={name}>
					<span className="leading-5">{name}</span>
					{HOURS.map((hour) => {
						const n = hours[`${name}-${hour}`] ?? 0
						return (
							<span
								key={hour}
								title={`${name} ${hour}:00, ${n} ${n === 1 ? "rating" : "ratings"}`}
								className="h-5 rounded-sm"
								style={{ background: heat(Math.sqrt(n / max)) }}
							/>
						)
					})}
				</Fragment>
			))}
			<span />
			{HOURS.map((hour) => (
				<span key={hour} className="text-center">
					{hour % 6 === 0 && hour}
				</span>
			))}
		</div>
	)
}

export default function AdminActivity() {
	const { today, who, hours, now } = useLoaderData<typeof loader>()
	const days = useRange()
	const lines: Line[] = [
		{ label: "Returning", color: COLOR.blue, values: who.returning.slice(-days) },
		{ label: "First save", color: COLOR.orange, values: who.first.slice(-days) },
		{ label: "Back after 30 days", color: COLOR.teal, values: who.back.slice(-days) },
	]
	return (
		<>
			<Head title="Daily activity" />
			<Panel title="Active members" aside={<Legend lines={lines} />}>
				<DayChart kind="columns" lines={lines} today={today} height={240} />
			</Panel>
			<Saved />
			<div className={TWO}>
				<Panel title={now.length ? `Active today (${now.length})` : "Active today"}>
					{now.length ? (
						<ul className="max-h-96 overflow-y-auto text-sm">
							{now.map(({ member, saved }) => (
								<li
									key={member.id}
									className={`${LINE} flex flex-wrap items-baseline gap-x-3 py-2.5`}
								>
									<MemberLink member={member} />
									<span className="ml-auto text-right text-gray-300">{savedText(saved)}</span>
								</li>
							))}
						</ul>
					) : (
						<p className="text-gray-400">Nobody yet.</p>
					)}
				</Panel>
				<Panel title="When members rate">
					{hours ? <Hours hours={hours} /> : <Unread what="The hours" />}
				</Panel>
			</div>
			<SiteVisits />
		</>
	)
}

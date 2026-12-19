// Admin, Product: the titles members rate, want and skip, searches, the most opened pages and imports.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { Link, useLoaderData } from "@remix-run/react"
import { useState } from "react"
import { type TopKind, product } from "~/server/admin/areas.server"
import { requireOwner, adminHeaders as headers } from "~/server/admin/owner.server"
import { dayOf } from "~/server/admin/read.server"
import { topPages } from "~/server/admin/visits.server"
import { BarList, COLOR, DayChart, Legend } from "~/ui/admin/charts"
import { RefreshTitle } from "~/ui/admin/controls"
import { importName, rangeOf } from "~/ui/admin/days"
import { Head, Panel, TWO, Unread, useRange } from "~/ui/admin/parts"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { titlePath } from "~/utils/helpers"
import { tmdbImageUrl } from "~/utils/tmdb-image"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const today = dayOf(Date.now())
	const days = rangeOf(new URL(request.url).searchParams)
	const [data, pages] = await Promise.all([product(today, days), topPages(today, days)])
	return json({ today, ...data, pages }, { headers })
}

const KINDS: { key: TopKind; label: string }[] = [
	{ key: "rated", label: "Rated" },
	{ key: "wanted", label: "Wanted" },
	{ key: "skipped", label: "Skipped" },
]

function TopTitles() {
	const { top } = useLoaderData<typeof loader>()
	const [picked, setPicked] = useState<string>("rated")
	const kind = KINDS.find((k) => k.key === picked) ?? KINDS[0]
	const titles = top[kind.key]
	return (
		<Panel
			title="Top titles"
			aside={<SegmentedTabs label="Kind" value={kind.key} onChange={setPicked} tabs={KINDS} />}
		>
			{!titles && <Unread what="Titles" />}
			{titles?.length === 0 && <p className="text-gray-400">None yet.</p>}
			<ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
				{titles?.map((t) => (
					<li key={`${t.type}:${t.id}`} className="min-w-0 text-sm">
						<Link to={titlePath(t.type, t.id, t.title)}>
							{t.poster ? (
								<img
									src={tmdbImageUrl(t.poster, "w185")}
									alt=""
									loading="lazy"
									className="aspect-[2/3] w-full rounded-lg bg-gray-800 object-cover"
								/>
							) : (
								<span className="block aspect-[2/3] w-full rounded-lg bg-gray-800" />
							)}
							<span className="mt-1.5 block truncate text-white">{t.title}</span>
						</Link>
						<span className="text-xs text-gray-400">
							{t.members} {t.members === 1 ? "member" : "members"}
						</span>
					</li>
				))}
			</ul>
		</Panel>
	)
}

const ENDS = [
	{ label: "Finished", color: COLOR.blue },
	{ label: "Stopped at the preview", color: COLOR.orange },
]
function Imports() {
	const { imports } = useLoaderData<typeof loader>()
	if (!imports) return <Unread what="Imports" />
	const max = Math.max(1, ...imports.map((i) => i.finished + i.stopped))
	return (
		<>
			<ul className="mb-4 flex flex-col gap-2.5 text-sm">
				{imports.map((i) => (
					<li
						key={i.source}
						className="grid grid-cols-[110px_minmax(0,1fr)_60px] items-center gap-3"
					>
						<span className="truncate text-gray-300">{importName(i.source)}</span>
						<span className="flex h-3 gap-0.5">
							{[i.finished, i.stopped].map(
								(n, k) =>
									n > 0 && (
										<span
											key={ENDS[k].label}
											className="rounded-sm"
											style={{ width: `${(n / max) * 100}%`, background: ENDS[k].color }}
										/>
									),
							)}
						</span>
						<span className="text-right tabular-nums text-white">
							{i.finished} of {i.finished + i.stopped}
						</span>
					</li>
				))}
			</ul>
			<Legend lines={ENDS} />
		</>
	)
}

export default function AdminProduct() {
	const { today, searches, pages } = useLoaderData<typeof loader>()
	const days = useRange()
	return (
		<>
			<Head title="Product" />
			<TopTitles />
			<Panel title="Searches">
				{searches ? (
					<DayChart
						kind="columns"
						today={today}
						lines={[{ label: "Searches", color: COLOR.blue, values: searches.slice(-days) }]}
					/>
				) : (
					<Unread what="Searches" />
				)}
			</Panel>
			<Panel title="Refresh a title">
				<RefreshTitle />
			</Panel>
			<div className={TWO}>
				<Panel title="All imports">
					<Imports />
				</Panel>
				{pages !== undefined && (
					<Panel title="Most visited pages">
						{pages ? <BarList rows={pages} /> : <Unread what="Pages" />}
					</Panel>
				)}
			</div>
		</>
	)
}

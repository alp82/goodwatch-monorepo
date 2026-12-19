// Admin, Members: everyone with an account, to search, filter, sort and export.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useState } from "react"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import { type MemberRow, adminData, memberIds, memberRow } from "~/server/admin/read.server"
import { BarList, Spark } from "~/ui/admin/charts"
import { ago, count } from "~/ui/admin/days"
import { Head, MemberLink, Panel, memberName } from "~/ui/admin/parts"
import { Segmented } from "~/ui/selection/Segmented"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const data = await adminData()
	return json(
		{ today: data.today, members: memberIds(data).map((id) => memberRow(data, id)) },
		{ headers },
	)
}

type Sort = "seen" | "joined" | "ratings" | "watches"
const PAGE = 50
const GROUPS: { key: string; label: string; has: (m: MemberRow, today: number) => boolean }[] = [
	{ key: "all", label: "All", has: () => true },
	{ key: "new", label: "New", has: (m, today) => m.joined !== null && today - m.joined < 14 },
	{ key: "active", label: "Active", has: (m, today) => m.seen !== null && today - m.seen < 7 },
	{ key: "quiet", label: "Gone quiet", has: (m, today) => m.seen !== null && today - m.seen >= 30 },
	{ key: "never", label: "Never rated", has: (m) => m.ratings === 0 },
]

function download(members: MemberRow[]) {
	const date = (day: number | null) =>
		day === null ? "" : new Date(day * 86_400_000).toISOString().slice(0, 10)
	const rows = [
		["id", "handle", "joined", "last_active", "ratings", "watches", "country"],
		...members.map((m) => [
			m.id,
			m.handle ?? "",
			date(m.joined),
			date(m.seen),
			m.ratings,
			m.watches,
			m.country ?? "",
		]),
	]
	const url = URL.createObjectURL(
		new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }),
	)
	const link = document.createElement("a")
	link.href = url
	link.download = "goodwatch-members.csv"
	link.click()
	URL.revokeObjectURL(url)
}

export default function AdminMembers() {
	const { today, members } = useLoaderData<typeof loader>()
	const [search, setSearch] = useState("")
	const [group, setGroup] = useState("all")
	const [sort, setSort] = useState<Sort>("seen")
	const [shown, setShown] = useState(PAGE)
	const text = search.trim().toLowerCase()
	const { has } = GROUPS.find((g) => g.key === group) ?? GROUPS[0]
	const list = members
		.filter((m) => has(m, today) && (!text || m.handle?.includes(text) || m.id.startsWith(text)))
		.sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || memberName(a).localeCompare(memberName(b)))
	const byCountry = new Map<string, number>()
	for (const { country } of members)
		if (country) byCountry.set(country, (byCountry.get(country) ?? 0) + 1)
	const countries = [...byCountry].sort((x, y) => y[1] - x[1]).slice(0, 10)
	const region = new Intl.DisplayNames("en", { type: "region" })
	const head = (key: Sort, label: string, className = "") => (
		<th
			aria-sort={sort === key ? "descending" : undefined}
			className={`pr-3 pb-2 font-medium ${className}`}
		>
			<button
				type="button"
				onClick={() => setSort(key)}
				className={`cursor-pointer ${sort === key ? "text-white" : "hover:text-white"}`}
			>
				{label}
				{sort === key && " ↓"}
			</button>
		</th>
	)
	return (
		<>
			<Head title="Members" range={false} />
			<Panel
				title={`${count(list.length)} ${list.length === 1 ? "member" : "members"}`}
				aside={
					<button
						type="button"
						onClick={() => download(list)}
						className="h-9 cursor-pointer rounded-full bg-white/10 px-3.5 text-sm font-semibold text-gray-100 transition-colors hover:bg-white/20"
					>
						Export CSV
					</button>
				}
			>
				<div className="mb-4 flex flex-wrap items-center gap-3">
					<input
						type="search"
						aria-label="Find a member"
						placeholder="Find a member"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						className="h-10 w-full rounded-full bg-white/5 px-4 text-sm text-white ring-1 ring-white/15 sm:w-56"
					/>
					<Segmented
						label="Show"
						size="sm"
						value={group}
						onChange={(key) => {
							setGroup(key)
							setShown(PAGE)
						}}
						options={GROUPS.map(({ key, label, has: inGroup }) => ({
							key,
							label,
							count: members.filter((m) => inGroup(m, today)).length,
						}))}
					/>
				</div>
				{list.length === 0 && <p className="text-gray-400">No member matches.</p>}
				{list.length > 0 && (
					<table className="w-full text-left text-sm">
						<thead className="text-xs text-gray-400">
							<tr>
								<th className="pb-2 font-medium">Member</th>
								{head("seen", "Last active")}
								<th className="pb-2 font-medium max-md:hidden">Last 4 weeks</th>
								{head("joined", "Joined", "max-sm:hidden")}
								{head("ratings", "Ratings", "text-right")}
								{head("watches", "Watches", "text-right max-sm:hidden")}
								<th className="pb-2 pl-3 font-medium max-md:hidden">Country</th>
							</tr>
						</thead>
						<tbody className="text-gray-300">
							{list.slice(0, shown).map((m) => (
								<tr key={m.id} className="border-t border-white/10 hover:bg-white/[0.04]">
									<td className="w-1/2 max-w-0 truncate py-2.5 pr-3 sm:w-1/4">
										<MemberLink member={m} />
									</td>
									<td className="py-2.5 pr-3 whitespace-nowrap">
										{m.seen === null ? "–" : ago(m.seen, today)}
									</td>
									<td className="py-1 pr-3 max-md:hidden">
										<Spark values={m.recent} />
									</td>
									<td className="py-2.5 pr-3 whitespace-nowrap max-sm:hidden">
										{m.joined === null ? "–" : ago(m.joined, today)}
									</td>
									<td className="py-2.5 pr-3 text-right tabular-nums text-white">
										{count(m.ratings)}
									</td>
									<td className="py-2.5 pr-3 text-right tabular-nums text-white max-sm:hidden">
										{count(m.watches)}
									</td>
									<td className="py-2.5 pl-3 max-md:hidden">{m.country ?? "–"}</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
				{list.length > shown && (
					<button
						type="button"
						onClick={() => setShown(shown + 200)}
						className="mt-3 cursor-pointer text-sm font-semibold text-amber-300"
					>
						Show more
					</button>
				)}
			</Panel>
			<Panel title="Countries">
				<BarList
					rows={countries.map(([code, n]): [string, number] => [region.of(code) ?? code, n])}
				/>
			</Panel>
		</>
	)
}

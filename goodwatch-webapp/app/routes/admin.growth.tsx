// Admin, Growth: sign-ups, first saves, how many titles members rate, and who comes back week after week.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { type Cohort, ratingSteps } from "~/server/admin/member-days"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import { adminData } from "~/server/admin/read.server"
import { BarList, COLOR, DayChart, heat } from "~/ui/admin/charts"
import { shortDay } from "~/ui/admin/days"
import { Head, Panel, TWO, Unread, useRange } from "~/ui/admin/parts"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const { today, series, cohorts, saves: all, accounts } = await adminData()
	// Saves outlive a deleted account; the steps compare with the accounts there are now.
	const saves = accounts ? new Map([...all].filter(([id]) => accounts.has(id))) : all
	return json(
		{
			today,
			signups: accounts && series.signups,
			members: accounts && series.members,
			first: series.first,
			ever: series.ever,
			cohorts,
			steps: ratingSteps(saves),
			accounts: accounts?.size ?? null,
			saved: saves.size,
		},
		{ headers },
	)
}

function Cohorts({ cohorts }: { cohorts: Cohort[] }) {
	return (
		<div className="overflow-x-auto">
			<table className="w-full min-w-[560px] table-fixed border-separate border-spacing-0.5 text-center text-xs tabular-nums">
				<thead className="text-gray-400">
					<tr>
						<th className="w-20 text-left font-medium">Week of</th>
						<th className="font-medium">New</th>
						{cohorts[0].back.map((_, week) => (
							// oxlint-disable-next-line react/no-array-index-key -- the week's number is its identity
							<th key={week} className="font-medium">
								+{week + 1}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{cohorts.map((cohort) => (
						<tr key={cohort.start}>
							<th className="pr-3 text-left font-normal whitespace-nowrap text-gray-300">
								{shortDay(cohort.start)}
							</th>
							<td className="text-white">{cohort.size}</td>
							{cohort.back.map((n, week) => (
								<td
									// oxlint-disable-next-line react/no-array-index-key -- the week's number is its identity
									key={week}
									className="h-7 rounded-sm text-white"
									style={{ background: n === null ? undefined : heat(n / (cohort.size || 1)) }}
								>
									{n || ""}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}

export default function AdminGrowth() {
	const data = useLoaderData<typeof loader>()
	const days = useRange()
	const chart = (kind: "columns" | "lines", label: string, values: number[], height = 220) => (
		<DayChart
			kind={kind}
			height={height}
			today={data.today}
			lines={[{ label, color: COLOR.blue, values: values.slice(-days) }]}
		/>
	)
	return (
		<>
			<Head title="Growth" />
			<Panel title="Sign-ups">
				{data.signups ? chart("columns", "Sign-ups", data.signups) : <Unread what="Sign-ups" />}
			</Panel>
			<div className={TWO}>
				<Panel title="First save">{chart("columns", "First save", data.first, 180)}</Panel>
				<Panel title="How far members get">
					<BarList
						of={data.accounts ?? data.saved}
						rows={[
							...(data.accounts === null ? [] : [["Signed up", data.accounts] as [string, number]]),
							["Saved something", data.saved],
							...data.steps.map(([least, n]): [string, number] => [
								least === 1 ? "Rated a title" : `Rated ${least}`,
								n,
							]),
						]}
					/>
				</Panel>
			</div>
			<Panel title="Members who came back, by week of their first save">
				<Cohorts cohorts={data.cohorts} />
			</Panel>
			<div className={TWO}>
				<Panel title="Members">
					{data.members ? chart("lines", "Members", data.members, 180) : <Unread what="Sign-ups" />}
				</Panel>
				<Panel title="Members who ever saved something">
					{chart("lines", "Members", data.ever, 180)}
				</Panel>
			</div>
		</>
	)
}

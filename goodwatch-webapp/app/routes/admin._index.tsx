// Admin, Overview: the headline numbers, active members, open feedback and the newest members.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { HELD_ACTIONS, REPORTED_ACTIONS, STAFF_LABELS } from "~/domain/talk"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import {
	type FeedbackRow,
	adminData,
	memberIds,
	memberRow,
	openFeedback,
} from "~/server/admin/read.server"
import { COLOR, DayChart, Legend, type Line } from "~/ui/admin/charts"
import { Act, Reply } from "~/ui/admin/controls"
import { ago } from "~/ui/admin/days"
import { Head, LINE, MemberLink, Panel, TWO, Tile, Unread, useRange } from "~/ui/admin/parts"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const data = await adminData()
	const feedback = await openFeedback(data.profiles).catch((): FeedbackRow[] | null => null)
	const { signups, active, wau, mau, ratings, watches } = data.series
	return json(
		{
			today: data.today,
			series: { signups: data.accounts ? signups : null, active, wau, mau, ratings, watches },
			feedback,
			newest: data.accounts
				? memberIds(data)
						.map((id) => memberRow(data, id))
						.sort((a, b) => (b.joined ?? 0) - (a.joined ?? 0))
						.slice(0, 8)
				: null,
		},
		{ headers },
	)
}

const KIND: Record<string, string> = {
	bug: "Bug",
	idea: "Idea",
	data: "Data",
	contact: "Contact",
	talk: "Reported post",
}

function Decide({ row }: { row: FeedbackRow }) {
	if (row.kind === "talk")
		return (row.held ? HELD_ACTIONS : REPORTED_ACTIONS).map((action) => (
			<Act
				key={action}
				label={STAFF_LABELS[action]}
				ask={action === "block" ? "Block them for 7 days?" : undefined}
				fields={{ intent: "talk", id: row.id, action }}
			/>
		))
	return (
		<>
			<Act label="Done" fields={{ intent: "status", id: row.id, status: "done" }} />
			<Act label="Won't fix" fields={{ intent: "status", id: row.id, status: "wont_fix" }} />
			{row.canReply && <Reply id={row.id} />}
		</>
	)
}

function Feedback({ rows, today }: { rows: FeedbackRow[]; today: number }) {
	if (!rows.length) return <p className="text-gray-400">No open feedback.</p>
	return (
		<ul className="max-h-[36rem] overflow-y-auto text-sm">
			{rows.map((row) => (
				<li key={row.id} className={`${LINE} py-4`}>
					<p className="mb-1 flex flex-wrap gap-x-3 text-xs text-gray-400">
						<span>{KIND[row.kind] ?? row.kind}</span>
						{row.member && <MemberLink member={row.member} />}
						{row.page && (
							<a href={row.page} className="font-semibold text-amber-300">
								Open page
							</a>
						)}
						{row.screenshot && (
							<a
								href={`/api/feedback/${encodeURIComponent(row.id)}/screenshot`}
								className="font-semibold text-amber-300"
							>
								Screenshot
							</a>
						)}
						<span className="ml-auto">{ago(row.at, today)}</span>
					</p>
					<p className="whitespace-pre-line break-words text-gray-200">{row.message}</p>
					<div className="mt-3 flex flex-wrap gap-2">
						<Decide row={row} />
					</div>
				</li>
			))}
		</ul>
	)
}

export default function AdminOverview() {
	const { today, series, feedback, newest } = useLoaderData<typeof loader>()
	const days = useRange()
	const lines: Line[] = [
		{ label: "30 days", color: COLOR.teal, values: series.mau.slice(-days) },
		{ label: "7 days", color: COLOR.orange, values: series.wau.slice(-days) },
		{ label: "One day", color: COLOR.blue, values: series.active.slice(-days) },
	]
	return (
		<>
			<Head title="Overview" />
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				<Tile label="Sign-ups" series={series.signups} to="/admin/growth" />
				<Tile label="Active a day" series={series.active} to="/admin/activity" average />
				<Tile label="Ratings" series={series.ratings} to="/admin/activity" />
				<Tile label="Watches" series={series.watches} to="/admin/activity" />
			</div>
			<Panel title="Active members" aside={<Legend lines={lines} />}>
				<DayChart kind="lines" lines={lines} today={today} height={260} />
			</Panel>
			<div className={TWO}>
				<Panel title={feedback?.length ? `Open feedback (${feedback.length})` : "Open feedback"}>
					{feedback ? <Feedback rows={feedback} today={today} /> : <Unread what="Feedback" />}
				</Panel>
				<Panel title="New members">
					{newest ? (
						<ul className="text-sm">
							{newest.map((member) => (
								<li key={member.id} className={`${LINE} flex items-center gap-3 py-2.5`}>
									<span className="min-w-0 flex-1 truncate">
										<MemberLink member={member} />
									</span>
									<span className="text-gray-300">
										{member.ratings} {member.ratings === 1 ? "rating" : "ratings"}
									</span>
									<span className="w-20 text-right text-gray-400">
										{member.joined && ago(member.joined, today)}
									</span>
								</li>
							))}
						</ul>
					) : (
						<Unread what="Sign-ups" />
					)}
				</Panel>
			</div>
		</>
	)
}

// Admin, System: scheduled jobs, what AI search costs, and the state of the database, backups and search.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { Link, useLoaderData } from "@remix-run/react"
import { useState } from "react"
import { system } from "~/server/admin/areas.server"
import { canUndo } from "~/server/admin/controls"
import { adminLog } from "~/server/admin/controls.server"
import type { Job } from "~/server/admin/jobs"
import { requireOwner, adminHeaders as headers } from "~/server/admin/owner.server"
import { dayOf } from "~/server/admin/read.server"
import { COLOR, DayChart } from "~/ui/admin/charts"
import { Act } from "~/ui/admin/controls"
import { clock, shortDay } from "~/ui/admin/days"
import { Facts, Head, LINE, Panel, TWO, Unread, useRange } from "~/ui/admin/parts"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const today = dayOf(Date.now())
	const [data, log] = await Promise.all([
		system(today),
		adminLog().catch((error) => {
			console.error("Admin: the log couldn't be read:", error)
			return null
		}),
	])
	return json(
		{
			today,
			...data,
			log:
				log?.map((line) => ({
					id: line.id,
					action: line.action,
					target: line.target,
					state: line.state,
					at: line.created_at,
					undone: line.undone_at !== null,
					canUndo: canUndo(line),
				})) ?? null,
		},
		{ headers },
	)
}

const windmill = (page: string) => `https://windmill.goodwatch.app/${page}?workspace=goodwatch`

const STATE: Record<Job["state"], [string, string]> = {
	failing: ["Failing", "text-red-300"],
	earlier: ["Failed earlier", "text-gray-300"],
	ok: ["OK", "text-gray-300"],
	unknown: ["No result", "text-sky-300"],
}

function Jobs({ list }: { list: Job[] }) {
	const [all, setAll] = useState(false)
	const failing = list.filter((j) => j.state === "failing")
	const shown = all ? list : failing
	return (
		<>
			{!shown.length && <p className="text-gray-400">No job is failing.</p>}
			{shown.length > 0 && (
				<table className="w-full text-left text-sm">
					<thead className="text-xs text-gray-400">
						<tr>
							<th className="pb-2 font-medium">Job</th>
							<th className="pb-2 font-medium">State</th>
							<th className="pb-2 font-medium max-sm:hidden">Last run</th>
							<th className="pb-2 font-medium max-sm:hidden">Next run</th>
						</tr>
					</thead>
					<tbody className="text-gray-300">
						{shown.map((job) => (
							<tr key={job.path} className="border-t border-white/10">
								<td className="py-2 pr-3 break-all text-white">
									{job.run ? (
										<a
											href={windmill(`run/${job.run}`)}
											target="_blank"
											rel="noreferrer"
											className="underline decoration-white/25 underline-offset-4 hover:text-amber-300"
										>
											{job.path.replace(/^f\//, "")}
										</a>
									) : (
										job.path.replace(/^f\//, "")
									)}
								</td>
								<td className={`py-2 pr-3 ${STATE[job.state][1]}`}>
									{STATE[job.state][0]}
									{job.failures > 1 && `, ${job.failures} in a row`}
								</td>
								<td className="py-2 pr-3 whitespace-nowrap max-sm:hidden">
									{job.ran ? clock(job.ran) : "–"}
								</td>
								<td className="py-2 whitespace-nowrap max-sm:hidden">
									{job.next ? clock(job.next) : "–"}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			<button
				type="button"
				onClick={() => setAll(!all)}
				className="mt-3 cursor-pointer text-sm font-semibold text-amber-300"
			>
				{all ? "Show failing jobs" : `Show all ${list.length} jobs`}
			</button>
		</>
	)
}

const DID: Record<string, string> = {
	"status:new": "Opened feedback again",
	"status:in_progress": "Started on feedback",
	"status:done": "Marked feedback done",
	"status:wont_fix": "Closed feedback without a fix",
	"status:duplicate": "Closed feedback as a duplicate",
	reply: "Replied to feedback",
	"talk:keep": "Kept a reported post",
	"talk:cover": "Covered a reported post",
	"talk:hide": "Hid a reported post",
	"talk:block": "Hid a post and blocked its author",
	"talk:release": "Released a held post",
	photo: "Removed a photo",
	"mail:confirmation": "Sent a confirmation email",
	"mail:password": "Sent a password email",
	refresh: "Refreshed a title",
}
function Log() {
	const { log } = useLoaderData<typeof loader>()
	if (!log) return <Unread what="The log" />
	if (!log.length) return <p className="text-gray-400">Nothing yet.</p>
	return (
		<ul className="max-h-96 overflow-y-auto text-sm">
			{log.map((line) => {
				const [kind] = line.action.split(":")
				const name = DID[line.action] ?? line.action
				const href =
					kind === "photo" || kind === "mail"
						? `/admin/members/${line.target}`
						: kind === "refresh"
							? `/${line.target.replace(":", "/")}`
							: null
				return (
					<li key={line.id} className={`${LINE} flex min-h-13 flex-wrap items-center gap-x-4 py-2`}>
						<span className="min-w-0 flex-1 text-white">
							{href ? (
								<Link
									to={href}
									className="underline decoration-white/25 underline-offset-4 hover:text-amber-300"
								>
									{name}
								</Link>
							) : (
								name
							)}
						</span>
						{line.state !== "done" && (
							<span className="text-red-300">
								{line.state === "failed" ? "Didn't work" : "Not finished"}
							</span>
						)}
						{line.undone && <span className="text-gray-400">Undone</span>}
						<span className="text-gray-400">{clock(line.at)}</span>
						{line.canUndo && <Act label="Undo" fields={{ intent: "undo", line: line.id }} />}
					</li>
				)
			})}
		</ul>
	)
}

const percent = (share: number) => `${Math.round(share * 100)}%`
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`

export default function AdminSystem() {
	const { today, jobs, spend, crate, backup, speed } = useLoaderData<typeof loader>()
	const days = useRange()
	const failing = jobs?.list.filter((j) => j.state === "failing").length
	return (
		<>
			<Head title="System" />
			<Panel
				title={failing ? `Failing jobs (${failing})` : "Jobs"}
				aside={
					<a
						href={windmill("schedules")}
						target="_blank"
						rel="noreferrer"
						className="text-sm font-semibold text-amber-300"
					>
						Open Windmill
					</a>
				}
			>
				{jobs ? <Jobs list={jobs.list} /> : <Unread what="Jobs" />}
			</Panel>
			<Panel
				title="AI spending on search"
				aside={<span className="text-sm text-gray-400">Cents a day</span>}
			>
				{spend ? (
					<>
						<p className="mb-4 text-white">
							<span className="text-3xl font-bold">${spend.dollars.toFixed(2)}</span>{" "}
							<span className="text-sm text-gray-400">
								of ${spend.cap.toFixed(2)} since {shortDay(spend.since)}
							</span>
						</p>
						<DayChart
							kind="columns"
							height={180}
							today={today}
							lines={[{ label: "Cents", color: COLOR.blue, values: spend.cents.slice(-days) }]}
						/>
					</>
				) : (
					<Unread what="Spending" />
				)}
			</Panel>
			<div className={TWO}>
				<Panel title="Database">
					{crate ? (
						<table className="w-full text-left text-sm">
							<thead className="text-xs text-gray-400">
								<tr>
									<th className="pb-2 font-medium">Server</th>
									<th className="pb-2 text-right font-medium">Memory</th>
									<th className="pb-2 text-right font-medium">Disk</th>
								</tr>
							</thead>
							<tbody className="tabular-nums text-white">
								{crate.nodes.map((node) => (
									<tr key={node.name} className={LINE}>
										<td className="py-2">{node.name}</td>
										<td className="py-2 text-right">{percent(node.heap)}</td>
										<td className="py-2 text-right">{percent(node.disk)}</td>
									</tr>
								))}
							</tbody>
						</table>
					) : (
						<Unread what="The database" />
					)}
				</Panel>
				<Panel title="Health">
					<Facts
						rows={[
							["Unhealthy tables", crate ? String(crate.unhealthy) : "–"],
							[
								"Last database backup",
								backup
									? backup.state === "SUCCESS"
										? clock(backup.at)
										: `Failed, ${clock(backup.at)}`
									: "–",
							],
							["Search, typical answer", speed ? seconds(speed.mid) : "–"],
							["Search, slowest 5%", speed ? `over ${seconds(speed.slow)}` : "–"],
							["Jobs checked", jobs ? clock(jobs.at) : "–"],
						]}
					/>
				</Panel>
			</div>
			<Panel title="What you did">
				<Log />
			</Panel>
		</>
	)
}

// Admin, one member: what they saved day by day, when they joined and last came, and their imports.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { Link, useLoaderData } from "@remix-run/react"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"
import {
	type MemberImport,
	adminData,
	memberIds,
	memberImports,
	memberRow,
} from "~/server/admin/read.server"
import { avatarVersion } from "~/server/profile/avatar.server"
import { heat } from "~/ui/admin/charts"
import { Act } from "~/ui/admin/controls"
import { ago, count, importName, longDay, savedText } from "~/ui/admin/days"
import { LINE, Panel, TWO, Unread, memberName } from "~/ui/admin/parts"
import { PageTitle } from "~/ui/heading"

export { pageHeaders as headers } from "~/utils/headers"

const WEEKS = 26

export async function loader({ request, params }: LoaderFunctionArgs) {
	await requireOwner(request)
	const id = params.id ?? ""
	const data = await adminData()
	if (!memberIds(data).includes(id)) throw new Response("Not found", { status: 404, headers })
	const saves = data.saves.get(id)
	return json(
		{
			today: data.today,
			member: memberRow(data, id),
			visited: data.accounts?.get(id)?.visited ?? null,
			totals: saves?.totals ?? { ratings: 0, watches: 0, want: 0, favorites: 0, skips: 0 },
			days: [...(saves?.byDay ?? [])]
				.filter(([day]) => day > data.today - WEEKS * 7)
				.sort((a, b) => b[0] - a[0]),
			lastSave: saves?.last ?? null,
			photo: Boolean(await avatarVersion(id).catch(() => null)),
			imports: await memberImports(id).catch((): MemberImport[] | null => null),
		},
		{ headers },
	)
}

const IMPORT_STATUS: Record<string, string> = {
	preview: "Not confirmed",
	running: "Running",
	done: "Done",
	failed: "Failed",
	undone: "Undone",
}

export default function AdminMember() {
	const { today, member, visited, totals, days, lastSave, imports, photo } =
		useLoaderData<typeof loader>()
	const sums = new Map(
		days.map(([day, saved]) => [day, Object.values(saved).reduce((a, b) => a + b, 0)]),
	)
	const most = Math.max(1, ...sums.values())
	const start = today - WEEKS * 7 + 1
	const blanks = (((start + 3) % 7) + 7) % 7
	const facts = [
		["Joined", member.joined],
		["Last visit", visited],
		["Last save", lastSave],
	] as const
	return (
		<>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<PageTitle className="min-w-0 truncate text-3xl text-white">{memberName(member)}</PageTitle>
				{member.handle && (
					<Link to={`/u/${member.handle}`} className="text-sm font-semibold text-amber-300">
						Open profile
					</Link>
				)}
			</div>
			<Panel title="Saved">
				<dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
					{(
						[
							["Ratings", totals.ratings],
							["Watches", totals.watches],
							["Want to See", totals.want],
							["Favorites", totals.favorites],
							["Skips", totals.skips],
						] as const
					).map(([label, n]) => (
						<div key={label}>
							<dt className="text-sm text-gray-400">{label}</dt>
							<dd className="text-2xl font-bold text-white">{count(n)}</dd>
						</div>
					))}
				</dl>
			</Panel>
			<Panel title={`Last ${WEEKS} weeks`}>
				<div className="grid max-w-xl grid-flow-col grid-rows-7 gap-[3px]">
					{blanks > 0 && <span style={{ gridRow: `span ${blanks}` }} />}
					{Array.from({ length: WEEKS * 7 }, (_, i) => start + i).map((day) => {
						const n = sums.get(day) ?? 0
						return (
							<span
								key={day}
								title={`${longDay(day)}: ${n || "nothing"} saved`}
								className="aspect-square min-w-0 rounded-[3px]"
								style={{ background: heat(Math.sqrt(n / most)) }}
							/>
						)
					})}
				</div>
			</Panel>
			<div className={TWO}>
				<Panel title="Active days">
					{days.length ? (
						<ul className="max-h-96 overflow-y-auto text-sm">
							{days.map(([day, saved]) => (
								<li key={day} className={`${LINE} flex justify-between gap-4 py-2`}>
									<span className="shrink-0 text-gray-300">{ago(day, today)}</span>
									<span className="text-right text-white">{savedText(saved)}</span>
								</li>
							))}
						</ul>
					) : (
						<p className="text-gray-400">Nothing saved in {WEEKS} weeks.</p>
					)}
				</Panel>
				<div className="flex min-w-0 flex-col gap-4">
					<Panel title="Account">
						<dl className="text-sm">
							{facts.map(([label, day]) => (
								<div key={label} className={`${LINE} flex justify-between gap-4 py-2`}>
									<dt className="text-gray-400">{label}</dt>
									<dd className="text-white">{day === null ? "–" : ago(day, today)}</dd>
								</div>
							))}
							<div className={`${LINE} flex justify-between gap-4 py-2`}>
								<dt className="text-gray-400">Country</dt>
								<dd className="text-white">{member.country ?? "–"}</dd>
							</div>
						</dl>
					</Panel>
					<Panel title="Actions">
						<div className="flex flex-wrap gap-2">
							<Act
								label="Send confirmation email"
								fields={{ intent: "mail", kind: "confirmation", member: member.id }}
								ask="Email this member?"
							/>
							<Act
								label="Send password email"
								fields={{ intent: "mail", kind: "password", member: member.id }}
								ask="Email this member?"
							/>
							{photo && (
								<Act
									label="Remove photo"
									fields={{ intent: "photo", member: member.id }}
									ask="Remove it for good?"
								/>
							)}
						</div>
					</Panel>
					<Panel title="Imports">
						{!imports && <Unread what="Imports" />}
						{imports?.length === 0 && <p className="text-gray-400">None.</p>}
						<ul className="text-sm">
							{imports?.map((row) => (
								<li key={row.id} className={`${LINE} flex gap-4 py-2`}>
									<span className="flex-1 text-white">{importName(row.source)}</span>
									<span className="text-gray-300">{IMPORT_STATUS[row.status] ?? row.status}</span>
									<span className="text-gray-400">{ago(row.at, today)}</span>
								</li>
							))}
						</ul>
					</Panel>
				</div>
			</div>
		</>
	)
}

// Admin, Community: reviews, lists, follows and badges per day, YepWatch rooms, Discord and connected AI apps.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useState } from "react"
import { type CommunityKind, community } from "~/server/admin/areas.server"
import { requireOwner, adminHeaders as headers } from "~/server/admin/owner.server"
import { dayOf } from "~/server/admin/read.server"
import { COLOR, DayChart } from "~/ui/admin/charts"
import { count } from "~/ui/admin/days"
import { Facts, Head, Panel, TWO, Unread, useRange } from "~/ui/admin/parts"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	await requireOwner(request)
	const today = dayOf(Date.now())
	return json({ today, ...(await community(today)) }, { headers })
}

const KINDS: { key: CommunityKind; label: string }[] = [
	{ key: "reviews", label: "Reviews" },
	{ key: "comments", label: "Comments" },
	{ key: "lists", label: "Lists" },
	{ key: "follows", label: "Follows" },
	{ key: "badges", label: "Badges" },
	{ key: "aiChanges", label: "Changes by AI apps" },
]

export default function AdminCommunity() {
	const { today, kinds, rooms, discord, apps } = useLoaderData<typeof loader>()
	const days = useRange()
	const [picked, setPicked] = useState<string>("reviews")
	const kind = KINDS.find((k) => k.key === picked) ?? KINDS[0]
	const chart = (label: string, values: number[] | null, height?: number) =>
		values ? (
			<DayChart
				kind="columns"
				height={height}
				today={today}
				lines={[{ label, color: COLOR.blue, values: values.slice(-days) }]}
			/>
		) : (
			<Unread what={label} />
		)
	const n = (value: number | null | undefined) => (value == null ? "–" : count(value))
	return (
		<>
			<Head title="Community" />
			<Panel
				title="New per day"
				aside={<SegmentedTabs label="Kind" value={kind.key} onChange={setPicked} tabs={KINDS} />}
			>
				{chart(kind.label, kinds[kind.key])}
			</Panel>
			<Panel title="YepWatch rooms">{chart("Rooms", rooms, 180)}</Panel>
			<div className={TWO}>
				<Panel title="Discord">
					{discord ? (
						<Facts
							rows={[
								["Members on the server", n(discord.members)],
								["Online now", n(discord.online)],
								["Linked accounts", n(discord.linked)],
								["Servers with the bot", n(discord.servers)],
								["Watch-together sessions", n(discord.together)],
							]}
						/>
					) : (
						<Unread what="Discord" />
					)}
				</Panel>
				<Panel title="AI apps">
					<Facts rows={[["Members with a connected app", n(apps)]]} />
				</Panel>
			</div>
		</>
	)
}

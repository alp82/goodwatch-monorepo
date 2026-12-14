import { Link } from "@remix-run/react"
import { activityDay, type ActivityScope } from "~/domain/activity"
import { tastePath } from "~/domain/member-paths"
import type { ActivityPage } from "~/server/community/activity.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { ReactionControls } from "~/ui/talk/Reactions"
import { SectionHeading } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { PosterImg, ScoreChip } from "~/ui/profile/parts"

type Row = ActivityPage["rows"][number]
export const activityVerbs = {
	rated: "rated",
	review: "reviewed",
	list: "made a share list",
	finished: "finished",
	badge: "reached",
}
function when(at: number, now: number) {
	const minutes = Math.floor((now - at) / 60000)
	if (minutes < 1) return "Just now"
	if (minutes < 60) return minutes + "m ago"
	if (minutes < 1440) return Math.floor(minutes / 60) + "h ago"
	return new Date(at).toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		timeZone: "UTC",
	})
}
function ActivityLine({
	row,
	now,
	scope,
	face,
}: {
	row: Row
	now: number
	scope: ActivityScope
	face: boolean
}) {
	const { kind, items, handle, at } = row
	const profile = tastePath(handle)
	const open = () => captureProductEvent("activity row opened", { kind, scope, place: "community" })
	const burst = kind === "rated" && items.length > 1
	const single = !burst && kind !== "list"
	return (
		<li className="flex gap-3 py-4 motion-safe:animate-fade-in sm:gap-4">
			{face ? (
				<Link to={profile} aria-label={"@" + handle} className="h-fit">
					<ProfileAvatar
						size="sm"
						handle={handle}
						avatar={row.avatar ?? { url: null, color: "amber" }}
					/>
				</Link>
			) : (
				<span className="w-11 shrink-0" />
			)}
			<div className="min-w-0 flex-1">
				<p className="text-[15px] leading-7 text-gray-300">
					<Link className="font-bold text-white hover:underline" to={profile}>
						@{handle}
					</Link>{" "}
					{activityVerbs[kind]}{" "}
					{burst ? (
						<span>{items.length} titles</span>
					) : (
						<Link
							to={row.href ?? items[0].href}
							onClick={open}
							className="font-semibold text-white hover:underline"
							style={{ color: row.color }}
						>
							{row.label ?? items[0].title}
						</Link>
					)}
					<time
						dateTime={new Date(at).toISOString()}
						className="ml-2 whitespace-nowrap text-sm text-gray-500"
					>
						{when(at, now)}
					</time>
				</p>
				{!!items.length && (
					<div className="mt-2 flex items-start gap-3 overflow-x-auto pb-1">
						{items.map((item) => (
							<Link
								key={item.href}
								to={row.href ?? item.href}
								onClick={open}
								aria-label={item.title + (item.score ? " · " + item.score : "")}
								title={item.title}
								className={`relative shrink-0 overflow-hidden rounded-xl ring-inset hover:opacity-90 ${single ? "w-24" : "w-20"}`}
							>
								<PosterImg title={item} width={96} />
								{item.score && (
									<span className="absolute right-2 bottom-2">
										<ScoreChip score={item.score} size="sm" />
									</span>
								)}
							</Link>
						))}
						{kind === "review" && row.href && (
							<Link
								className="mt-1 line-clamp-5 max-w-prose text-sm leading-6 text-gray-300 hover:text-white"
								to={row.href}
								onClick={open}
							>
								{row.review ?? "Spoiler covered"}
							</Link>
						)}
					</div>
				)}
				{(row.target || row.reactions.length > 0) && (
					<div className="mt-2 flex flex-wrap items-center gap-2">
						<ReactionControls target={row.target} reactions={row.reactions} />
					</div>
				)}
			</div>
		</li>
	)
}
export function ActivityRows({ page }: { page: ActivityPage }) {
	const groups = new Map<string, Row[]>()
	for (const row of page.rows) {
		const day = activityDay(row.at, page.now)
		groups.set(day, [...(groups.get(day) ?? []), row])
	}
	if (!groups.size) return <p className="mt-6 text-gray-400">Nothing this week.</p>
	return (
		<>
			{[...groups].map(([day, rows]) => (
				<section key={day} className="mt-6">
					<SectionHeading size="group">{day}</SectionHeading>
					<ul className="divide-y divide-white/[0.06]">
						{rows.map((row, i) => (
							<ActivityLine
								key={row.handle + ":" + row.id}
								row={row}
								scope={page.scope}
								now={page.now}
								face={rows[i - 1]?.handle !== row.handle}
							/>
						))}
					</ul>
				</section>
			))}
		</>
	)
}

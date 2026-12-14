import { Link } from "@remix-run/react"
import { COMMUNITY_PATHS, tastePath } from "~/domain/member-paths"
import type { StartActivity } from "~/server/community/activity.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { activityVerbs } from "~/ui/community/ActivityRows"
import { SectionHeading } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { ScoreChip } from "~/ui/profile/parts"

function elapsed(ms: number) {
	const minutes = Math.floor(ms / 60000)
	if (minutes < 1) return "Just now"
	if (minutes < 60) return minutes + "m ago"
	if (minutes < 1440) return Math.floor(minutes / 60) + "h ago"
	return Math.floor(minutes / 1440) + "d ago"
}

export function MembersThisWeek({ data: { rows, now } }: { data: StartActivity }) {
	if (!rows.length) return null
	return (
		<section
			aria-labelledby="start-members"
			className="mx-auto flex min-h-80 max-w-7xl flex-col justify-center px-4 sm:px-8"
		>
			<div className="flex h-10 items-center justify-between gap-2">
				<SectionHeading id="start-members">Community this week</SectionHeading>
				<Link
					to={COMMUNITY_PATHS.activity}
					aria-label="See all community activity"
					className="py-2 text-sm font-semibold text-amber-300 hover:text-amber-200"
				>
					See all
				</Link>
			</div>
			<ul className="flex flex-col divide-y divide-white/[0.06]">
				{rows.map(({ handle, kind, scope, avatar, at, title, href, score, color }) => (
					<li
						key={handle}
						className="flex min-h-14 items-center gap-3 py-1 text-sm text-gray-300 sm:text-[15px]"
					>
						<Link to={tastePath(handle)} aria-label={"@" + handle}>
							<ProfileAvatar
								size="xs"
								handle={handle}
								avatar={avatar ?? { url: null, color: "amber" }}
							/>
						</Link>
						<div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-1">
							<p className="truncate sm:shrink-0">
								<Link className="font-bold text-white hover:underline" to={tastePath(handle)}>
									@{handle}
								</Link>{" "}
								{activityVerbs[kind]}
							</p>
							<Link
								to={href}
								data-activity-source="pulse"
								data-activity-kind={kind}
								data-activity-handle={handle}
								className="ph-no-capture block truncate font-semibold text-white hover:underline"
								style={{ color }}
								onClick={() =>
									captureProductEvent("activity row opened", { kind, scope, place: "start" })
								}
							>
								{title}
							</Link>
						</div>
						<ScoreChip size="sm" score={score} />
						<time
							dateTime={new Date(at).toISOString()}
							className="w-14 shrink-0 text-right text-xs text-gray-400"
						>
							{elapsed(now - at)}
						</time>
					</li>
				))}
			</ul>
		</section>
	)
}

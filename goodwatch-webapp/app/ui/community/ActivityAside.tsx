import { useAuthHref } from "~/utils/auth-href"
import { Link } from "@remix-run/react"
import { tastePath, COMMUNITY_PATHS } from "~/domain/member-paths"
import type { ActivityPage } from "~/server/community/activity.server"
import type { WeekStats } from "~/server/community/week.server"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { SectionHeading } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { CommunitySignIn } from "./CommunitySignIn"
import { FollowButton } from "./FollowButton"
export function ThisWeek({ week }: { week: WeekStats }) {
	if (!Object.values(week).some(Boolean)) return null
	return (
		<section>
			<SectionHeading size="group">Last 7 days</SectionHeading>
			<dl className="mt-3 flex flex-wrap gap-2">
				{(
					[
						["Members", week.members],
						["Ratings", week.ratings],
						["Shows finished", week.finished],
					] as const
				).map(
					([label, n]) =>
						n && (
							<div
								key={label}
								className="flex flex-1 flex-col-reverse rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
							>
								<dt className="text-xs text-gray-400">{label}</dt>
								<dd className="text-2xl font-black text-white tabular-nums">{n}</dd>
							</div>
						),
				)}
				{(
					[
						["Most watched", week.mostWatched],
						["Most loved", week.mostLoved],
					] as const
				).map(
					([label, t]) =>
						t && (
							<div key={label} className="flex w-full justify-between gap-3 pt-1 text-sm">
								<dt className="shrink-0 text-gray-400">{label}</dt>
								<dd>
									<Link className="font-semibold text-white hover:underline" to={t.href}>
										{t.title}
									</Link>
								</dd>
							</div>
						),
				)}
			</dl>
		</section>
	)
}
export function Suggestions({
	page,
	similar,
	guest,
	onFollow,
}: {
	page: ActivityPage
	similar?: SimilarTasteData
	guest: boolean
	onFollow: () => void
}) {
	const authHref = useAuthHref()
	const matches =
		similar?.matches.filter((m) => m.state === "none" || m.state === "followsYou").slice(0, 5) ?? []
	const publicActors = [...new Map(page.rows.map((r) => [r.handle, r])).values()].slice(0, 5)
	return (
		<section>
			<SectionHeading size="group">People to follow</SectionHeading>
			<div className="mt-3 space-y-4">
				{guest && <CommunitySignIn label="Similar taste" panel />}
				{(guest ? publicActors : matches).map((m) => (
					<div key={m.handle} className="flex items-center gap-3">
						<Link
							to={tastePath(m.handle)}
							className="flex min-w-0 flex-1 items-center gap-3 text-sm hover:underline"
						>
							<ProfileAvatar
								handle={m.handle}
								avatar={m.avatar ?? { url: null, color: "amber" }}
								size="sm"
							/>
							<span className="min-w-0">
								<span className="block truncate font-bold text-white">@{m.handle}</span>
								{"shared" in m && (
									<span className="block text-xs text-gray-400">{m.shared} titles in common</span>
								)}
							</span>
						</Link>
						{guest ? (
							<Link
								to={authHref("sign-in")}
								aria-label={`Follow @${m.handle}`}
								className="flex h-8 shrink-0 items-center rounded-full px-3 text-sm font-bold text-amber-300 ring-1 ring-amber-400/55 ring-inset hover:bg-amber-400/12"
							>
								Follow
							</Link>
						) : (
							<FollowButton
								handle={m.handle}
								state={"state" in m ? m.state : "none"}
								size="sm"
								onChange={(_, count) => {
									if (count !== undefined) onFollow()
								}}
							/>
						)}
					</div>
				))}
				{!guest && !matches.length && (
					<Link className="text-sm font-bold text-amber-300" to={COMMUNITY_PATHS.find}>
						Find members
					</Link>
				)}
			</div>
		</section>
	)
}

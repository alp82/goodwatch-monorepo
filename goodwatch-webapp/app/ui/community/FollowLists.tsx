import { Link, useRevalidator } from "@remix-run/react"
import { tastePath } from "~/domain/member-paths"
import { matchTier } from "~/domain/profile-taste"
import type { loadFollows } from "~/server/community/lists.server"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { matchColor } from "~/ui/profile/match"
import { FollowButton, FollowsYouTag } from "./FollowButton"

const tabs = ["following", "followers", "friends"] as const
const empty = {
	following: "You aren't following anyone yet.",
	followers: "Nobody follows you yet.",
	friends: "When you follow each other, you'll appear here as Friends.",
}

function Match({ percent, shared }: { percent: number; shared: number }) {
	return (
		<span className="flex flex-wrap items-center gap-x-3 text-xs sm:text-sm">
			<span className="font-semibold" style={{ color: matchColor(percent) }}>
				{percent}% · {matchTier(percent)}
			</span>
			<span className="inline-flex items-center gap-1.5 whitespace-nowrap text-gray-400">
				<span aria-hidden className="flex items-end gap-0.5">
					{[5, 15, 30, 50].map((n, i) => (
						<span
							key={n}
							className="w-[3px] rounded-sm"
							style={{
								height: 6 + i * 2,
								backgroundColor: shared >= n ? matchColor(percent) : "#4b5563",
							}}
						/>
					))}
				</span>
				{shared} {shared === 1 ? "title" : "titles"} in common
			</span>
		</span>
	)
}

export function FollowLists({
	handle,
	tab,
	page,
	pages,
	rows,
}: Awaited<ReturnType<typeof loadFollows>>) {
	const { revalidate } = useRevalidator()
	const path = (key: string, n = 1) =>
		tastePath(handle, "follows", { tab: key, page: n > 1 ? String(n) : undefined })
	return (
		<section className="mx-auto w-full max-w-3xl px-4 py-8 text-gray-100 sm:px-6">
			<h1 className="sr-only">Following and followers</h1>
			<nav
				aria-label="Your follows"
				className="flex gap-1 rounded-full bg-white/5 p-1 ring-1 ring-white/10"
			>
				{tabs.map((key) => (
					<Link
						key={key}
						to={path(key)}
						aria-current={tab === key ? "page" : undefined}
						className={`flex-1 rounded-full py-2 text-center text-sm font-bold capitalize ${tab === key ? "bg-white/15 text-white" : "text-gray-400 hover:text-white"}`}
					>
						{key}
					</Link>
				))}
			</nav>
			<p className="my-4 text-sm text-gray-400">Only you can see these lists.</p>
			{rows.length === 0 ? (
				<p className="py-12 text-center text-gray-300">{empty[tab]}</p>
			) : (
				<ul className="divide-y divide-white/10">
					{rows.map((row) => (
						<li
							key={row.handle + "-" + row.state}
							className="flex items-center justify-between gap-2 py-4"
						>
							<Link
								to={tastePath(row.handle)}
								className="flex min-w-0 items-center gap-3 hover:underline"
							>
								<ProfileAvatar handle={row.handle} avatar={row.avatar} size="sm" />
								<span className="min-w-0">
									<span className="flex items-center gap-2">
										<strong className="truncate">@{row.handle}</strong>
										{row.state === "followsYou" && <FollowsYouTag />}
									</span>
									{row.match && <Match {...row.match} />}
								</span>
							</Link>
							<FollowButton
								handle={row.handle}
								state={row.state}
								size="sm"
								onChange={(_, followers) => {
									if (followers !== undefined) revalidate()
								}}
							/>
						</li>
					))}
				</ul>
			)}
			{pages > 1 && (
				<nav aria-label="List pages" className="mt-4 flex justify-center gap-6">
					{page > 1 && <Link to={path(tab, page - 1)}>Previous</Link>}
					<span>
						{page} / {pages}
					</span>
					{page < pages && <Link to={path(tab, page + 1)}>Next</Link>}
				</nav>
			)}
		</section>
	)
}

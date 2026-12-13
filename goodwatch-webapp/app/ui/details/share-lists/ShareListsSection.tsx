// "In members' share lists" on the title page (Talk spec section 9): one row per group of lists (the suggestion they
// kept or titles that read alike) with how many lists, the makers' faces and links to the lists. Neutral words only:
// a group is named by its lists' own words. The loader sends only what the reader may see (title-index.server.ts).
import { Link } from "@remix-run/react"
import { useEffect, useRef, useState } from "react"
import {
	FIRST_GROUPS,
	type ShareListGroup,
	type TitleShareLists,
	shareListCount,
	shareListsSummary,
} from "~/domain/title-share-lists"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { shareListPath } from "~/ui/share-card/links"

/** Faces in a row's stack before "+N". */
const FACES = 3

export function ShareListsSection({
	shareLists,
	title,
	mediaType,
	tmdbId,
}: {
	shareLists: TitleShareLists
	title: string
	mediaType: "movie" | "show"
	tmdbId: number
}) {
	const [all, setAll] = useState(false)
	const ref = useRef<HTMLDivElement>(null)
	const { lists, groups } = shareLists
	const groupCount = groups.length
	// Once per title, when the section comes on screen.
	useEffect(() => {
		const el = ref.current
		if (!el || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver((entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return
			observer.disconnect()
			captureProductEvent("share lists section shown", {
				lists,
				groups: groupCount,
				media_type: mediaType,
				tmdb_id: tmdbId,
			})
		})
		observer.observe(el)
		return () => observer.disconnect()
	}, [lists, groupCount, mediaType, tmdbId])
	const summary = shareListsSummary(title, shareLists)
	const shown = all ? groups : groups.slice(0, FIRST_GROUPS)
	return (
		<div ref={ref} className="max-w-3xl">
			{summary && <p className="mb-3 text-[15px] text-gray-300">{summary}</p>}
			<ul className="divide-y divide-white/[0.06]">
				{shown.map((group) => (
					<GroupRow key={group.key} group={group} />
				))}
			</ul>
			{groups.length > shown.length && (
				<button
					type="button"
					onClick={() => setAll(true)}
					className="mt-3 text-[15px] font-semibold text-amber-300/90 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-300"
				>
					Show all {groups.length} titles
				</button>
			)}
		</div>
	)
}

function GroupRow({ group }: { group: ShareListGroup }) {
	const { lists } = group
	const faces = lists.slice(0, FACES)
	const more = lists.length - faces.length
	const label = `“${group.label}”`
	return (
		<li className="flex items-center gap-3 py-3">
			<span className="flex shrink-0 items-center" aria-hidden="true">
				{faces.map((list, i) => (
					<span key={list.id} className={i ? "-ml-2" : ""}>
						<ProfileAvatar handle={list.handle} avatar={list.avatar} size="xs" />
					</span>
				))}
				{more > 0 && (
					<span className="-ml-2 flex size-7 items-center justify-center rounded-full bg-gray-800 text-xs font-bold text-gray-200 ring-2 ring-gray-950">
						+{more}
					</span>
				)}
			</span>
			<span className="min-w-0 flex-1">
				{lists.length === 1 ? (
					<Link
						to={shareListPath(lists[0].handle, lists[0].id)}
						className="line-clamp-2 break-words font-semibold text-white hover:text-amber-200"
					>
						{label}
					</Link>
				) : (
					<span className="line-clamp-2 break-words font-semibold text-white">{label}</span>
				)}
				<span className="block text-sm text-gray-400">
					{shareListCount(lists.length)} ·{" "}
					{lists.map((list, i) => (
						<span key={list.id}>
							{i > 0 && ", "}
							<Link
								to={shareListPath(list.handle, list.id)}
								aria-label={`@${list.handle}'s share list “${list.title}”`}
								className="text-gray-300 underline decoration-white/20 underline-offset-2 hover:text-white hover:decoration-white/60"
							>
								@{list.handle}
							</Link>
						</span>
					))}
				</span>
			</span>
		</li>
	)
}

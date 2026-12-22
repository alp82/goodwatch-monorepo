import { Link } from "@remix-run/react"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { member, ratePath, tastePath } from "~/domain/member-paths"
import { SIMILAR_TASTE_NAME } from "~/domain/profile"
import { MATCH_BASIS_STEPS } from "~/domain/profile-taste"
import { MIN_LIKED } from "~/domain/taste-rules"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { MatchBasis } from "~/ui/profile/MatchBasis"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { SectionHeading } from "~/ui/heading"
import { useUser } from "~/utils/auth"
import { TasteMatches } from "./TasteMatches"

/** Every query of the members who score like you, to refresh them after a follow elsewhere on the page. */
export const SIMILAR_TASTE_KEY = ["community", "suggestions"] as const

const steps = [
	"Your first match.",
	"A few scores carry less weight.",
	"A broader mix of titles shapes the match.",
	"A single score makes little difference.",
]

/** The members who score like you, on Community's Find members. `onFollow` runs after a follow or unfollow here. */
export function SimilarTaste({
	handle,
	onFollow,
}: {
	handle: string | null
	onFollow: () => void
}) {
	const { user } = useUser()
	const { data, isError, refetch } = useQuery({
		queryKey: [...SIMILAR_TASTE_KEY, user?.id, "all"],
		enabled: Boolean(user),
		gcTime: 0,
		queryFn: async ({ signal }): Promise<SimilarTasteData> => {
			const response = await fetch("/api/taste/similar", { signal, cache: "no-store" })
			if (!response.ok) throw Error("Unable to load matches")
			return response.json()
		},
	})
	const shown = useRef(false)
	useEffect(() => {
		if (!data || shown.current) return
		shown.current = true
		captureProductEvent("similar taste shown", { result_count: data.matches.length })
	}, [data])
	return (
		<section
			id="similar-taste"
			aria-labelledby="similar-heading"
			className="scroll-mt-44 space-y-6 text-white"
		>
			<SectionHeading size="group" id="similar-heading">
				{SIMILAR_TASTE_NAME}
			</SectionHeading>
			{data ? (
				<Results data={data} handle={handle} onFollow={onFollow} />
			) : isError ? (
				<button type="button" className="text-gray-300 underline" onClick={() => void refetch()}>
					Couldn't load matches. Try again
				</button>
			) : (
				<output className="block text-gray-400">Finding matches…</output>
			)}
		</section>
	)
}

function Results({
	data,
	handle,
	onFollow,
}: {
	data: SimilarTasteData
	handle: string | null
	onFollow: () => void
}) {
	if (data.starter || (!data.matches.length && !data.unmatched))
		return (
			<div className="rounded-2xl bg-white/5 p-5 text-gray-300">
				<p>
					{data.starter
						? `Rate ${MIN_LIKED} titles you love to find people here.`
						: "Nobody here yet. Members appear as they score titles you’ve scored."}
				</p>
				<Link
					to={ratePath(member(handle))}
					className="mt-4 inline-flex rounded-full bg-white px-5 py-2 text-sm font-bold text-black"
				>
					{data.starter ? "Rate more" : "Score more titles"}
				</Link>
			</div>
		)
	return (
		<>
			{data.matches.length > 0 && <TasteMatches matches={data.matches} onFollow={onFollow} />}
			{data.unmatched > 0 && (
				<div className="flex flex-wrap items-center gap-4 text-sm text-gray-400">
					<div className="flex -space-x-2">
						{data.faces.map((f) => (
							<Link aria-label={`@${f.handle}`} key={f.handle} to={tastePath(f.handle)}>
								<ProfileAvatar {...f} size="sm" />
							</Link>
						))}
					</div>
					<p>
						{data.unmatched} {data.unmatched === 1 ? "member has" : "members have"} scored some of
						the same titles. No match yet.
					</p>
				</div>
			)}
			<details className="rounded-2xl bg-white/[0.04] px-5 py-4 ring-1 ring-white/10">
				<summary className="cursor-pointer font-bold">How a match firms up</summary>
				<ul className="mt-4 space-y-3 text-sm text-gray-300">
					{MATCH_BASIS_STEPS.map((shared, i) => (
						<li className="flex flex-wrap gap-x-5 gap-y-1" key={shared}>
							<span className="w-36">
								<MatchBasis percent={88} shared={shared} compact />
							</span>
							{steps[i]}
						</li>
					))}
				</ul>
			</details>
		</>
	)
}

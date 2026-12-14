import { Link } from "@remix-run/react"
import { useEffect, useState } from "react"
import { member, ratePath, tastePath } from "~/domain/member-paths"
import { SIMILAR_TASTE_NAME } from "~/domain/profile"
import { MATCH_BASIS_STEPS } from "~/domain/profile-taste"
import { MIN_LIKED } from "~/domain/taste-rules"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { FollowButton, FollowsYouTag } from "~/ui/community/FollowButton"
import { MatchBasis } from "~/ui/profile/MatchBasis"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { matchColor } from "~/ui/profile/match"
import { usePosterScores } from "~/ui/poster-card/marks"
import { TasteMatches, MatchPoster, unratedPicks } from "./TasteMatches"
import { SectionHeading } from "~/ui/heading"

type Match = SimilarTasteData["matches"][number]
const steps = [
	"Your first match.",
	"A few scores carry less weight.",
	"A broader mix of titles shapes the match.",
	"A single score makes little difference.",
]

export function SimilarTaste({ handle }: { handle: string | null }) {
	const [result, setResult] = useState<SimilarTasteData | "error" | null>(null)
	const [attempt, retry] = useState(0)
	useEffect(() => {
		const controller = new AbortController()
		fetch("/api/taste/similar", { signal: controller.signal, cache: "no-store" })
			.then(async (response) => {
				if (!response.ok) throw Error()
				const data: SimilarTasteData = await response.json()
				if (controller.signal.aborted) return
				setResult(data)
				captureProductEvent("similar taste shown", { result_count: data.matches.length })
			})
			.catch(() => {
				if (!controller.signal.aborted) setResult("error")
			})
		return () => controller.abort()
	}, [attempt, handle])
	return (
		<section
			id="similar-taste"
			aria-labelledby="similar-heading"
			className="scroll-mt-44 space-y-6 text-white"
		>
			<SectionHeading id="similar-heading">{SIMILAR_TASTE_NAME}</SectionHeading>
			{result === "error" ? (
				<button
					type="button"
					className="text-gray-300 underline"
					onClick={() => {
						setResult(null)
						retry((n) => n + 1)
					}}
				>
					Couldn't load matches. Try again
				</button>
			) : !result ? (
				<output className="block text-gray-400">Finding matches…</output>
			) : (
				<Results data={result} handle={handle} />
			)}
		</section>
	)
}

function Results({ data, handle }: { data: SimilarTasteData; handle: string | null }) {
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
			{data.matches.length > 0 && <TasteMatches matches={data.matches} />}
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

function Person({ match: m, onFollow }: { match: Match; onFollow?: () => void }) {
	return (
		<div className="flex items-center justify-between gap-2">
			<Link to={tastePath(m.handle)} className="flex min-w-0 items-center gap-3 hover:underline">
				<ProfileAvatar handle={m.handle} avatar={m.avatar} size="sm" />
				<span className="min-w-0">
					<span className="flex items-center gap-2">
						<b className="truncate">@{m.handle}</b>
						{m.state === "followsYou" && <FollowsYouTag />}
					</span>
					<span className="flex flex-col items-start text-xs">
						<b style={{ color: matchColor(m.percent) }}>{m.tier}</b>
						<MatchBasis percent={m.percent} shared={m.shared} compact />
					</span>
				</span>
			</Link>
			<FollowButton
				key={m.state}
				handle={m.handle}
				state={m.state}
				size="sm"
				onChange={(_, count) => {
					if (count !== undefined) onFollow?.()
				}}
			/>
		</div>
	)
}

export function SimilarTasteCard({ match: m, onFollow }: { match: Match; onFollow?: () => void }) {
	const [pick] = unratedPicks(m, usePosterScores())
	return (
		<article className="flex min-w-0 flex-col gap-4 rounded-2xl bg-white/[0.045] p-4 ring-1 ring-white/10 sm:p-5">
			<Person match={m} onFollow={onFollow} />
			{m.both.length > 0 ? (
				<div className="space-y-3">
					<div className="flex gap-2">
						{m.both.map((t) => (
							<div key={t.href} className="min-w-0 flex-1">
								<MatchPoster title={t} handle={m.handle} />
							</div>
						))}
					</div>
					<p className="text-sm text-gray-300">
						You both loved{" "}
						{m.both.map((t, i) => (
							<span key={t.href}>
								{i > 0 && (i === m.both.length - 1 ? " and " : ", ")}
								<Link to={t.href} className="font-semibold text-white hover:underline">
									{t.title}
								</Link>
							</span>
						))}
						.
					</p>
				</div>
			) : pick ? (
				<div className="mx-auto mt-auto hidden w-1/3 md:block">
					<MatchPoster title={pick} handle={m.handle} />
				</div>
			) : null}
			{pick && (
				<p className="mt-auto border-t border-white/10 pt-3 text-sm text-gray-300">
					They love{" "}
					<Link to={pick.href} className="font-semibold text-white hover:underline">
						{pick.title}
					</Link>
					. You haven’t rated it.
				</p>
			)}
		</article>
	)
}

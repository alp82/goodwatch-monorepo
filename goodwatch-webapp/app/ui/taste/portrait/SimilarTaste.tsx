import { Link } from "@remix-run/react"
import { useEffect, useState } from "react"
import { member, ratePath, tastePath } from "~/domain/member-paths"
import { SIMILAR_TASTE_NAME } from "~/domain/profile"
import { MATCH_BASIS_STEPS, type MatchTier } from "~/domain/profile-taste"
import { MIN_LIKED } from "~/domain/taste-rules"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { FollowButton, FollowsYouTag } from "~/ui/community/FollowButton"
import { MatchBasis } from "~/ui/profile/MatchBasis"
import { matchColor } from "~/ui/profile/match"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { TierWord } from "~/ui/profile/TierWord"
import { TmdbImage } from "~/ui/TmdbImage"

type Match = SimilarTasteData["matches"][number]
const tiers: [MatchTier, string][] = [
	["Taste twins", "You score titles almost the same way."],
	["Like-minded", "You usually agree."],
	["Common ground", "Shared favorites, with room for surprises."],
	["Some overlap", "A few shared favorites, different habits."],
	["Different worlds", "You rarely agree. Try something unexpected."],
]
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
			<h2 id="similar-heading" className="text-3xl font-black tracking-tight sm:text-4xl">
				{SIMILAR_TASTE_NAME}
			</h2>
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
	const later = data.matches.filter(
		(m) => m.tier === "Some overlap" || m.tier === "Different worlds",
	)
	return (
		<>
			<p className="-mt-4 text-sm text-gray-400">
				Members who score titles the way you do. The bars fill at 5, 15, 30 and 50 titles in common.
			</p>
			{tiers.slice(0, 3).map(([tier, line]) => {
				const group = data.matches.filter((m) => m.tier === tier)
				if (!group.length) return null
				return (
					<div key={tier} className="space-y-3">
						<div className="flex flex-wrap items-baseline gap-x-3">
							<h3
								className="text-xl font-extrabold"
								style={{ color: matchColor(group[0].percent) }}
							>
								{tier}{" "}
								<span className="ml-1 text-sm tabular-nums text-gray-400">{group.length}</span>
							</h3>
							<p className="text-sm text-gray-400">{line}</p>
						</div>
						<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
							{group.slice(0, 12).map((m) => (
								<Card key={m.handle} match={m} />
							))}
						</div>
						{group.length > 12 && (
							<Rows rows={group.slice(12)} summary={`Show ${group.length - 12} more`} />
						)}
					</div>
				)
			})}
			{later.length > 0 && (
				<Rows
					rows={later}
					summary={`Show ${later.length} ${later.length === 1 ? "person" : "people"} with less in common`}
				/>
			)}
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

function Rows({ rows, summary }: { rows: Match[]; summary: string }) {
	const [open, setOpen] = useState(false)
	return (
		<details
			onToggle={(e) => setOpen(e.currentTarget.open)}
			className="border-y border-white/10 py-4"
		>
			<summary className="cursor-pointer text-sm font-bold">
				{open ? "Show fewer" : summary}
			</summary>
			<ul className="mt-3 divide-y divide-white/10">
				{rows.map((m) => (
					<li className="py-3" key={m.handle}>
						<Person match={m} />
					</li>
				))}
			</ul>
		</details>
	)
}
function Person({ match: m }: { match: Match }) {
	return (
		<div className="flex items-center justify-between gap-2">
			<Link to={tastePath(m.handle)} className="flex min-w-0 items-center gap-3 hover:underline">
				<ProfileAvatar handle={m.handle} avatar={m.avatar} size="sm" />
				<span className="min-w-0">
					<span className="flex items-center gap-2">
						<b className="truncate">@{m.handle}</b>
						{m.state === "followsYou" && <FollowsYouTag />}
					</span>
					<span className="flex flex-wrap items-center gap-x-2 text-xs">
						<TierWord percent={m.percent} className="font-bold" />
						<MatchBasis percent={m.percent} shared={m.shared} compact />
					</span>
				</span>
			</Link>
			<FollowButton handle={m.handle} state={m.state} size="sm" />
		</div>
	)
}

function Card({ match: m }: { match: Match }) {
	return (
		<article className="flex min-w-0 flex-col gap-4 rounded-2xl bg-white/[0.045] p-4 ring-1 ring-white/10 sm:p-5">
			<Person match={m} />
			{m.both.length > 0 && (
				<div className="space-y-3">
					<div className="flex gap-2">
						{m.both.map(
							(t) =>
								t.poster && (
									<Link key={t.href} to={t.href} aria-label={t.title}>
										<TmdbImage
											kind="poster"
											path={t.poster}
											width={54}
											alt=""
											className="rounded-md shadow-md"
										/>
									</Link>
								),
						)}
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
			)}
			{m.pick && (
				<p className="mt-auto border-t border-white/10 pt-3 text-sm text-gray-300">
					They love{" "}
					<Link to={m.pick.href} className="font-semibold text-white hover:underline">
						{m.pick.title}
					</Link>
					. You haven’t rated it.{m.why && <> It fits your {m.why.toLowerCase()} side.</>}
				</p>
			)}
		</article>
	)
}

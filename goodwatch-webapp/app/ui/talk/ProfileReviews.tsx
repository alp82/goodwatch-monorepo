// Reviews on a profile (Talk spec, section 8): each under its title with the score, newest first. The member sees
// their own pending imported reviews marked, with Publish and Keep private (Q96). The overview fetches a preview after paint.
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useRevalidator, useSearchParams } from "@remix-run/react"
import { useState } from "react"
import type { ProfileReview } from "~/server/talk/profile-reviews.server"
import { tastePath } from "~/domain/member-paths"
import { WRAP } from "~/ui/my-pages/bits"
import { titlePath } from "~/utils/helpers"
import { PUBLISH_BATCH, TOO_LONG_COPY, tooLongToPublish } from "~/domain/talk"
import { ScoreChip } from "./TalkCard"
import { TalkText } from "./TalkText"
import { OutcomeLine, useGate } from "./Composer"
import { sourceName } from "./ImportPrompt"
import { sendTalk, when } from "./talk-api"

export function ProfileReviews({ handle }: { handle: string }) {
	const [params] = useSearchParams()
	const href = tastePath(handle, "reviews", {
		as: params.get("as") === "visitor" ? "visitor" : null,
	})
	const key = ["talk-profile-reviews", handle, "public"]
	const query = useQuery({
		queryKey: key,
		queryFn: async () => {
			const response = await fetch(
				`/api/talk/reviews?handle=${encodeURIComponent(handle)}&limit=3&public=1`,
				{
					credentials: "same-origin",
				},
			)
			if (!response.ok) return [] as ProfileReview[]
			return ((await response.json()) as { reviews: ProfileReview[] }).reviews
		},
	})
	const reviews = (query.data ?? []).filter((r) => r.state === "live")
	if (!reviews.length) return null
	return (
		<section id="reviews" aria-labelledby="profile-reviews" className={`${WRAP} mb-8 scroll-mt-28`}>
			<div className="mb-4 flex items-center justify-between gap-2">
				<h2 id="profile-reviews" className="font-display text-xl font-bold text-white">
					Reviews
				</h2>
				<Link to={href} className="py-2 text-sm font-semibold text-amber-300 hover:underline">
					See all reviews →
				</Link>
			</div>
			<ul className="flex flex-col gap-5">
				{reviews.map((r) => (
					<ReviewRow key={r.target} review={r} own={false} compact />
				))}
			</ul>
		</section>
	)
}

export function ReviewRow({
	review: r,
	own,
	compact = false,
}: {
	review: ProfileReview
	own: boolean
	compact?: boolean
}) {
	const [busy, setBusy] = useState(false)
	const [message, setMessage] = useState<string | null>(null)
	const gate = useGate()
	const revalidator = useRevalidator()
	const queryClient = useQueryClient()
	const href = `${titlePath(r.mediaType, r.tmdbId, r.title)}#talk`
	const from = sourceName(r.source)
	const tooLong = r.text !== null && tooLongToPublish(r.text, "review")
	const answer = async (choice: "publish" | "private") => {
		setBusy(true)
		const result = await sendTalk({
			action: "imported",
			items: [{ mediaType: r.mediaType, tmdbId: r.tmdbId }],
			answer: choice,
			where: "scores",
		})
		setBusy(false)
		if (gate.check(result)) return
		const first = (result.data as { results?: { ok: boolean; message?: string }[] }).results?.[0]
		if (first && !first.ok) setMessage(first.message ?? "Not published.")
		revalidator.revalidate()
		await queryClient.invalidateQueries({ queryKey: ["talk-profile-reviews"] })
	}
	return (
		<li className={compact ? "flex gap-3" : "flex items-start gap-4 py-6 sm:gap-6"}>
			<Link to={href} aria-label={r.title} className="shrink-0">
				{r.poster ? (
					<img
						src={`https://image.tmdb.org/t/p/${compact ? "w92" : "w185"}${r.poster}`}
						alt=""
						loading="lazy"
						className={`aspect-[2/3] rounded-lg object-cover ring-1 ring-white/10 ${compact ? "w-[46px]" : "w-16 sm:w-24"}`}
					/>
				) : (
					<span
						className={`block aspect-[2/3] rounded-md bg-white/[0.06] ${compact ? "w-[46px]" : "w-16 sm:w-24"}`}
					/>
				)}
			</Link>
			<div className="min-w-0 flex-1">
				<div className={compact ? "" : "mb-3 flex flex-wrap items-start justify-between gap-2"}>
					<div className="text-sm text-gray-400">
						<Link
							to={href}
							className={`font-bold text-white hover:underline ${compact ? "" : "text-lg sm:text-xl"}`}
						>
							{r.title}
						</Link>
						{r.year ? <span> {r.year}</span> : null}
						<span className={compact ? "" : "mt-1 block"}>
							{compact ? " · " : r.mediaType === "movie" ? "Movie · " : "TV show · "}
							{when(r.at)}
							{r.edited ? " · edited" : ""}
						</span>
					</div>
					{r.score != null ? (
						<div className="mt-1">
							<ScoreChip score={r.score} small={compact} />
						</div>
					) : (
						!compact && <span className="text-sm text-gray-400">Unscored</span>
					)}
				</div>
				{own && r.state !== "live" && (
					<p className="mt-1.5 text-xs font-semibold text-amber-200/90">
						{r.state === "pending"
							? `From your ${from ? `${from} ` : ""}import · only you can see it until you publish it`
							: r.state === "private"
								? "Private · only you can see it"
								: "Only you can see this for now"}
					</p>
				)}
				<TalkText
					target={r.target}
					scope="title"
					text={r.text}
					spoiler={r.covered}
					compact={compact}
				/>
				{own && (r.state === "pending" || r.state === "private") && (
					<div className="mt-2 flex flex-wrap gap-2">
						{tooLong ? (
							<Link
								to={href}
								className="flex h-8 items-center rounded-full bg-amber-400 px-3.5 text-sm font-bold text-gray-950 hover:bg-amber-300"
							>
								Shorten and publish
							</Link>
						) : (
							<button
								type="button"
								disabled={busy}
								onClick={() => void answer("publish")}
								className="h-8 cursor-pointer rounded-full bg-amber-400 px-3.5 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:opacity-60"
							>
								Publish
							</button>
						)}
						{r.state === "pending" && (
							<button
								type="button"
								disabled={busy}
								onClick={() => void answer("private")}
								className="h-8 cursor-pointer rounded-full bg-white/[0.06] px-3.5 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"
							>
								Keep private
							</button>
						)}
					</div>
				)}
				{own && (r.state === "pending" || r.state === "private") && !message && tooLong && (
					<OutcomeLine outcome={{ tone: "note", text: TOO_LONG_COPY("review") }} />
				)}
				{message && <OutcomeLine outcome={{ tone: "error", text: message }} />}
				{gate.dialog}
			</div>
		</li>
	)
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** "12 imported reviews and 3 comments", "imported comment". */
function importedWords(reviews: number, comments: number) {
	if (reviews && comments)
		return `${count(reviews, "imported review")} and ${count(comments, "comment")}`
	const n = reviews || comments
	const one = reviews ? "imported review" : "imported comment"
	return n === 1 ? one : count(n, one)
}

/**
 * The end of an import that brought reviews or comments asks once (Q96): publish them all where they belong, choose
 * one by one (reviews on the Reviews tab; comments where they were written), or keep them private. Each still passes
 * the check before it goes live; one over Talk's limit stays private until shortened.
 */
export function ImportedReviewsPrompt({ handle }: { handle: string | null }) {
	const [done, setDone] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const gate = useGate()
	const query = useQuery({
		queryKey: ["talk-pending-reviews"],
		queryFn: async () => {
			const response = await fetch("/api/talk/reviews?pending=1", { credentials: "same-origin" })
			if (!response.ok) return { count: 0, comments: 0, items: [] }
			return (await response.json()) as {
				count: number
				comments?: number
				items: ({ mediaType: "movie" | "show"; tmdbId: number } | { post: string })[]
			}
		},
		staleTime: Number.POSITIVE_INFINITY,
	})
	const data = query.data
	const reviews = data?.count ?? 0
	const comments = data?.comments ?? 0
	if (!reviews && !comments && !done) return null
	const answer = async (choice: "publish" | "private") => {
		if (!data) return
		setBusy(true)
		// Publish runs the check on each one, so it goes in batches the server takes one at a time.
		const size = choice === "publish" ? PUBLISH_BATCH : data.items.length
		const results: { target: string; ok: boolean; state: string }[] = []
		for (let start = 0; start < data.items.length; start += size) {
			const result = await sendTalk({
				action: "imported",
				items: data.items.slice(start, start + size),
				answer: choice,
				where: "import",
			})
			if (gate.check(result)) {
				setBusy(false)
				return
			}
			if (!result.ok) break
			results.push(
				...((result.data as { results?: { target: string; ok: boolean; state: string }[] })
					.results ?? []),
			)
		}
		setBusy(false)
		const live = results.filter((r) => r.ok && r.state === "live").length
		const failed = results.filter((r) => !r.ok).length
		setDone(
			choice === "private"
				? comments
					? "Kept private. Only you can see them."
					: "Kept private. You can still publish any of them from your Scores tab."
				: `Published ${live}.${failed ? ` ${failed} need a change first, such as shortening. They ask again where they belong.` : ""}`,
		)
	}
	if (done) return <OutcomeLine outcome={{ tone: "done", text: done }} />
	const n = reviews + comments
	return (
		<section
			aria-label="Imported reviews and comments"
			className="rounded-2xl bg-amber-400/[0.06] p-4 ring-1 ring-amber-400/25"
		>
			<p className="text-[15px] text-gray-100">
				Publish your {importedWords(reviews, comments)} on{" "}
				{n === 1 ? "its title page" : "their title pages"}?
			</p>
			<p className="mt-1 text-sm text-gray-400">
				Until you do, only you can see them. Any over Talk&apos;s limit stay private until you
				shorten them.
			</p>
			<div className="mt-3 flex flex-wrap gap-2">
				<button
					type="button"
					disabled={busy}
					onClick={() => void answer("publish")}
					className="h-9 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:opacity-60"
				>
					{n === 1 ? "Publish it" : "Publish all"}
				</button>
				{handle && reviews > 1 && (
					<Link
						to={tastePath(handle, "reviews")}
						className="flex h-9 items-center rounded-full bg-white/[0.06] px-4 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"
					>
						Choose one by one
					</Link>
				)}
				<button
					type="button"
					disabled={busy}
					onClick={() => void answer("private")}
					className="h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"
				>
					{n === 1 ? "Keep it private" : "Keep them private"}
				</button>
			</div>
			{gate.dialog}
		</section>
	)
}

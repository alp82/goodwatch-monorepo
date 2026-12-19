import { CheckIcon } from "@heroicons/react/20/solid"
import { useBlocker } from "@remix-run/react"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState } from "react"
import type { ScoredTitle } from "~/domain/my-scores"
import { QUEUE_SORTS, type QueueSort, sortQueue } from "~/domain/review-queue"
import { codeSteps, LIMITS, MAX_CHARS, MIN_WORDS, REFUSAL_COPY } from "~/domain/talk"
import { replaceUrlParams, useUrlParams } from "~/hooks/useUrlSort"
import { getQueryKeyUserData } from "~/routes/api.user-data"
import type { Score } from "~/server/scores.server"
import { ScoreStrip } from "~/ui/scoring/ScoreStrip"
import { Poster, WRAP, plural } from "~/ui/my-pages/bits"
import { TabHead } from "~/ui/profile/ProfileFrame"
import { SortSelect } from "~/ui/profile/parts"
import { answerOutcome, SpoilerToggle, TALK_PILL, useGate } from "~/ui/talk/Composer"
import {
	onReviewDraftsChange,
	readReviewDrafts,
	writeReviewDraft,
} from "~/ui/talk/review-draft-store"
import { sendTalk, talkKey } from "~/ui/talk/talk-api"
import { TitleSearchField } from "~/ui/talk/TitleSearchField"
import { useScores } from "./useScores"

type Draft = { text: string; spoiler: boolean; error?: string }
const blank: Draft = { text: "", spoiler: false }
const primary =
	"inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-amber-400 px-4 font-bold text-gray-950 hover:bg-amber-300 disabled:cursor-default disabled:opacity-45"
const maxBatch = LIMITS.review[0].limit
const filters = ["All", "Movies", "Shows", "Started"] as const

function ReviewRow({
	title: t,
	score,
	scoreFailed,
	rescore,
	draft,
	change,
}: {
	title: ScoredTitle
	score: Score
	scoreFailed: boolean
	rescore: (score: Score) => void
	draft: Draft
	change: (draft: Draft) => void
}) {
	const check = codeSteps(draft.text, "review", "publish")
	return (
		<li className="flex flex-col gap-4 p-4 focus-within:bg-white/[0.025] sm:flex-row sm:p-5">
			<div className="flex items-center gap-4 sm:w-68 sm:shrink-0 sm:self-start">
				<Poster
					path={t.poster_path}
					size="w154"
					className="aspect-2/3 w-12 shrink-0 rounded-lg sm:w-18"
				/>
				<div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-start">
					<div className="min-w-0 break-words">
						<h3 className="text-lg leading-tight font-bold">{t.title}</h3>
						<p className="mt-1 text-sm text-gray-400">
							{t.mediaType === "movie" ? "Movie" : "Show"}
							{t.release_year && " · " + t.release_year}
						</p>
					</div>
				</div>
			</div>
			<div className="min-w-0 flex-1">
				<ScoreStrip
					value={score}
					size="compact"
					label={"Your score for " + t.title}
					onPick={rescore}
					className="mb-3 sm:max-w-sm"
				/>
				{scoreFailed && (
					<p role="alert" className="mb-2 text-sm text-red-300">
						The score didn't save. Try again.
					</p>
				)}
				<textarea
					rows={2}
					placeholder="Write a review…"
					aria-label={"Review " + t.title}
					aria-describedby={"hint-" + t.key}
					value={draft.text}
					onChange={(e) => change({ ...draft, text: e.target.value, error: undefined })}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
							e.preventDefault()
							e.currentTarget.closest("li")?.nextElementSibling?.querySelector("textarea")?.focus()
						}
					}}
					className="block w-full field-sizing-content min-h-[calc(2lh+1.5rem)] max-h-[calc(10lh+1.5rem)] scroll-mt-56 resize-none overflow-y-auto rounded-xl bg-gray-950/70 px-4 py-3 leading-snug text-white ring-1 ring-white/10 placeholder:text-gray-500 focus:ring-2 focus:ring-amber-400 focus:outline-none"
				/>
				<div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-400">
					<SpoilerToggle
						on={draft.spoiler}
						onChange={(spoiler) => change({ ...draft, spoiler, error: undefined })}
					/>
					<span
						id={"hint-" + t.key}
						className={
							draft.error
								? "text-red-300"
								: check.ok
									? "flex items-center gap-1 text-emerald-400"
									: draft.text
										? "text-amber-300"
										: ""
						}
					>
						{draft.error ??
							(check.ok ? (
								<>
									<CheckIcon className="size-4" />
									Ready
								</>
							) : !draft.text ? (
								MIN_WORDS + " words minimum"
							) : check.reason === "long" ? (
								"Over " + MAX_CHARS.review + " characters"
							) : check.reason === "link" ? (
								"Remove links"
							) : (
								REFUSAL_COPY[check.reason]("review", check.more)
							))}
					</span>
				</div>
			</div>
		</li>
	)
}

export function ReviewMore({ titles, ownerId }: { titles: ScoredTitle[]; ownerId: string }) {
	const [drafts, setDrafts] = useState<Record<string, Draft>>({})
	const [done, setDone] = useState<string[]>([])
	const [filter, setFilter] = useState<(typeof filters)[number]>("All")
	const [query, setQuery] = useState("")
	const params = useUrlParams()
	/** The seed draws a new order each time Shuffle is picked. */
	const [sort, setSort] = useState<{ by: QueueSort; seed: number }>(() => ({
		by: QUEUE_SORTS.find((s) => s.key === params().get("sort"))?.key ?? "rated",
		seed: Number(params().get("seed")) || 0,
	}))
	const { scoreOf, placeOf, rescore, settle } = useScores(titles)
	const [scoreFailed, setScoreFailed] = useState<string | null>(null)
	// A rescored row stays where it is until another sort is picked.
	const sorted = useMemo(
		() =>
			sortQueue(
				titles.map((t) => ({ ...t, score: placeOf(t) })),
				sort.by,
				sort.seed,
			),
		[titles, sort, placeOf],
	)
	const [limit, setLimit] = useState(40)
	const [selected, setSelected] = useState<string[]>([])
	const dialog = useRef<HTMLDialogElement>(null)
	const [progress, setProgress] = useState("")
	const [result, setResult] = useState<string[]>([])
	const gate = useGate()
	const cache = useQueryClient()
	const remaining = sorted.filter((t) => !done.includes(t.key))
	const started = remaining.filter((t) => drafts[t.key]?.text.trim())
	const ready = started.filter((t) => codeSteps(drafts[t.key].text, "review", "publish").ok)
	const batch = ready.filter((t) => selected.includes(t.key))
	const term = query.trim().toLowerCase()
	const shown = (filter === "Started" ? started : remaining).filter(
		(t) =>
			(filter !== "Movies" || t.mediaType === "movie") &&
			(filter !== "Shows" || t.mediaType === "show") &&
			t.title.toLowerCase().includes(term),
	)
	// Drafts outlast the page (review-draft-store.ts); only a run that is posting holds the member here.
	const blocker = useBlocker(progress !== "")
	useEffect(() => {
		if (blocker.state === "blocked") blocker.reset()
	}, [blocker])
	useEffect(() => {
		const read = () => setDrafts(readReviewDrafts(ownerId))
		read()
		return onReviewDraftsChange(ownerId, read)
	}, [ownerId])
	const change = (t: ScoredTitle, draft: Draft) => {
		setDrafts((old) => ({ ...old, [t.key]: draft }))
		writeReviewDraft(ownerId, t, draft)
	}

	// Keep the dialog stable until the run ends. Only acknowledged saves leave the queue.
	async function post() {
		if (progress || !batch.length) return
		const saved: string[] = []
		const notes: string[] = []
		const updates = { ...drafts }
		for (const [index, t] of batch.entries()) {
			const { key, title, mediaType, tmdbId } = t
			const draft = drafts[key]
			setProgress("Posting " + (index + 1) + " of " + batch.length)
			try {
				const answer = await sendTalk({
					action: "review",
					scoredOwner: ownerId,
					mediaType,
					tmdbId,
					text: draft.text.trim(),
					spoiler: draft.spoiler,
				})
				const outcome = answerOutcome(answer, "review")
				if (!answer.ok || answer.data.ok !== true) {
					const error =
						outcome?.text ?? "Could not confirm this review. Check Reviews before trying again."
					updates[key] = { ...draft, error }
					notes.push("Not saved — " + title + ". " + error)
					if (gate.check(answer) || (answer.status !== 422 && answer.status !== 409)) break
					continue
				}
				saved.push(key)
				writeReviewDraft(ownerId, t, null)
				delete updates[key]
				if (outcome) notes.push(title + " — " + outcome.text)
				void cache.invalidateQueries({ queryKey: talkKey(t) })
			} catch {
				const error = "Could not confirm this review. Check Reviews before trying again."
				updates[key] = { ...draft, error }
				notes.push(title + " — " + error)
				break
			}
		}
		if (saved.length) {
			void cache.invalidateQueries({ queryKey: getQueryKeyUserData(ownerId) })
			void cache.invalidateQueries({ queryKey: ["talk-profile-reviews"] })
		}
		setResult([
			plural(saved.length, "review") +
				" saved. " +
				(batch.length > saved.length
					? plural(batch.length - saved.length, "draft") + " kept."
					: ""),
			...notes,
		])
		setDone((old) => [...old, ...saved])
		setDrafts(updates)
		setProgress("")
		dialog.current?.close()
		window.scrollTo(0, 0)
	}
	return (
		<>
			<TabHead
				title="Review more"
				line={plural(remaining.length, "scored title") + " without a review"}
			/>
			<div className={WRAP + " pb-24 text-white"}>
				<output className="mb-4 block rounded-xl bg-gray-900 p-4 whitespace-pre-line text-gray-200 empty:hidden">
					{result.join("\n")}
				</output>
				{remaining.length > 0 && (
					<div className="mb-5 flex flex-wrap items-center gap-3">
						<div className="flex flex-wrap rounded-xl bg-gray-900 p-1 text-sm">
							{filters.map((f) => (
								<button
									type="button"
									className="cursor-pointer rounded-lg px-2 py-2 text-gray-400 hover:text-white aria-pressed:bg-gray-700 aria-pressed:text-white sm:px-3"
									aria-pressed={filter === f}
									key={f}
									onClick={() => {
										setFilter(f)
										setLimit(40)
									}}
								>
									{f}
								</button>
							))}
						</div>
						<TitleSearchField
							value={query}
							onChange={(e) => {
								setQuery(e.target.value)
								setLimit(40)
							}}
						/>
						<div className="ml-auto sm:ml-0">
							<SortSelect
								options={[...QUEUE_SORTS]}
								value={sort.by}
								onChange={(by) => {
									const seed = Math.floor(Math.random() * 1e6)
									setSort({ by, seed })
									replaceUrlParams({ sort: by, seed: by === "shuffle" ? String(seed) : null })
									settle()
									setLimit(40)
								}}
							/>
						</div>
					</div>
				)}
				{shown.length ? (
					<ul className="divide-y divide-white/8 rounded-2xl bg-gray-900 ring-1 ring-white/10">
						{shown.slice(0, limit).map((t) => (
							<ReviewRow
								key={t.key}
								title={t}
								score={scoreOf(t) as Score}
								scoreFailed={scoreFailed === t.key}
								rescore={(n) => {
									setScoreFailed(null)
									rescore(t, n)?.catch(() => setScoreFailed(t.key))
								}}
								draft={drafts[t.key] ?? blank}
								change={(d) => change(t, d)}
							/>
						))}
					</ul>
				) : (
					<div className="rounded-2xl bg-gray-900 p-10 text-center">
						{remaining.length ? (
							<>
								<p>No titles match.</p>
								<button
									type="button"
									className="mt-2 cursor-pointer text-amber-300"
									onClick={() => {
										setQuery("")
										setFilter("All")
									}}
								>
									Clear filters
								</button>
							</>
						) : (
							"No scored titles waiting for a review."
						)}
					</div>
				)}
				{shown.length > limit && (
					<button
						type="button"
						onClick={() => setLimit(limit + 40)}
						className="mt-5 w-full cursor-pointer rounded-xl bg-white/5 py-3 font-bold hover:bg-white/10"
					>
						Show more ({shown.length - limit} left)
					</button>
				)}
				{started.length > 0 && (
					<div className="fixed inset-x-2 bottom-[calc(var(--nav-dock-height,0px)+0.5rem)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-gray-950 py-2 pr-2 pl-4 text-sm shadow-2xl ring-1 ring-white/20 lg:bottom-6">
						<p className="min-w-0 flex-1 text-gray-400" aria-live="polite">
							{ready.length > 0 && (
								<span className="font-semibold text-emerald-400">{ready.length} ready</span>
							)}
							{ready.length > 0 && ready.length < started.length && " · "}
							{ready.length < started.length && started.length - ready.length + " unfinished"}
						</p>
						<button
							type="button"
							disabled={!ready.length}
							className={TALK_PILL}
							onClick={() => {
								setSelected(ready.slice(0, maxBatch).map((t) => t.key))
								dialog.current?.showModal()
							}}
						>
							{ready.length ? "Preview " + plural(ready.length, "review") : "Preview"}
						</button>
					</div>
				)}
				<dialog
					ref={dialog}
					aria-labelledby="review-batch"
					onCancel={(e) => {
						if (progress) e.preventDefault()
					}}
					className="fixed inset-0 m-auto max-h-[85dvh] w-[min(94vw,600px)] rounded-2xl bg-gray-900 text-white shadow-xl backdrop:bg-black/75"
				>
					<div className="p-5">
						<h2 id="review-batch" className="text-2xl font-bold">
							Preview batch
						</h2>
						<p className="mt-1 text-gray-400">
							Selected reviews will appear in Talk and on your profile after checks. This includes
							titles outside your filters. Unchecked reviews stay here.
						</p>
						{ready.length > maxBatch && (
							<p className="mt-2 text-amber-300">
								Select up to {maxBatch} reviews. The daily limit includes edits.
							</p>
						)}
					</div>
					{ready.map((t) => {
						const checked = selected.includes(t.key)
						const d = drafts[t.key]
						return (
							<label
								key={t.key}
								className="flex cursor-pointer items-start gap-3 border-t border-white/10 p-5"
							>
								<input
									type="checkbox"
									className="mt-1 size-5 shrink-0 accent-amber-400"
									disabled={!!progress || (!checked && batch.length >= maxBatch)}
									checked={checked}
									onChange={(e) =>
										setSelected(
											e.target.checked ? [...selected, t.key] : selected.filter((k) => k !== t.key),
										)
									}
								/>
								<span className="min-w-0">
									<strong>
										{t.title} · {scoreOf(t)}/10
									</strong>
									{d.spoiler && <span className="ml-2 text-amber-300">Spoilers</span>}
									<span className="mt-1 block break-words whitespace-pre-wrap text-gray-300">
										{d.text}
									</span>
								</span>
							</label>
						)
					})}
					<div className="sticky bottom-0 flex flex-wrap justify-between gap-2 border-t border-white/10 bg-gray-900 p-4">
						<button
							type="button"
							disabled={!!progress}
							className="cursor-pointer rounded-xl bg-white/5 px-4 py-2 hover:bg-white/10"
							onClick={() => dialog.current?.close()}
						>
							Back
						</button>
						<button
							type="button"
							className={primary}
							disabled={!!progress || !batch.length}
							onClick={() => void post()}
						>
							{progress || "Post " + plural(batch.length, "review")}
						</button>
					</div>
				</dialog>
				{gate.dialog}
			</div>
		</>
	)
}

import { Segmented } from "~/ui/selection/Segmented"
import { TitleKindControl } from "~/ui/title-kind/TitleKindControl"
import { useEffect, useState } from "react"
import { useSearchParams, useRevalidator } from "@remix-run/react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { SCORES_PAGE_SIZE, scoresParams, type ScoresChoice } from "~/domain/profile-scores"
import useLocale from "~/utils/locale"
// The profile's Scores tab: every score grouped by tier. The spread on top is the tier navigator: a bar jumps to its tier
// (#tier-N, also Overview's link). Movies/Shows/All and a sort apply to every tier; a large tier shows its first 24 until
// opened. The owner gets the import call to action and the way to the editable scores page; a signed-in visitor sees
// their own scores in each poster's pill and can filter by shared ratings or unseen titles. The posters don't repeat the owner's
// score: their tier's heading says it. On the owner's own page the pill shows the GoodWatch score instead.
import type { ProfileScoresPage, ProfileShell } from "~/domain/profile"
import { FOLLOW_PHONE_BAR, STICKY_SUBBAR } from "~/ui/layers"
import { ScorePill } from "~/ui/poster-card/ScorePill"
import { scoreLabels } from "~/utils/ratings"
import { ImportCta } from "../ImportCta"
import { ProfilePoster, ScoreChip, SortSelect, SpreadBars, TILE, count } from "../parts"
import { SectionHeading } from "~/ui/heading"

const TIER_SIZES: [string | null, string][] = [
	["(min-width: 1280px)", "120px"],
	["(min-width: 768px)", "12vw"],
	["(min-width: 640px)", "16vw"],
	[null, "25vw"],
]
export function ScoresPage({
	shell,
	page,
	you,
	viewerKey,
	revision,
}: {
	shell: ProfileShell
	page: ProfileScoresPage
	you: Record<string, number> | null
	viewerKey: string | null
	revision: string
}) {
	const [params, setParams] = useSearchParams()
	const { kind, sort, compare } = page.choice
	const owner = shell.viewer === "owner"
	const sharedCount = page.shared?.count ?? 0
	const agree = page.shared?.agree ?? 0
	const tiers = page.tiers
	const spread = Array.from(
		{ length: 10 },
		(_, i) => tiers.find((t) => t.score === i + 1)?.total ?? 0,
	)
	const setChoice = (patch: Partial<ScoresChoice>) => {
		const next = new URLSearchParams(params)
		for (const key of ["type", "sort", "both", "compare"]) next.delete(key)
		for (const [key, value] of scoresParams({ ...page.choice, ...patch })) next.set(key, value)
		setParams(next, { preventScrollReset: true })
	}
	const jump = (score: number) =>
		document.getElementById(`tier-${score}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
	// Overview links to #tier-N: open there once the page is drawn.
	useEffect(() => {
		const hash = window.location.hash.slice(1)
		if (hash.startsWith("tier-")) document.getElementById(hash)?.scrollIntoView({ block: "start" })
	}, [])

	if (!page.counts.all && compare === "all")
		return (
			<>
				<ImportCta shell={shell} what="ratings" />
				<p className={`${TILE} px-6 py-14 text-center text-gray-400`}>
					{owner ? "No scores yet." : `@${shell.handle} hasn't scored anything yet.`}
				</p>
			</>
		)

	return (
		<>
			<div className={`${TILE} grid gap-4 p-4 pt-7 md:grid-cols-[1fr_auto] md:items-end`}>
				<div>
					<SpreadBars
						spread={spread}
						average={shell.counts.average}
						onPick={jump}
						height="h-16 md:h-20"
					/>
					<p className="mt-2 text-xs text-gray-500">Pick a bar to jump to its tier.</p>
				</div>
			</div>
			<ImportCta shell={shell} what="ratings" />
			{you && (
				<div className="flex flex-col items-start gap-3 rounded-xl bg-sky-400/[0.07] px-4 py-3 text-sm text-sky-100 ring-1 ring-sky-400/25 md:flex-row md:items-center">
					<span className="min-w-0 flex-1 wrap-anywhere">
						{sharedCount ? (
							<>
								You and @{shell.handle} both rated <b>{count(sharedCount)}</b>{" "}
								{sharedCount === 1 ? "title" : "titles"}. Your scores are within a point on{" "}
								<b>{count(agree)}</b>. Shared titles show your score on the poster, like{" "}
								<ScorePill score={8} mark={null} size="S" className="align-middle" />.
							</>
						) : (
							<>You and @{shell.handle} haven’t rated any of the same titles yet.</>
						)}
					</span>
					<Segmented<ScoresChoice["compare"]>
						label="Compare titles"
						value={compare}
						onChange={(compare) => setChoice({ compare })}
						options={[
							{ key: "all", label: "All" },
							{ key: "both", label: "You both rated" },
							{ key: "unseen", label: "You haven't seen" },
						]}
					/>
				</div>
			)}

			<div
				className={`sticky top-[calc(4rem_+_var(--visitor-bar-h,0px))] ${STICKY_SUBBAR} ${FOLLOW_PHONE_BAR} -mx-4 flex flex-wrap items-center justify-between gap-1 bg-gray-950/90 px-4 py-2 sm:-mx-6 sm:px-6 lg:top-28 lg:-mx-8 lg:px-8`}
			>
				<TitleKindControl
					value={kind}
					onChange={(kind) => setChoice({ kind })}
					counts={page.counts}
				/>
				<div className="max-sm:[&_[data-sort-button]]:gap-1 max-sm:[&_[data-sort-button]]:px-2 max-sm:[&_[data-sort-button]]:text-[13px] max-sm:[&_[data-sort-button]>span.text-gray-400]:hidden max-sm:[&_[data-sort-button]>svg:first-child]:hidden">
					<SortSelect
						value={sort}
						onChange={(sort) => setChoice({ sort })}
						options={[
							{ key: "recent", label: "Last watched", hint: "Most recent first" },
							{
								key: "gw",
								label: "GoodWatch score",
								hint: "Highest scored first",
							},
							{ key: "title", label: "Title", hint: "A to Z" },
						]}
					/>
				</div>
			</div>

			{!tiers.length && <p className="py-8 text-gray-400">No titles match these filters.</p>}
			{tiers.map((tier, index) => (
				<ScoreTier
					key={`${scoresParams(page.choice)}:${tier.score}`}
					initial={tier}
					first={index === 0}
					you={you}
					shell={shell}
					choice={page.choice}
					viewerKey={viewerKey}
					revision={revision}
				/>
			))}
		</>
	)
}

function ScoreTier({
	first,
	initial,
	you,
	shell,
	choice,
	viewerKey,
	revision,
}: {
	first: boolean
	initial: ProfileScoresPage["tiers"][number]
	you: Record<string, number> | null
	shell: ProfileShell
	choice: ScoresChoice
	viewerKey: string | null
	revision: string
}) {
	const { locale } = useLocale()
	const revalidator = useRevalidator()
	const [collapsed, setCollapsed] = useState(false)
	const query = scoresParams(choice).toString()
	const result = useInfiniteQuery({
		queryKey: [
			"profile-scores",
			shell.handle,
			viewerKey,
			query,
			locale.language,
			revision,
			initial.score,
		],
		initialPageParam: 0,
		initialData: { pages: [{ tier: initial, you }], pageParams: [0] },
		queryFn: async ({ pageParam, signal }) => {
			const params = scoresParams(choice)
			params.set("tier", String(initial.score))
			params.set("offset", String(pageParam))
			params.set("revision", revision)
			params.set("displayLanguage", locale.language)
			const response = await fetch(
				`/api/profile/${encodeURIComponent(shell.handle)}/scores?${params}`,
				{ signal },
			)
			if (response.status === 409) throw new Error("Scores changed. Refresh scores to continue.")
			if (!response.ok) throw new Error("Could not load more scores. Retry to continue.")
			const data = (await response.json()) as {
				page: ProfileScoresPage
				you: Record<string, number> | null
			}
			const tier = data.page.tiers.find((t) => t.score === initial.score)
			if (!tier) throw new Error("These scores changed. Refresh the page to continue.")
			return { tier, you: data.you }
		},
		getNextPageParam: (last) => last.tier.next ?? undefined,
	})
	const pages = result.data.pages
	// Keep cached batches across title navigation. Deduplicate if a rating moved while the reader was away.
	const titles = [...new Map(pages.flatMap((p) => p.tier.titles).map((t) => [t.key, t])).values()]
	const shown = collapsed ? titles.slice(0, SCORES_PAGE_SIZE) : titles
	const total = pages[0].tier.total
	const remaining = Math.max(0, total - shown.length)
	return (
		<section
			id={`tier-${initial.score}`}
			className="scroll-mt-44"
			aria-label={`${initial.score} · ${scoreLabels[initial.score]}`}
		>
			<h2 className="mb-3 flex items-center gap-3 border-b border-white/10 pb-2">
				<span className="flex h-10 w-10 shrink-0 scale-125 items-center justify-center">
					<ScoreChip score={initial.score} />
				</span>
				<SectionHeading as="span">{scoreLabels[initial.score]}</SectionHeading>
				<span className="text-sm font-bold tabular-nums text-gray-500">{count(total)}</span>
			</h2>
			<ul className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-10">
				{shown.map((title, index) => (
					<li key={title.key} className="min-w-0">
						<ProfilePoster
							title={title}
							sizes={TIER_SIZES}
							posterPriority={first && index < 4 ? "high" : "lazy"}
							skipOffscreen={!first || index >= 4}
							skipScore={shell.viewer === "owner"}
						/>
					</li>
				))}
			</ul>
			{total > SCORES_PAGE_SIZE && (
				<div className="mt-3 flex flex-wrap items-center gap-3">
					<p className="text-sm tabular-nums text-gray-400" aria-live="polite">
						{count(shown.length)} of {count(total)}
					</p>
					{(collapsed || result.hasNextPage) && (
						<button
							type="button"
							disabled={result.isFetching}
							onClick={() => {
								if (collapsed) setCollapsed(false)
								else void result.fetchNextPage()
							}}
							className="min-h-11 rounded-full bg-white/[0.06] px-4 py-2 text-sm font-bold text-gray-100 ring-1 ring-white/15 hover:bg-white/[0.1] disabled:opacity-50"
						>
							{result.isFetching
								? "Loading…"
								: result.isError
									? "Retry"
									: collapsed
										? "Show loaded titles"
										: `Show ${Math.min(SCORES_PAGE_SIZE, remaining)} more`}
						</button>
					)}
					{!collapsed && titles.length > SCORES_PAGE_SIZE && (
						<button
							type="button"
							onClick={() => setCollapsed(true)}
							className="min-h-11 px-3 text-sm font-bold text-gray-400 hover:text-white"
						>
							Show fewer
						</button>
					)}
				</div>
			)}
			{result.isError && (
				<p role="alert" className="mt-2 text-sm text-red-300">
					{result.error.message}{" "}
					<button type="button" className="underline" onClick={() => revalidator.revalidate()}>
						Refresh scores
					</button>
				</p>
			)}
		</section>
	)
}

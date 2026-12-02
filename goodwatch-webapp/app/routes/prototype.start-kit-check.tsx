// PROTOTYPE (start page, round 3) - throwaway, never merge. The kit's own check of its round 3 pieces, away from the
// variants: /prototype/start-kit-check?seed=abc. A two-or-three-part deal, a tag's choices, and the quiz (the hook
// alone, and the real panels). Not a design: plain boxes.
import type { LinksFunction, LoaderFunctionArgs } from "@remix-run/node"
import { json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useState } from "react"
import {
	QuizCard,
	type Spark,
	SparkPoster,
	sparkOfChoice,
	titleId,
	useQuiz,
	useSparkResults,
	useSparks,
	useTagChoices,
} from "~/prototype/start/kit"
import { loadMultiSparks } from "~/prototype/start/kit/multi.server"
import { START_SHEETS } from "~/ui/start/start-sheets"
import { assetUrl } from "~/utils/asset-url"

// The start page's sheet (spotlight.css is in it): the quiz panels' look.
export const links: LinksFunction = () =>
	START_SHEETS.map((sheet) => ({ rel: "stylesheet", href: assetUrl(sheet) }))

export async function loader({ request }: LoaderFunctionArgs) {
	const seed = new URL(request.url).searchParams.get("seed") || "kit-check"
	// The page's loader says `loadSparks({ ..., parts: "2-3" })`; this is what it comes to.
	const sparks = await loadMultiSparks({ seed, count: 6 })
	return json({ sparks, seed }, { headers: { "Cache-Control": "private, no-store" } })
}

export default function KitCheck() {
	const data = useLoaderData<typeof loader>()
	const deal = useSparks(data.sparks, data.seed, { parts: "2-3" })
	const [spark, setSpark] = useState<Spark | null>(deal.sparks[0] ?? null)
	const [slot, setSlot] = useState<number | "add" | null>(null)
	const choices = useTagChoices(spark?.id ?? null, slot)
	const results = useSparkResults(spark?.id ?? null, spark?.titles, { lines: true })
	const shown = results.spark ?? spark
	const quiz = useQuiz()
	const bare = useQuiz({ source: "free" })
	const titles = results.titles.slice(0, 18)
	return (
		<main className="mx-auto max-w-6xl space-y-10 px-4 pt-6 pb-40 text-gray-100" data-kit-check="">
			<h1 className="text-2xl font-bold">Start prototype: kit check (round 3)</h1>

			<section data-check="deal" className="space-y-2">
				<h2 className="text-lg font-semibold">Two-or-three-part deal ({deal.seed})</h2>
				<ul className="space-y-1 text-sm">
					{deal.sparks.map((s) => (
						<li key={s.id}>
							<button
								type="button"
								className="cursor-pointer text-left underline decoration-white/30"
								onClick={() => {
									setSpark(s)
									setSlot(null)
								}}
							>
								{s.label}
							</button>{" "}
							<span className="text-gray-400">
								{s.parts.map((p) => p.name).join(" + ")}: {s.line}
							</span>
						</li>
					))}
				</ul>
				<button type="button" className="rounded bg-white/10 px-3 py-1" onClick={() => deal.shuffle()}>
					Shuffle
				</button>
			</section>

			{shown ? (
				<section data-check="tags" className="space-y-3">
					<h2 className="text-lg font-semibold" data-spark={shown.id}>
						{shown.label}
					</h2>
					<p className="text-gray-300">{shown.line}</p>
					<div className="flex flex-wrap gap-2">
						{shown.parts.map((part, i) => (
							<button
								key={`${part.kind}:${part.key}`}
								type="button"
								data-tag={i}
								className="cursor-pointer rounded-full px-3 py-1 ring-1 ring-white/30"
								style={{ color: part.hue ?? undefined }}
								onClick={() => setSlot(slot === i ? null : i)}
							>
								{part.name} <small className="text-gray-400">{part.kind}</small>
							</button>
						))}
						{shown.parts.length < 3 ? (
							<button
								type="button"
								data-tag="add"
								className="cursor-pointer rounded-full px-3 py-1 ring-1 ring-white/30"
								onClick={() => setSlot(slot === "add" ? null : "add")}
							>
								+ add
							</button>
						) : null}
					</div>
					{slot !== null ? (
						<div data-check="choices" className="flex flex-wrap gap-2 text-sm">
							{choices.loading ? "Loading…" : null}
							{choices.choices.map((choice) => (
								<button
									key={choice.sparkId}
									type="button"
									data-choice={choice.sparkId}
									title={`${choice.label}: ${choice.line}`}
									className="cursor-pointer rounded bg-white/10 px-2 py-1"
									style={{ color: choice.part.hue ?? undefined }}
									onClick={() => {
										setSpark(sparkOfChoice(choice))
										setSlot(null)
									}}
								>
									{choice.part.name}
								</button>
							))}
							{choices.remove ? (
								<button
									type="button"
									data-choice="remove"
									className="cursor-pointer rounded bg-white/10 px-2 py-1"
									onClick={() => {
										if (choices.remove) setSpark(sparkOfChoice(choices.remove))
										setSlot(null)
									}}
								>
									Remove (→ {choices.remove.label})
								</button>
							) : null}
						</div>
					) : null}
				</section>
			) : null}

			<section data-check="quiz-real" className="space-y-2">
				<h2 className="text-lg font-semibold">The quiz, real panels (QuizCard)</h2>
				<QuizCard quiz={quiz} titles={titles} hue={shown?.hue ?? undefined} seeAllHref={shown?.href} />
				<p data-quiz-state="" className="text-sm text-gray-400">
					loved {quiz.loved.length}/{quiz.needed}, done {String(quiz.done)}, picks{" "}
					{quiz.picks ? quiz.picks.status : "none"}
					{quiz.picks?.status === "ready"
						? ` (${quiz.picks.titles.length} titles, source ${quiz.picks.source})`
						: ""}
				</p>
			</section>

			<section data-check="quiz-hook" className="space-y-2">
				<h2 className="text-lg font-semibold">The quiz, hook only (your own look)</h2>
				<div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
					{titles.slice(0, 8).map((title) => (
						<button
							key={titleId(title)}
							type="button"
							data-bare={titleId(title)}
							aria-pressed={bare.isLoved(title)}
							className={`cursor-pointer rounded p-1 text-left text-xs ring-2 ${bare.isLoved(title) ? "ring-amber-400" : "ring-transparent"}`}
							onClick={() => bare.toggle(title)}
						>
							<img
								alt=""
								className="aspect-[2/3] w-full rounded object-cover"
								src={`https://image.tmdb.org/t/p/w185${title.poster_path}`}
							/>
							{title.title}
						</button>
					))}
				</div>
				<p data-bare-state="" className="text-sm text-gray-400">
					{bare.left} to go, picks {bare.picks ? bare.picks.status : "none"}
					{bare.picks?.status === "ready" ? ` (source ${bare.picks.source})` : ""}
				</p>
				{bare.picks?.status === "ready" ? (
					<div data-bare-picks="" className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
						{bare.picks.titles.map((title) => (
							<div key={titleId(title)}>
								<SparkPoster title={title} />
								<p className="mt-1 text-xs text-gray-400">
									{(bare.picks?.status === "ready" ? (bare.picks.why[titleId(title)] ?? []) : [])
										.map((w) => w.label)
										.join(" · ")}
								</p>
							</div>
						))}
					</div>
				) : null}
				{bare.done ? (
					<button type="button" className="rounded bg-white/10 px-3 py-1" onClick={bare.reset}>
						Start over
					</button>
				) : null}
			</section>
		</main>
	)
}

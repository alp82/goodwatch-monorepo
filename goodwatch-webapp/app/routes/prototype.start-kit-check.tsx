// PROTOTYPE (start page, round 3 and 4) - throwaway, never merge. The kit's own check of its round 3 pieces, away from the
// variants: /prototype/start-kit-check?seed=abc. A two-or-three-part deal, a tag's choices, and the quiz (the hook
// alone, and the real panels). Not a design: plain boxes.
// Round 4 (the first two sections): the shared tag picker (<TagPicker>) and the recommendations (useRecs, useMatches,
// <LovePoster>, DEMO_TASTES). Browser check: node ~/.cache/gw-start-proto-harness/shot-kit4.mjs
import type { LinksFunction, LoaderFunctionArgs } from "@remix-run/node"
import { json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useEffect, useMemo, useRef, useState } from "react"
import {
	DEMO_TASTES,
	LovePoster,
	QuizCard,
	type Spark,
	SparkPoster,
	type SparkTitle,
	TagPicker,
	recKey,
	sparkOfChoice,
	titleId,
	useMatches,
	useQuiz,
	useRecs,
	useSparkResults,
	useSparks,
	useTagChoices,
	useTasteRead,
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

/** Round 4: the spark's tags as buttons, each opening the kit's one picker. */
function PickerCheck({ spark, onSpark }: { spark: Spark; onSpark: (spark: Spark) => void }) {
	const [slot, setSlot] = useState<number | "add" | null>(null)
	const [keptKey, setKeptKey] = useState<string | null>(null)
	const [said, setSaid] = useState("nothing chosen yet")
	const anchor = useRef<HTMLElement | null>(null)
	const part = typeof slot === "number" ? spark.parts[slot] : null
	const open = (next: number | "add", el: HTMLElement) => {
		anchor.current = el
		setSlot((was) => (was === next ? null : next))
	}
	return (
		<section data-check="r4-picker" className="space-y-3">
			<h2 className="text-lg font-semibold">Round 4: the tag picker (TagPicker)</h2>
			<p className="text-2xl font-bold" data-r4-spark={spark.id}>
				{spark.label}
			</p>
			<p className="text-gray-300">{spark.line}</p>
			<div className="flex flex-wrap items-center gap-4">
				{spark.parts.map((p, i) => (
					<button
						key={`${p.kind}:${p.key}`}
						type="button"
						data-r4-tag={i}
						aria-expanded={slot === i}
						className="cursor-pointer rounded-xl px-3 py-1 text-2xl font-extrabold outline-none ring-1 ring-white/15 focus-visible:ring-2 focus-visible:ring-amber-400"
						style={{ color: p.hue ?? undefined }}
						onClick={(event) => open(i, event.currentTarget)}
					>
						{p.name}
						{keptKey === `${p.kind}:${p.key}` ? <small className="ml-2 text-xs text-amber-300">kept</small> : null}
					</button>
				))}
				{spark.parts.length < 3 ? (
					<button
						type="button"
						data-r4-tag="add"
						aria-expanded={slot === "add"}
						className="cursor-pointer rounded-xl px-3 py-1 text-2xl font-extrabold text-gray-400 outline-none ring-1 ring-white/15 focus-visible:ring-2 focus-visible:ring-amber-400"
						onClick={(event) => open("add", event.currentTarget)}
					>
						+
					</button>
				) : null}
			</div>
			<p className="text-sm text-gray-400" data-r4-said="">
				{said}
			</p>
			<TagPicker
				spark={spark}
				slot={slot ?? 0}
				anchorRef={anchor}
				open={slot !== null}
				onClose={() => setSlot(null)}
				onChoose={(choice, next, byKey) => {
					setSaid(`chose ${choice.part.kind} ${choice.part.name} → ${choice.label}`)
					onSpark(next)
					// Chosen with Enter: the new tag's button takes the focus (the old one is gone).
					if (byKey)
						setTimeout(() => {
							const at = next.parts.findIndex((p) => p.kind === choice.part.kind && p.key === choice.part.key)
							document.querySelector<HTMLElement>(`[data-r4-tag="${at}"]`)?.focus()
						}, 50)
				}}
				kept={!!part && keptKey === `${part.kind}:${part.key}`}
				onToggleKeep={() => part && setKeptKey((was) => (was === `${part.kind}:${part.key}` ? null : `${part.kind}:${part.key}`))}
				onRemove={(next) => {
					setSaid(`removed → ${next.label}`)
					onSpark(next)
				}}
			/>
		</section>
	)
}

/** Round 4: try a taste on, or tap posters; picks from the whole catalog or from the spark, and match badges. */
function RecsCheck({ spark, titles }: { spark: Spark | null; titles: SparkTitle[] }) {
	const [loved, setLoved] = useState<SparkTitle[]>([])
	const [inside, setInside] = useState(false)
	const [taste, setTaste] = useState<string | null>(null)
	const recs = useRecs({ loved, within: inside ? spark?.id : null, count: 12 })
	const matches = useMatches(titles, loved)
	const isLoved = (title: SparkTitle) => loved.some((t) => recKey(t) === recKey(title))
	return (
		<section data-check="r4-recs" className="space-y-3">
			<h2 className="text-lg font-semibold">Round 4: recommendations (useRecs, useMatches, LovePoster, DEMO_TASTES)</h2>
			<div className="flex flex-wrap gap-2">
				{DEMO_TASTES.map((t) => (
					<button
						key={t.key}
						type="button"
						data-r4-taste={t.key}
						aria-pressed={taste === t.key}
						title={`${t.line} (${t.loved.map((l) => l.title).join(", ")})`}
						className={`flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1 text-sm ring-1 ${taste === t.key ? "bg-white/10 ring-white/40" : "ring-white/15"}`}
						onClick={() => {
							setTaste(t.key)
							setLoved(t.loved)
						}}
					>
						<span className="flex">
							{t.loved.map((l) => (
								<img
									key={l.tmdb_id}
									alt=""
									className="-ml-1 h-9 w-6 rounded-sm object-cover first:ml-0"
									src={`https://image.tmdb.org/t/p/w92${l.poster_path}`}
								/>
							))}
						</span>
						{t.name}
					</button>
				))}
				<button
					type="button"
					data-r4-clear=""
					className="cursor-pointer rounded-xl px-3 py-1 text-sm ring-1 ring-white/15"
					onClick={() => {
						setTaste(null)
						setLoved([])
					}}
				>
					Clear
				</button>
				<label className="flex items-center gap-2 text-sm">
					<input type="checkbox" data-r4-inside="" checked={inside} onChange={(e) => setInside(e.target.checked)} />
					only from this spark
				</label>
			</div>
			<p className="text-sm text-gray-400">
				Tap posters you loved (the whole poster is the toggle; the pills are each title's match for the taste so far):
			</p>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-4" data-r4-love="">
				{titles.slice(0, 12).map((title) => (
					<LovePoster
						key={titleId(title)}
						title={title}
						loved={isLoved(title)}
						inert={loved.length >= 10}
						match={isLoved(title) ? null : matches.of(title)}
						onToggle={() => {
							setTaste(null)
							setLoved((was) =>
								was.some((t) => recKey(t) === recKey(title))
									? was.filter((t) => recKey(t) !== recKey(title))
									: [...was, title].slice(0, 10),
							)
						}}
					/>
				))}
			</div>
			<p className="text-sm text-gray-400" data-r4-recs-state="">
				loved {loved.length} ({loved.map((t) => t.title).join(", ") || "none"}), picks {recs.titles.length}
				{recs.loading ? ", loading" : ""}
				{recs.stale ? ", stale" : ""}
				{recs.failed ? ", failed" : ""}
			</p>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-4" data-r4-picks="">
				{recs.titles.map((title) => (
					<div key={titleId(title)} style={{ opacity: recs.stale ? 0.5 : 1 }}>
						<SparkPoster title={title} match={title.match} matchReasons={title.reasons} />
						<p className="mt-1 text-xs text-gray-400">{title.because}</p>
					</div>
				))}
			</div>
		</section>
	)
}

/**
 * Round 7: the taste read. Tap posters; the sentence (always two or three hued traits, each with its reach) and the
 * recommendations ranked by the traits they have themselves. Browser check: node shot-kit7.mjs
 */
function TasteCheck({ titles }: { titles: SparkTitle[] }) {
	const [loved, setLoved] = useState<SparkTitle[]>([])
	const taste = useTasteRead(loved)
	const recs = useRecs({ loved, count: 12 })
	const keys = useMemo(() => recs.titles.map(recKey), [recs.titles])
	// The candidates' facts, before they are ranked.
	useEffect(() => {
		taste.ensure(keys).catch(() => {})
	}, [taste.ensure, keys])
	const ranked = taste.rankFor(keys)
	const byKey = new Map(recs.titles.map((title) => [recKey(title), title]))
	const hueOf = (trait: string) => taste.traits.find((t) => t.key === trait)?.hue
	return (
		<section data-check="r7-taste" className="space-y-3">
			<h2 className="text-lg font-semibold">Round 7: the taste read (useTasteRead)</h2>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3" data-r7-love="">
				{titles.slice(0, 12).map((title) => (
					<LovePoster
						key={titleId(title)}
						title={title}
						loved={loved.some((t) => recKey(t) === recKey(title))}
						onToggle={() =>
							setLoved((was) =>
								was.some((t) => recKey(t) === recKey(title))
									? was.filter((t) => recKey(t) !== recKey(title))
									: [...was, title].slice(0, 10),
							)
						}
					/>
				))}
			</div>
			<p className="text-2xl font-semibold" data-r7-sentence="" data-r7-state={taste.state} aria-live="polite">
				{taste.sentence.parts.map((part, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence, in order
					<span key={i} style={part.trait ? { color: hueOf(part.trait) } : undefined}>
						{part.text}
					</span>
				))}
				{taste.state === "empty" ? <span className="text-gray-500">Tap a poster you loved.</span> : null}
			</p>
			<p className="text-sm text-gray-400" data-r7-traits="">
				{taste.traits.map((t) => `${t.label} ${t.reach}/${t.of} (${t.family}, ${t.said})`).join(" · ")}
				{taste.reading ? " · reading" : ""}
			</p>
			<ol className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-4 gap-y-1 text-sm" data-r7-ranked="">
				{ranked.order.map((key) => (
					<li key={key} data-r7-has={ranked.traits[key].length}>
						{ranked.traits[key].map((trait) => (
							<span key={trait} title={trait} style={{ color: hueOf(trait) }}>
								●{" "}
							</span>
						))}
						{byKey.get(key)?.title}
					</li>
				))}
			</ol>
		</section>
	)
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
			<h1 className="text-2xl font-bold">Start prototype: kit check (rounds 3 and 4)</h1>

			{shown ? (
				<PickerCheck
					spark={shown}
					onSpark={(next) => {
						setSpark(next)
						setSlot(null)
					}}
				/>
			) : null}
			<RecsCheck spark={shown} titles={titles} />
			<TasteCheck titles={titles} />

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

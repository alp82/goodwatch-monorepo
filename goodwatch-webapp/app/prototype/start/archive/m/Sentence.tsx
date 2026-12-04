// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m: the headline, the page's H1.
// The spark's tags said as one sentence (phrase.ts). Every tag is a large word in its own color that opens its menu;
// under it stands what kind of thing it is, with a small lock that keeps the word while rolling. When the spark
// changes, each word that is new comes in on its own reel (the old word rolls up and out, two others flick past, the
// new one lands), one after another from left to right; a word both sparks share stays where it is. The small words
// between them fade in. Reels are one line high whatever rolls through them, so nothing under the headline moves.
import { ChevronDownIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useState } from "react"
import type { Spark, SparkPart } from "~/prototype/start/kit"
import { Lock } from "./Menu"
import { KIND_NAME } from "./model"
import { type Sentence as Said, glued, longestTag, pastWords, sentenceText } from "./phrase"

/** ms between two reels starting, and what one reel takes (m.css `m-land`). */
const STEP = 170
const REEL = 720

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

type Rolling = {
	/** The words that stood in the headline before, in order. */
	from: string[]
	/** The tags the spark before had too: they stay. */
	stay: ReadonlySet<string>
	/** The small words of the sentence before, by place: one that reads the same stays as it is. */
	said: readonly (string | null)[]
}

type Tag = { key: string; text: string }

const tagsOf = (spark: Spark, said: Said): Tag[] =>
	said.segs.flatMap((seg) =>
		seg.t === "tag" && spark.parts[seg.at] ? [{ key: keyOf(spark.parts[seg.at]), text: seg.text }] : [],
	)

export function Sentence({
	id,
	spark,
	said,
	kept,
	canKeep,
	open,
	onOpen,
	onKeep,
}: {
	/** The H1's id (the stage is labelled by it). */
	id: string
	spark: Spark
	said: Said
	/** The tag kept for the next rolls. */
	kept: SparkPart | null
	canKeep: (part: SparkPart) => boolean
	/** The tag whose menu is open. */
	open: number | "add" | null
	onOpen: (slot: number, word: HTMLElement) => void
	onKeep: (part: SparkPart) => void
}) {
	const smalls = said.segs.map((seg) => (seg.t === "text" ? seg.text : null))
	const [state, setState] = useState<{
		id: string
		tags: Tag[]
		smalls: readonly (string | null)[]
		turn: number
		rolling: Rolling | null
	}>(() => ({ id: spark.id, tags: tagsOf(spark, said), smalls, turn: 0, rolling: null }))
	// Another spark: remember the words that stood here and roll (set while rendering, so no frame shows the new
	// words at rest).
	const next =
		state.id === spark.id
			? state
			: {
					id: spark.id,
					tags: tagsOf(spark, said),
					smalls,
					turn: state.turn + 1,
					rolling: {
						from: state.tags.map((tag) => tag.text),
						stay: new Set(state.tags.map((tag) => tag.key)),
						said: state.smalls,
					},
				}
	if (next !== state) setState(next)
	const { rolling, turn } = next
	const fresh = rolling ? next.tags.filter((tag) => !rolling.stay.has(tag.key)).length : 0
	useEffect(() => {
		if (!rolling) return
		const timer = window.setTimeout(
			() => setState((s) => (s.turn === turn ? { ...s, rolling: null } : s)),
			Math.max(0, fresh - 1) * STEP + REEL + 120,
		)
		return () => window.clearTimeout(timer)
	}, [rolling, turn, fresh])

	const long = longestTag(said)
	const letters = sentenceText(said).length
	let order = 0
	let reel = 0
	return (
		// The page title's own look (ui/heading `PageTitle`: Gabarito 700), with the sentence's marks on it.
		<h1
			id={id}
			className="font-display font-bold m-say"
			data-m-say={spark.id}
			{...(said.plain ? { "data-plain": "" } : {})}
			{...(long > 19 || letters > 62 ? { "data-long": "" } : {})}
			{...(letters > 66 ? { "data-longer": "" } : {})}
			{...(letters > 78 ? { "data-longest": "" } : {})}
		>
			{said.segs.map((seg, i) => {
				const space = i > 0 && !glued(seg) ? " " : ""
				if (seg.t === "text") {
					// A small word that changed with the roll fades in; one that reads as before stays as it is.
					const changed = !!rolling && rolling.said[i] !== seg.text
					return (
						// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces are fixed
						<span key={`t${i}:${changed ? turn : "same"}:${seg.text}`}>
							{space}
							<span className="m-say-t" {...(changed ? { "data-in": "" } : {})}>
								{seg.text}
							</span>
						</span>
					)
				}
				const part = spark.parts[seg.at]
				if (!part) return null
				const key = keyOf(part)
				const at = order++
				const rolls = !!rolling && !rolling.stay.has(key)
				const delay = rolls ? reel++ * STEP : 0
				const was = rolls ? rolling?.from[at] : undefined
				const isKept = !!kept && keyOf(kept) === key
				const keepable = isKept || canKeep(part)
				const hint = `${part.name}${part.description ? `: ${part.description}` : ""}`
				return (
					<span key={key}>
						{space}
						<span
							className="m-tag"
							style={{ "--m-tag-hue": part.hue ?? undefined } as CSSProperties}
							{...(isKept ? { "data-kept": "" } : {})}
						>
							<button
								type="button"
								className="m-word"
								data-m-word={seg.at}
								aria-haspopup="dialog"
								aria-expanded={open === seg.at}
								title={`${hint} Press to change it.`}
								onClick={(event) => onOpen(seg.at, event.currentTarget)}
							>
								<span
									className="m-slot"
									{...(rolls ? { "data-rolling": turn, style: { "--m-d": `${delay}ms` } as CSSProperties } : {})}
								>
									{rolls && was ? (
										<span aria-hidden className="m-slot-row m-slot-from">
											{was}
										</span>
									) : null}
									{rolls
										? pastWords(part.kind, seg.text, turn + at).map((word, k) => (
												<span
													aria-hidden
													key={word}
													className="m-slot-row m-slot-ghost"
													style={{ "--m-k": k } as CSSProperties}
												>
													{word}
												</span>
											))
										: null}
									<span className="m-slot-row m-slot-live">{seg.text}</span>
								</span>
								<ChevronDownIcon aria-hidden className="m-caret" />
							</button>
							{keepable ? (
								<button
									type="button"
									className="m-kind"
									data-kind={KIND_NAME[part.kind]}
									data-m-keep={part.key}
									aria-pressed={isKept}
									aria-label={
										isKept ? `Rolls keep ${seg.text}. Press to let it go.` : `Keep ${seg.text} when rolling`
									}
									title={isKept ? `Rolls keep ${seg.text}. Press to let it go.` : `Keep ${seg.text} when rolling`}
									onClick={() => onKeep(part)}
								>
									<Lock closed={isKept} />
								</button>
							) : (
								<span aria-hidden className="m-kind" data-kind={KIND_NAME[part.kind]} />
							)}
						</span>
					</span>
				)
			})}
		</h1>
	)
}

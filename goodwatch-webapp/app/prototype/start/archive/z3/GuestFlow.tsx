// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": a guest's three layers.
// Variant y1's flow (loved, taste, for you) in its most compact form, turned upright and without anything twice.
// Top to bottom it reads as cause, why, effect:
// 1. the top row (TopRow.tsx): what was rolled, one row. A tap says "loved", and the poster is marked where it is;
// 2. the band (Band.tsx): the taste as one sentence, its trait words in their colors; its right-hand cap is the
//    sign-up moment;
// 3. the bottom row (Recs.tsx): "Recommended for you", in the same columns, on its own lit surface.
// The weave (Weave.tsx) ties them: threads from the loved posters down into the trait words they have, and from the
// words down to the recommendations that have them.
// Once the band has scrolled under the header it is pinned there (PinBar.tsx), merged with the roll bar.
// This component holds what is pointed at (a word, a loved poster, a recommendation), so a pointer moving over the
// flow draws nothing else of the page again.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, type SparkTitle, type UseTasteRead, recKey } from "~/prototype/start/kit"
import { Band, type BandTaste } from "./Band"
import { type PinMode, PinBar } from "./PinBar"
import { Recs } from "./Recs"
import type { List } from "./Results"
import { TopRow } from "./TopRow"
import { type Hot, NO_HOT, Weave, type WeaveInput } from "./Weave"
import { LOVED_ENOUGH, type Loved } from "./loved"
import { RAIL_TITLES, RECS_MOST, reducedMotion } from "./model"
import { tiesOf } from "./ties"
import type { RankedRecs } from "./useRanked"

const NO_WORDS: readonly string[] = []
const NO_TITLES: readonly SparkTitle[] = []

/** ms before the threads are drawn again after a change, and after a roll (the new row's posters come up first). */
const DRAW = 170
const DRAW_AFTER_ROLL = 950

export function GuestFlow({
	list,
	turn,
	name,
	href,
	loved,
	taste,
	recs,
	count,
	face,
	rollLabel,
	onRoll,
	after,
}: {
	/** The spark's list on show. */
	list: List
	turn: number
	/** The roll's name. */
	name: string
	/** The spark's own page ("Show all"). */
	href: string | null
	loved: Loved
	taste: UseTasteRead
	recs: RankedRecs
	/** How many recommendations stand at this width; null until the browser says. */
	count: number | null
	face: number
	rollLabel: string
	onRoll: () => void
	/** What stands under the bottom row (the rolls so far). */
	after: ReactNode
}) {
	const flow = useRef<HTMLDivElement>(null)
	const band = useRef<HTMLDivElement>(null)
	const [hot, setHot] = useState<Hot>(NO_HOT)

	// The row's titles, and the loved ones that are not among them (loved in an earlier roll).
	const railKey = list.titles.slice(0, RAIL_TITLES).map(recKey).join(",")
	const waiting = list.loading && !railKey
	const lastEarlier = useRef<readonly SparkTitle[]>(NO_TITLES)
	const earlier = useMemo(() => {
		// A spark made by changing a tag is shown before its titles are known: the stack stays as it was meanwhile.
		if (waiting) return lastEarlier.current
		const inRail = new Set(railKey ? railKey.split(",") : [])
		const out = loved.titles.filter((title) => !inRail.has(recKey(title)))
		return out.length ? out : NO_TITLES
	}, [loved.titles, railKey, waiting])
	lastEarlier.current = earlier

	// The read's trait words, in the sentence's order, each in its color.
	const traits = taste.traits
	const words = useMemo(() => traits.map((trait) => ({ key: trait.key, ink: trait.hue })), [traits])
	const inks = useMemo(() => new Map(traits.map((trait) => [trait.key, trait.hue])), [traits])
	const bandTaste = useMemo<BandTaste>(
		() => ({ parts: taste.sentence.parts, text: taste.sentence.text, inks, reading: taste.reading }),
		[taste.sentence, inks, taste.reading],
	)
	// Which words each loved title has itself (the read says so: `trait.titles`).
	const from = useMemo(
		() =>
			loved.titles.map((title) => {
				const key = recKey(title)
				return { key, words: traits.filter((trait) => trait.titles.includes(key)).map((trait) => trait.key) }
			}),
		[loved.titles, traits],
	)
	// Which words each recommendation is tied to (two at most: the ones it stands out for).
	const ranked = recs.ranked
	const { facts, version } = taste
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const ties = useMemo(
		() =>
			tiesOf(
				ranked,
				traits.map((trait) => trait.key),
				facts,
			),
		[ranked, traits, facts, version],
	)
	const places = count ?? RECS_MOST
	const input = useMemo<WeaveInput>(
		() => ({
			words,
			from,
			to: Array.from({ length: places }, (_, at) => (ranked[at] ? (ties.get(recKey(ranked[at].title)) ?? []) : null)),
		}),
		[words, from, ties, ranked, places],
	)
	const earlierKey = earlier.map(recKey).join(",")
	const signature = `${list.id}|${railKey.length}|${earlierKey}|${from.map((one) => `${one.key}:${one.words.join("+")}`).join(",")}|${input.to.map((tied) => (tied ? tied.join("+") : "-")).join(",")}`
	const settled = !taste.reading && !recs.loading && !waiting
	// After a roll the new row's posters come up from the floor: the threads wait for them.
	const rolled = useRef({ id: list.id, at: 0 })
	if (rolled.current.id !== list.id) rolled.current = { id: list.id, at: Date.now() }
	const wait = Date.now() - rolled.current.at < DRAW_AFTER_ROLL ? DRAW_AFTER_ROLL : DRAW

	// What is pointed at lights its words.
	const litWords =
		hot.word !== null
			? [hot.word]
			: hot.from !== null
				? (from.find((one) => one.key === hot.from)?.words ?? NO_WORDS)
				: hot.at !== null
					? (input.to[hot.at] ?? NO_WORDS)
					: NO_WORDS
	const onWord = (word: string | null) => setHot(word ? { word, from: null, at: null } : NO_HOT)
	const onLoved = (key: RecKey | null) => setHot(key ? { word: null, from: key, at: null } : NO_HOT)
	const onRec = (at: number | null) => setHot(at === null ? NO_HOT : { word: null, from: null, at })

	// What has scrolled away: the dice, the band, the whole stage.
	const [gone, setGone] = useState({ dice: false, band: false, stage: false })
	useEffect(() => {
		const dice = document.querySelector("[data-z3-dice]")
		const stage = document.querySelector(".z3-stage")
		const strip = band.current
		if (!dice || !stage || !strip || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const set = (what: "dice" | "band" | "stage", value: boolean) =>
			setGone((was) => (was[what] === value ? was : { ...was, [what]: value }))
		const onDice = new IntersectionObserver(([entry]) => set("dice", !entry.isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		// The band is gone once it has slid under the header (not while it is still below the screen).
		const onBand = new IntersectionObserver(
			([entry]) => set("band", !entry.isIntersecting && entry.boundingClientRect.top < 200),
			{ rootMargin: "-76px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver(([entry]) => set("stage", !entry.isIntersecting), {
			rootMargin: "-220px 0px 0px 0px",
		})
		onDice.observe(dice)
		onBand.observe(strip)
		onStage.observe(stage)
		return () => {
			onDice.disconnect()
			onBand.disconnect()
			onStage.disconnect()
		}
	}, [])
	const some = loved.titles.length > 0
	const mode: PinMode = !gone.dice ? "off" : gone.band && some ? "taste" : gone.stage ? "off" : "roll"
	const pinned = mode === "taste"

	const toRows = () => {
		const top = flow.current?.getBoundingClientRect().top
		if (top === undefined) return
		window.scrollTo({ top: Math.max(0, window.scrollY + top - 64 - 16), behavior: reducedMotion() ? "auto" : "smooth" })
	}

	return (
		<>
			<div
				ref={flow}
				className="z3-wrap z3-flow"
				data-start-obstacle=""
				data-z3-flow={some ? "loved" : "empty"}
			>
				<Weave root={flow} input={input} signature={signature} settled={settled} wait={wait} hot={hot} away={pinned} />
				<TopRow
					list={list}
					turn={turn}
					name={name}
					href={href}
					loved={loved.keys}
					earlier={earlier}
					onRemove={loved.remove}
					onHot={onLoved}
				/>
				<div ref={band} className="z3-taste-slot">
					<Band taste={bandTaste} count={loved.titles.length} lit={litWords} onHot={onWord} />
				</div>
				<Recs recs={recs} count={count} ties={ties} inks={inks} hotWord={hot.word} onHot={onRec} />
				{after}
			</div>
			<PinBar
				mode={mode}
				name={name}
				face={face}
				rollLabel={rollLabel}
				onRoll={onRoll}
				loved={loved.titles}
				taste={bandTaste}
				traits={traits}
				enough={loved.titles.length >= LOVED_ENOUGH}
				lit={litWords}
				onHot={onWord}
				onBack={toRows}
			/>
		</>
	)
}

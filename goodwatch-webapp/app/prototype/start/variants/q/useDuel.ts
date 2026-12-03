// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant q, "This or that": one guest's run of the duel.
// - The pairs come from pairs.ts, dealt from three sources: the kit's demo anchors, the page's own titles (today's
//   shelf and the Top 10), and the picks so far (the well-known ones that aren't on show as picks).
// - A choice is "I'd rather watch this one tonight": the chosen title goes into the taste the kit's recommendations
//   read (`useRecs`), the passed-over one counts against only when the two were worlds apart.
// - While a pair is on show, both of its outcomes are read ahead (the kit's `fetchRecs`, the same free read, kept
//   for the page's life), so the picks change the moment the visitor chooses, the next pair is already dealt from
//   the new neighbourhood, and its posters are warm.
// Nothing is stored anywhere: a reload starts over.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import {
	DEMO_TASTES,
	type RecKey,
	type RecTitle,
	type RecsInput,
	type SparkTitle,
	type StartVariantProps,
	fetchRecs,
	recKey,
	recsUrl,
	useRecs,
} from "~/prototype/start/kit"
import { titlePath } from "~/utils/helpers"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import {
	type Candidate,
	ENOUGH,
	type Fact,
	type Facts,
	type Learned,
	type Pair,
	countsAgainst,
	firstPair,
	learnedFrom,
	nextPair,
} from "./pairs"

/** The duel asks about movies: "tonight" is a film, and a taste of one kind brings sharper picks. */
const KIND = "movie"
/** How many picks are read (the kit's most), and how many stand on show. */
const READ = 40
export const PICKS = 10
/** The duel's poster file. */
export const DUEL_POSTER = "w342"

const ANCHORS: Candidate[] = DEMO_TASTES.flatMap((taste) =>
	taste.loved.filter((title) => title.media_type === KIND).map((title) => ({ key: recKey(title), title, source: "anchor" as const })),
)

type PageTitle = StartVariantProps["titles"][number]

const pageCandidate = (title: PageTitle): Candidate | null =>
	title.media_type === KIND && title.poster_path
		? {
				key: recKey(title),
				source: "page",
				title: {
					media_type: title.media_type,
					tmdb_id: title.tmdb_id,
					title: title.title,
					release_year: title.release_year ?? null,
					poster_path: title.poster_path,
					backdrop_path: null,
					score:
						typeof title.goodwatch_overall_score_normalized_percent === "number"
							? Math.round(title.goodwatch_overall_score_normalized_percent)
							: null,
					href: titlePath(title.media_type, title.tmdb_id, title.title),
				},
			}
		: null

const recCandidate = (title: RecTitle): Candidate | null =>
	title.media_type === KIND ? { key: recKey(title), title, source: "rec", match: title.match } : null

/** What the kit's recommendations are asked for a run: the last ten chosen, and the last ten that count against. */
export const recsInputOf = (chosen: readonly RecKey[], against: readonly RecKey[]): RecsInput => ({
	loved: chosen.slice(-10),
	disliked: against.slice(-10),
	count: READ,
	debounce: 0,
})

/** The picks on show: the best matches that the page isn't showing somewhere else. */
const shownOf = (titles: readonly RecTitle[], hidden: ReadonlySet<RecKey>, count = PICKS) =>
	titles.filter((title) => !hidden.has(recKey(title))).slice(0, count)

type Run = {
	/** Counts the runs: Start over deals another first pair. */
	epoch: number
	pair: Pair | null
	chosen: Candidate[]
	against: RecKey[]
	/** Passed over or skipped. */
	passed: RecKey[]
	/** Every title a pair has shown. */
	dealt: RecKey[]
	/** "enough": the duel rests after ENOUGH choices; "dry": no pair is left to ask. */
	view: "duel" | "enough" | "dry"
	/** How many pairs were dealt: the pair on show is the `turn`-th. */
	turn: number
}

export type Duel = {
	pair: Pair | null
	view: Run["view"]
	turn: number
	chosen: Candidate[]
	/** Choices in the current five (0 to ENOUGH). */
	step: number
	/** The picks on show, best match first; empty before the first choice. */
	picks: RecTitle[]
	/** The picks belong to the choice before (the new ones are on their way). */
	stale: boolean
	failed: boolean
	learned: Learned
	choose: (side: "left" | "right") => void
	skip: () => void
	keepGoing: () => void
	restart: () => void
}

function startRun(epoch: number, seed: string, above: ReadonlySet<RecKey>): Run {
	const pair = firstPair(ANCHORS, epoch ? `${seed}:${epoch}` : seed, above)
	return {
		epoch,
		pair,
		chosen: [],
		against: [],
		passed: [],
		dealt: pair ? [pair.left.key, pair.right.key] : [],
		view: pair ? "duel" : "dry",
		turn: 1,
	}
}

export function useDuel({
	seed,
	titles,
	browse,
	above,
}: Pick<StartVariantProps, "seed" | "titles" | "browse"> & {
	/** The titles the page shows above the duel (the spark's results): never dealt, never a pick. */
	above: readonly RecKey[]
}): Duel {
	const aboveSet = useMemo(() => new Set(above), [above])
	const [run, setRun] = useState<Run>(() => startRun(0, seed, aboveSet))
	const page = useMemo(
		() => [...titles, ...browse.top.movie].flatMap((title) => pageCandidate(title) ?? []),
		[titles, browse],
	)

	// What the snapshot says about the titles (pairs.ts reads it): asked for as titles come into reach.
	const facts = useRef<Facts>({ traits: [], titles: {} })
	const asked = useRef(new Set<RecKey>())
	const [known, arrived] = useReducer((n: number) => n + 1, 0)
	const needFacts = useCallback(async (keys: readonly RecKey[]) => {
		const missing = [...new Set(keys)].filter((key) => !asked.current.has(key))
		if (!missing.length) return
		for (const key of missing) asked.current.add(key)
		try {
			for (let i = 0; i < missing.length; i += 100) {
				const response = await fetch(`/prototype/start-q-facts?ids=${missing.slice(i, i + 100).join(",")}`)
				if (!response.ok) throw new Error(`facts ${response.status}`)
				const data = (await response.json()) as { traits: string[]; titles: Record<RecKey, Fact> }
				facts.current = { traits: data.traits, titles: { ...facts.current.titles, ...data.titles } }
			}
			arrived()
		} catch (error) {
			for (const key of missing) asked.current.delete(key)
			console.error("Start prototype (q): reading the duel's facts failed", error)
		}
	}, [])
	useEffect(() => {
		void needFacts([...ANCHORS, ...page].map((candidate) => candidate.key))
	}, [needFacts, page])

	// The picks for the choices so far.
	const chosenKeys = useMemo(() => run.chosen.map((candidate) => candidate.key), [run.chosen])
	const recs = useRecs(recsInputOf(chosenKeys, run.against))
	useEffect(() => {
		if (recs.titles.length) void needFacts(recs.titles.map(recKey))
	}, [recs.titles, needFacts])

	// The answers read ahead, by their request: what a choice's picks will be.
	const ahead = useRef(new Map<string, RecTitle[]>())
	const recsNow = useRef(recs.titles)
	recsNow.current = recs.titles
	const hiddenOf = useCallback(
		(dealt: readonly RecKey[]) => new Set<RecKey>([...dealt, ...aboveSet]),
		[aboveSet],
	)

	/** The pair after `next`'s choices, dealt from the neighbourhood of its picks (or of the ones on show). */
	const deal = useCallback(
		(next: Pick<Run, "epoch" | "chosen" | "against" | "passed" | "dealt">): Pair | null => {
			const keys = next.chosen.map((candidate) => candidate.key)
			const near = ahead.current.get(recsUrl(recsInputOf(keys, next.against))) ?? recsNow.current
			const hidden = hiddenOf(next.dealt)
			const taken = new Set<RecKey>([...hidden, ...shownOf(near, hidden).map(recKey)])
			const turnSeed = `${seed}:${next.epoch}:${next.dealt.length}`
			return (
				nextPair({
					candidates: [...near.flatMap((title) => recCandidate(title) ?? []), ...ANCHORS, ...page],
					facts: facts.current,
					taken,
					chosen: keys,
					against: next.against,
					passed: next.passed,
					seed: turnSeed,
				}) ??
				// The facts haven't arrived (a choice made within the page's first second): another hand-made pair.
				firstPair(ANCHORS, turnSeed, taken)
			)
		},
		[hiddenOf, page, seed],
	)

	/** The run after choosing a side of its pair, without the next pair yet. */
	const afterChoice = useCallback((was: Run, side: "left" | "right") => {
		if (!was.pair) return null
		const win = was.pair[side]
		const lose = was.pair[side === "left" ? "right" : "left"]
		return {
			epoch: was.epoch,
			chosen: [...was.chosen, win],
			against: countsAgainst(facts.current, was.pair, win.key, lose.key) ? [...was.against, lose.key] : was.against,
			passed: [...was.passed, lose.key],
			dealt: was.dealt,
		}
	}, [])

	// Both outcomes of the pair on show are read ahead: their picks, the facts of those, and the posters of the pair
	// each would deal. Once the visitor has made a first choice or the duel is near the screen (not for a page that is
	// only glanced at).
	const [near, setNear] = useState(false)
	useEffect(() => {
		const panel = document.querySelector("[data-q-duel]")
		if (!panel || typeof IntersectionObserver === "undefined") {
			setNear(true)
			return
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					setNear(true)
					observer.disconnect()
				}
			},
			{ rootMargin: "500px 0px" },
		)
		observer.observe(panel)
		return () => observer.disconnect()
	}, [])
	const [read, readAhead] = useReducer((n: number) => n + 1, 0)
	useEffect(() => {
		if (!near || run.view !== "duel" || !run.pair) return
		const controller = new AbortController()
		for (const side of ["left", "right"] as const) {
			const next = afterChoice(run, side)
			if (!next) continue
			const input = recsInputOf(
				next.chosen.map((candidate) => candidate.key),
				next.against,
			)
			const url = recsUrl(input)
			if (ahead.current.has(url)) continue
			fetchRecs(input, controller.signal)
				.then(async (data) => {
					ahead.current.set(url, data.titles)
					await needFacts(data.titles.map(recKey))
					readAhead()
				})
				.catch(() => {})
		}
		return () => controller.abort()
	}, [near, run, afterChoice, needFacts])
	// The pair each outcome would deal: its posters are fetched before the visitor chooses.
	const warmed = useRef(new Set<string>())
	useEffect(() => {
		if (!near || run.view !== "duel" || !run.pair) return
		for (const side of ["left", "right"] as const) {
			const next = afterChoice(run, side)
			if (!next || next.chosen.length % ENOUGH === 0) continue
			const url = recsUrl(
				recsInputOf(
					next.chosen.map((candidate) => candidate.key),
					next.against,
				),
			)
			if (!ahead.current.has(url)) continue
			const pair = deal(next)
			for (const candidate of pair ? [pair.left, pair.right] : []) {
				const src = tmdbImageUrl(candidate.title.poster_path, DUEL_POSTER)
				if (warmed.current.has(src)) continue
				warmed.current.add(src)
				const image = new Image()
				image.decoding = "async"
				image.src = src
			}
		}
		// `read` and `known` move when an outcome or its facts arrive.
	}, [near, run, read, known, afterChoice, deal])

	const choose = useCallback(
		(side: "left" | "right") =>
			setRun((was) => {
				if (was.view !== "duel") return was
				const next = afterChoice(was, side)
				if (!next) return was
				// The duel rests after every five choices; the pair after them is dealt when the visitor goes on.
				if (next.chosen.length % ENOUGH === 0) return { ...was, ...next, pair: null, view: "enough" }
				const pair = deal(next)
				return pair
					? { ...was, ...next, pair, dealt: [...next.dealt, pair.left.key, pair.right.key], turn: was.turn + 1 }
					: { ...was, ...next, pair: null, view: "dry" }
			}),
		[afterChoice, deal],
	)

	const skip = useCallback(
		() =>
			setRun((was) => {
				if (was.view !== "duel" || !was.pair) return was
				const next = { ...was, passed: [...was.passed, was.pair.left.key, was.pair.right.key] }
				const pair = deal(next)
				if (pair) return { ...next, pair, dealt: [...next.dealt, pair.left.key, pair.right.key], turn: was.turn + 1 }
				// Nothing left to ask: with choices made the picks stand; without any, the duel starts over.
				return next.chosen.length ? { ...next, pair: null, view: "dry" } : startRun(was.epoch + 1, seed, aboveSet)
			}),
		[deal, seed, aboveSet],
	)

	const keepGoing = useCallback(
		() =>
			setRun((was) => {
				if (was.view !== "enough") return was
				const pair = deal(was)
				return pair
					? { ...was, pair, view: "duel", dealt: [...was.dealt, pair.left.key, pair.right.key], turn: was.turn + 1 }
					: { ...was, view: "dry" }
			}),
		[deal],
	)

	const restart = useCallback(
		() => setRun((was) => startRun(was.epoch + 1, seed, aboveSet)),
		[seed, aboveSet],
	)

	// The results above changed (a roll) and now hold a title of the pair on show: another pair takes its place.
	useEffect(() => {
		setRun((was) => {
			if (!was.pair || (!aboveSet.has(was.pair.left.key) && !aboveSet.has(was.pair.right.key))) return was
			const dealt = was.dealt.filter((key) => key !== was.pair?.left.key && key !== was.pair?.right.key)
			if (!was.chosen.length) return startRun(was.epoch, seed, aboveSet)
			const pair = deal({ ...was, dealt })
			return pair
				? { ...was, pair, dealt: [...dealt, pair.left.key, pair.right.key] }
				: { ...was, pair: null, view: "dry" }
		})
	}, [aboveSet, deal, seed])

	const picks = useMemo(() => {
		const hidden = new Set<RecKey>([...run.dealt, ...aboveSet])
		return shownOf(recs.titles, hidden)
	}, [recs.titles, run.dealt, aboveSet])

	const learned = useMemo(
		() => learnedFrom(facts.current, chosenKeys, run.against),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `known` moves when facts arrive
		[chosenKeys, run.against, known],
	)

	return {
		pair: run.pair,
		view: run.view,
		turn: run.turn,
		chosen: run.chosen,
		step: run.view === "enough" ? ENOUGH : run.chosen.length % ENOUGH,
		picks,
		stale: recs.stale || (recs.loading && run.chosen.length > 0),
		failed: recs.failed,
		learned,
		choose,
		skip,
		keepGoing,
		restart,
	}
}

export type { Candidate, Learned, Pair, SparkTitle }

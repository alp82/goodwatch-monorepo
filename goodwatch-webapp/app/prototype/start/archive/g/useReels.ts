// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant g: the machine's state.
// One spark is on show, and its ingredients stand on three reels (mood, story, kind). The dice goes through the
// server's deal in order (a member's own sparks taking turns with it), then through new deals that leave out
// everything seen: with nothing kept this is variant b's roll. A reel can be kept: the rolls then come from the
// blends that hold every kept ingredient. A reel can be nudged on its own: it steps to its next word that makes a real
// blend with the other two (routes/prototype.start-g-reels.ts says which do), or to "any". Every landing is a spark the
// kit's endpoint answered with posters; a blend that turns out thin is skipped.
import { type MutableRefObject, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { type Spark, type SparkPart, newSeed } from "~/prototype/start/kit"
import {
	type Choices,
	MIN_LANDING,
	NO_SLOTS,
	ON_STAGE,
	REELS,
	type Slots,
	fetchChoices,
	fetchDeal,
	fetchSpark,
	mediaOf,
	partOfToken,
	place,
	rollOrder,
	shuffled,
	tokensOf,
	warmPosters,
} from "./model"

export type Dir = 1 | -1
type Three<T> = readonly [T, T, T]

/** What is kept: the tokens, and the blends that hold them all, in the order they will be rolled. */
type Hold = { key: string; queue: string[] | null }

export interface Machine {
	/** The spark on show; null only while the server has no sparks yet. */
	spark: Spark | null
	/** Its ingredients on the reels. */
	slots: Slots
	/** How often each reel has turned, and which way it turned last. */
	spins: Three<number>
	dirs: Three<Dir>
	/** The spark on show came from a nudge of this reel, not from the dice. */
	dialed: { reel: number; dir: Dir } | null
	/** Every spark shown so far, in the order it first came up (the one on show among them). */
	visited: Spark[]
	/** How many times the spark on show changed: 0 is the server's. */
	turn: number
	/** How many of those were rolls of the dice (or picks from the trail), not nudges. */
	rolls: number
	kept: Three<boolean>
	keptParts: SparkPart[]
	/** Something is kept and the spark on show is the last one with it: the next roll lets it go. */
	lastKept: boolean
	/** A roll was asked for and its spark is still on its way. */
	busy: boolean
	/** A reel was nudged and its landing is still on its way. */
	nudging: { reel: number; dir: Dir } | null
	canKeep(reel: number): boolean
	canNudge(reel: number): boolean
	roll(): void
	/** Shows a spark picked by name (one of the trail). */
	show(spark: Spark): void
	toggleKeep(reel: number): void
	nudge(reel: number, dir: Dir): void
	/** Reads ahead what a nudge of this reel would land on. */
	warm(reel: number, dir: Dir): void
}

type Shown = {
	spark: Spark | null
	slots: Slots
	spins: Three<number>
	dirs: Three<Dir>
	dialed: { reel: number; dir: Dir } | null
	visited: Spark[]
	turn: number
	rolls: number
}

const NO_LOCKS: Three<boolean> = [false, false, false]
const mod = (n: number, by: number) => ((n % by) + by) % by
const three = <T>(of: (reel: number) => T): Three<T> => [of(0), of(1), of(2)]

/** A reel's stops in order: "any" first (when the other reels make a blend alone), then its words. */
type Stop = { id: string; token: string | null }
function stopsOf(choices: Choices, reel: number): Stop[] {
	const words = choices.reels[REELS[reel].key] ?? []
	return [
		...(choices.any ? [{ id: choices.any.id, token: null }] : []),
		...words.map((choice) => ({ id: choice.id, token: choice.token })),
	]
}

export function useReels(
	deal: readonly Spark[],
	/** The spark the address asks for (`?spark=`). */
	asked: string | null,
	/** Called right before the spark on show changes (the results freeze their posters for the hand-over). */
	before: MutableRefObject<(() => void) | null>,
): Machine {
	// The first deal only: a later read of the loader doesn't take the page away from under the visitor.
	const [order] = useState(() => rollOrder(deal))
	const [shown, setShown] = useState<Shown>(() => {
		const first = order.find((spark) => spark.id === asked) ?? order[0] ?? null
		return {
			spark: first,
			slots: first ? place(tokensOf(first.id)) : NO_SLOTS,
			spins: [0, 0, 0],
			dirs: [1, 1, 1],
			dialed: null,
			visited: first ? [first] : [],
			turn: 0,
			rolls: 0,
		}
	})
	const [queue, setQueue] = useState<string[]>(() => order.map((spark) => spark.id))
	const [locks, setLocks] = useState<Three<boolean>>(NO_LOCKS)
	const [hold, setHold] = useState<Hold | null>(null)
	const [busy, setBusy] = useState(false)
	const [nudging, setNudging] = useState<{ reel: number; dir: Dir } | null>(null)
	const [tick, arrived] = useReducer((n: number) => n + 1, 0)

	const known = useRef(new Map<string, Spark>(order.map((spark) => [spark.id, spark])))
	const asking = useRef(new Map<string, Promise<Spark | null>>())
	const gone = useRef(new Set<string>())
	const warmed = useRef(new Set<string>())
	const dealing = useRef(false)
	const choices = useRef(new Map<string, Choices>())
	const choosing = useRef(new Map<string, Promise<Choices>>())
	/** Moves with every landing: a nudge that was on its way when something else landed is dropped. */
	const ticket = useRef(0)

	const { spark, slots } = shown
	const kept = useMemo(() => three((reel) => locks[reel] && slots[reel] !== null), [locks, slots])
	const keptTokens = useMemo(() => slots.filter((token, reel) => token && kept[reel]) as string[], [slots, kept])
	const keptKey = keptTokens.join(",")

	const seen = useMemo(() => new Set(shown.visited.map((s) => s.id)), [shown.visited])
	// `tick` moves when a spark arrived or turned out to be gone: the lists are read again then.
	const fromHold = useMemo(
		() => (hold?.queue ? hold.queue.filter((id) => !seen.has(id) && !gone.current.has(id)) : []),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[hold, seen, tick],
	)
	const fromDeal = useMemo(
		() => queue.filter((id) => !seen.has(id) && !gone.current.has(id)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[queue, seen, tick],
	)
	const holding = keptKey !== "" && hold?.key === keptKey
	// The kept ingredients' blends while there are any; after the last one, the deal goes on.
	const lastKept = holding && hold.queue !== null && fromHold.length === 0
	const waitingForHold = keptKey !== "" && (!holding || hold.queue === null)
	const upcoming = keptKey !== "" && !lastKept ? fromHold : fromDeal
	const next = waitingForHold
		? []
		: upcoming
				.slice(0, 3)
				.flatMap((id) => known.current.get(id) ?? [])
				.slice(0, 2)

	/** A spark by id, read once: null when the endpoint doesn't know it or it has too few posters to land on. */
	const read = useCallback((id: string): Promise<Spark | null> => {
		const have = known.current.get(id)
		if (have) return Promise.resolve(have)
		if (gone.current.has(id)) return Promise.resolve(null)
		const going = asking.current.get(id)
		if (going) return going
		const request = fetchSpark(id)
			.then((found) => {
				if (found && found.titles.length >= MIN_LANDING) {
					known.current.set(id, found)
					return found
				}
				gone.current.add(id)
				return null
			})
			.catch(() => null)
			.finally(() => {
				asking.current.delete(id)
				arrived()
			})
		asking.current.set(id, request)
		return request
	}, [])

	/** What the reels asked for can land on while `keep` stays, read once per question. */
	const ask = useCallback((media: string, keep: readonly string[], reels: readonly number[]): Promise<Choices> => {
		const key = `${media}|${keep.join(",")}|${reels.join(",")}`
		const have = choices.current.get(key)
		if (have) return Promise.resolve(have)
		const going = choosing.current.get(key)
		if (going) return going
		const request = fetchChoices(
			media,
			keep,
			reels.map((reel) => REELS[reel].key),
		)
			.then((data) => {
				choices.current.set(key, data)
				arrived()
				return data
			})
			.finally(() => choosing.current.delete(key))
		choosing.current.set(key, request)
		return request
	}, [])
	const others = (reel: number) => slots.filter((token, at) => token && at !== reel) as string[]
	const stopsNow = (reel: number): Stop[] | null => {
		if (!spark) return null
		const data = choices.current.get(`${mediaOf(spark.id)}|${others(reel).join(",")}|${reel}`)
		return data ? stopsOf(data, reel) : null
	}

	const go = useCallback(
		(to: Spark, how: { nudged: { reel: number; token: string | null; dir: Dir } } | { locks: Three<boolean> }) => {
			before.current?.()
			ticket.current++
			setBusy(false)
			setNudging(null)
			setShown((s) => {
				const tokens = tokensOf(to.id)
				if ("nudged" in how) {
					const { reel, token, dir } = how.nudged
					// One crumb for a run of nudges: the blend being dialed in replaces the one before it.
					const dialing = s.dialed && s.spark && s.visited[s.visited.length - 1]?.id === s.spark.id
					const trail = dialing ? s.visited.slice(0, -1) : s.visited
					return {
						spark: to,
						slots: place(tokens, s.slots, token ? { reel, token } : null),
						spins: three((at) => s.spins[at] + (at === reel ? 1 : 0)),
						dirs: three((at) => (at === reel ? dir : s.dirs[at])),
						dialed: { reel, dir },
						visited: trail.some((v) => v.id === to.id) ? trail : [...trail, to],
						turn: s.turn + 1,
						rolls: s.rolls,
					}
				}
				// A roll: the kept reels stand still, every other reel turns.
				const held = three((reel) => (how.locks[reel] ? s.slots[reel] : null))
				return {
					spark: to,
					slots: place(tokens, held),
					spins: three((reel) => s.spins[reel] + (how.locks[reel] ? 0 : 1)),
					dirs: [1, 1, 1],
					dialed: null,
					visited: s.visited.some((v) => v.id === to.id) ? s.visited : [...s.visited, to],
					turn: s.turn + 1,
					rolls: s.rolls + 1,
				}
			})
		},
		[before],
	)

	// The address may ask for a spark that isn't in the deal (a blend dialed in on the reels, or one from a later
	// deal): the server showed the deal's first, and the page rolls to the one asked for.
	useEffect(() => {
		if (!asked || known.current.has(asked)) return
		let off = false
		read(asked).then((found) => {
			if (!found || off) return
			before.current?.()
			setShown((s) =>
				s.turn > 0
					? s
					: {
							spark: found,
							slots: place(tokensOf(found.id)),
							spins: three((reel) => s.spins[reel] + 1),
							dirs: [1, 1, 1],
							dialed: null,
							visited: [found],
							turn: 1,
							rolls: 1,
						},
			)
		})
		return () => {
			off = true
		}
	}, [asked, before, read])

	// What is kept decides where the rolls come from: the pool's sparks with every kept ingredient first (they have
	// their own names), then every blend of them with one more word, then the kept ingredients alone.
	const media = spark ? mediaOf(spark.id) : "movies"
	useEffect(() => {
		if (!keptKey) {
			setHold(null)
			return
		}
		if (hold?.key === keptKey) return
		let off = false
		const tokens = keptKey.split(",")
		const free = [0, 1, 2].filter((reel) => !kept[reel])
		setHold({ key: keptKey, queue: null })
		ask(media, tokens, free)
			.then((data) => {
				if (off) return
				const pool = new Set(data.pool)
				const blends = free.flatMap((reel) => (data.reels[REELS[reel].key] ?? []).map((choice) => choice.id))
				const alone = data.any ? [data.any.id] : []
				const rest = [...new Set([...blends, ...alone])].filter((id) => !pool.has(id))
				setHold({ key: keptKey, queue: [...shuffled(data.pool), ...shuffled(rest)] })
			})
			.catch(() => {
				if (!off) setHold({ key: keptKey, queue: [] })
			})
		return () => {
			off = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- one read per set of kept ingredients
	}, [keptKey])

	// The next sparks are read before they are rolled.
	useEffect(() => {
		if (waitingForHold) return
		for (const id of upcoming.slice(0, keptKey ? 2 : 3)) void read(id)
	})

	// Their posters too, so a roll lands on pictures.
	useEffect(() => {
		for (const ahead of next) {
			if (warmed.current.has(ahead.id)) continue
			warmed.current.add(ahead.id)
			warmPosters(ahead, ON_STAGE - 7)
		}
	})

	// A new deal before this one runs out, without anything seen or already waiting.
	const waiting = fromDeal.length
	useEffect(() => {
		if (waiting >= 4 || dealing.current) return
		dealing.current = true
		fetchDeal({ seed: newSeed(), count: 14, exclude: [...seen, ...queue] })
			.then((sparks) => {
				const fresh = sparks.filter((s) => !seen.has(s.id))
				for (const s of fresh) known.current.set(s.id, s)
				if (fresh.length) setQueue((q) => [...q.filter((id) => !seen.has(id)), ...fresh.map((s) => s.id)])
				// Everything has been seen: the trail starts over, and every spark may come again.
				else setShown((s) => ({ ...s, visited: s.spark ? [s.spark] : [] }))
			})
			.catch(() => {})
			.finally(() => {
				dealing.current = false
			})
		// eslint-disable-next-line react-hooks/exhaustive-deps -- one deal per shortage
	}, [waiting])

	// What each reel could step to from here, read once the landing has settled: the steppers know their stops.
	const spot = spark ? `${spark.id}|${slots.join(",")}` : ""
	useEffect(() => {
		if (!spark) return
		const timer = window.setTimeout(() => {
			for (const reel of [0, 1, 2]) void ask(mediaOf(spark.id), others(reel), [reel]).catch(() => {})
		}, 320)
		return () => window.clearTimeout(timer)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- one read per landing
	}, [spot])

	const roll = useCallback(() => {
		if (!next[0]) {
			setBusy(true)
			return
		}
		// The last blend with the kept ingredients has been shown: the roll lets them go.
		if (lastKept) setLocks(NO_LOCKS)
		go(next[0], { locks: lastKept ? NO_LOCKS : kept })
	}, [next, kept, lastKept, go])

	// A roll that waited for its spark (and the first spark of all, when the server had none yet).
	useEffect(() => {
		if ((busy || !shown.spark) && next[0]) roll()
	})

	const show = useCallback(
		(to: Spark) => {
			if (to.id === spark?.id) return
			known.current.set(to.id, to)
			// A spark without a kept ingredient lets them all go.
			const tokens = tokensOf(to.id)
			const keeps = keptTokens.every((token) => tokens.includes(token))
			if (!keeps) setLocks(NO_LOCKS)
			go(to, { locks: keeps ? kept : NO_LOCKS })
		},
		[spark, kept, keptTokens, go],
	)

	const canKeep = (reel: number) => slots[reel] !== null && (kept[reel] || keptTokens.length < 2)
	const toggleKeep = (reel: number) => {
		if (!canKeep(reel)) return
		setBusy(false)
		setLocks((was) => three((at) => (at === reel ? !kept[reel] : was[at] && slots[at] !== null)))
	}

	/** The stop a nudge of this reel lands on, the first in that direction that has posters. */
	const stepFrom = async (reel: number, dir: Dir, from: Spark, at: Slots): Promise<{ to: Spark; token: string | null } | null> => {
		const keep = at.filter((token, i) => token && i !== reel) as string[]
		const stops = stopsOf(await ask(mediaOf(from.id), keep, [reel]), reel)
		if (stops.length < 2 && stops[0]?.id === from.id) return null
		const here = stops.findIndex((stop) => stop.token === at[reel])
		const start = here >= 0 ? here : dir > 0 ? -1 : 0
		for (let step = 1; step <= stops.length; step++) {
			const stop = stops[mod(start + dir * step, stops.length)]
			if (stop.id === from.id) return null
			const to = await read(stop.id)
			if (to) return { to, token: stop.token }
		}
		return null
	}

	const nudge = (reel: number, dir: Dir) => {
		if (!spark || kept[reel]) return
		const mine = ++ticket.current
		setBusy(false)
		setNudging({ reel, dir })
		stepFrom(reel, dir, spark, slots)
			.then((landing) => {
				if (ticket.current !== mine) return
				if (!landing) return setNudging(null)
				go(landing.to, { nudged: { reel, token: landing.token, dir } })
			})
			.catch(() => {
				if (ticket.current === mine) setNudging(null)
			})
	}

	const warm = (reel: number, dir: Dir) => {
		if (!spark || kept[reel]) return
		stepFrom(reel, dir, spark, slots)
			.then((landing) => {
				if (!landing || warmed.current.has(landing.to.id)) return
				warmed.current.add(landing.to.id)
				warmPosters(landing.to, 14)
			})
			.catch(() => {})
	}

	// After a nudge, the next stop the same way is read ahead: stepping on through a reel stays quick.
	const dialed = shown.dialed
	useEffect(() => {
		if (!dialed) return
		const timer = window.setTimeout(() => warm(dialed.reel, dialed.dir), 450)
		return () => window.clearTimeout(timer)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once per dialed landing
	}, [spot])

	// A reel that came to rest empty is no longer kept.
	useEffect(() => {
		if (locks.some((locked, reel) => locked && slots[reel] === null))
			setLocks((was) => three((reel) => was[reel] && slots[reel] !== null))
	}, [locks, slots])

	const canNudge = (reel: number) => {
		if (!spark || kept[reel]) return false
		const stops = stopsNow(reel)
		// Until the reel's stops are known it may turn; a reel whose only stop is where it stands stays put.
		return !stops || stops.some((stop) => stop.id !== spark.id && !gone.current.has(stop.id))
	}

	return {
		spark,
		slots,
		spins: shown.spins,
		dirs: shown.dirs,
		dialed: shown.dialed,
		visited: shown.visited,
		turn: shown.turn,
		rolls: shown.rolls,
		kept,
		keptParts: spark ? keptTokens.flatMap((token) => partOfToken(spark, token) ?? []) : [],
		lastKept,
		busy,
		nudging,
		canKeep,
		canNudge,
		roll,
		show,
		toggleKeep,
		nudge,
		warm,
	}
}

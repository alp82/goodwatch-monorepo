// The roll's state. One roll is on show. The rolls go through the page's deal in order (a guest's page, stored and
// shared, deals anew in the browser right after hydration; a member's own rolls come mixed into theirs), then through
// new deals that leave out everything seen. While a tag is kept, the rolls come from deals that
// keep it (asked for when the tag's menu is about to open, so "Keep while rolling" knows whether there are any). A roll can also be shown by hand: one the visitor made by changing a tag, or one of the
// trail. Rolls of the deal come without their titles (all but the first): the next few are read ahead of the roll
// that shows them, with their first posters, so a roll lands on pictures.
import {
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
	useSyncExternalStore,
} from "react"
import { type Roll, type RollTag } from "~/domain/start-roll/roll"
import { onFirstInteraction } from "~/utils/first-interaction"
import useLocale from "~/utils/locale"
import { fetchDeal, fetchRoll, newSeed } from "./api"
import { loadPosters } from "./browser"
import {
	GUEST_LAYOUT,
	arrivalRoll,
	arrivedBefore,
	keptTagOf,
	sameTag,
	tokenOfTag,
	upcomingRolls,
} from "./roll-model"
import {
	isReload,
	noteArrival,
	readArrivals,
	readRollLocation,
	readRollReturn,
	saveRollReturn,
} from "./roll-return"

export type KeptTag = {
	/** The kept tag's id token: "mood-funny". */
	token: string
	/** As the deal asks for it: "movies.mood-funny". */
	keep: string
	tag: RollTag
	/** The rolls dealt with it, in the order they will be rolled. */
	queue: string[]
}

export interface RollState {
	/** The roll on show; null only while the server has none yet (its pool is still warming). */
	roll: Roll | null
	/** Every roll shown so far, in the order it first came up (the one on show among them). */
	visited: Roll[]
	/** How many times the roll on show changed: 0 is the server's. */
	turn: number
	kept: KeptTag | null
	/** A tag is kept and the roll on show is the last one with it: the next roll lets it go. */
	lastKept: boolean
	/** A roll was asked for and it is still on its way. */
	busy: boolean
	/** Other rolls keep this tag, so the rolls can keep it (known once `needKeep` has been answered). */
	canKeep(tag: RollTag): boolean
	/** A tag's menu is about to open: the rolls that would keep it are dealt. */
	needKeep(tag: RollTag): void
	next(): void
	/** Shows a roll picked by hand: a tag's choice, or one of the trail. */
	show(roll: Roll): void
	/** A roll shown before its titles were known (a tag's choice) has arrived whole. */
	fill(roll: Roll): void
	toggleKeep(tag: RollTag): void
}

type Shown = { roll: Roll | null; visited: Roll[]; turn: number }

/** A new deal is asked for when fewer rolls than this are waiting. */
const DEAL_BELOW = 4
const DEAL_SIZE = 14
/** A deal that keeps a tag. */
const KEEP_SIZE = 12
/** How many rolls are read ahead, and how many posters of each. */
const AHEAD = 3
const AHEAD_POSTERS = 8
/** ms between two tries for a first deal while the server's pool warms. */
const WARMING_RETRY = 2500
/** A visitor further down the page than this (px) keeps the roll they arrived on. */
const ARRIVAL_SCROLL = 40

const subscribeNever = () => () => {}
/** False while the server's HTML is being hydrated, true for a page that mounts in the browser. */
const useMountsInBrowser = () =>
	useSyncExternalStore(
		subscribeNever,
		() => true,
		() => false,
	)

const whole = (roll: Roll | undefined): roll is Roll => !!roll && roll.titles.length > 0

export function useRoll(
	deal: readonly Roll[],
	/** A member's open tab, kept with the roll for this history entry. */
	tab: string | null = null,
	/**
	 * `shared`: the page's HTML is stored and shared (a guest's), so its deal is the same for everyone for half an hour:
	 * the page deals its own right after hydration and rolls through that.
	 */
	{ shared = false }: { shared?: boolean } = {},
): RollState & {
	/** The tab this history entry had open, on the way back to it. */ returnTab: string | null
} {
	const inBrowser = useMountsInBrowser()
	const { language } = useLocale().locale
	// The first deal only: a later read of the loader doesn't take the page away from under the visitor.
	const [order] = useState(() => [...deal])
	// The page starts on the deal's first roll: the server's HTML does, and its hydration must. A page that mounts in
	// the browser on the way back to its history entry starts on what the entry holds. What else the browser remembers
	// (the rolls it already arrived on) comes in an effect, for both.
	const [returned] = useState(() => (inBrowser ? readRollReturn() : null))
	const [shown, setShown] = useState<Shown>(() => ({
		roll: returned?.roll ?? order[0] ?? null,
		visited: [],
		turn: 0,
	}))
	const [returnTab, setReturnTab] = useState<string | null>(returned?.tab ?? null)
	const [queue, setQueue] = useState<string[]>(() => order.map((roll) => roll.id))
	const [kept, setKept] = useState<KeptTag | null>(null)
	/** The rolls dealt to keep a tag, by kept tag ("movies.mood-funny"). */
	const [keepable, setKeepable] = useState<ReadonlyMap<string, string[]>>(() => new Map())
	const [busy, setBusy] = useState(false)
	const [locationReady, setLocationReady] = useState(false)
	/** The roll that is shown in place of the one on show as soon as its titles are there. */
	const [wanted, setWanted] = useState<string | null>(null)
	/** Every roll the page has heard of, by id; whole once its titles were read. */
	const [known, setKnown] = useState<ReadonlyMap<string, Roll>>(
		() => new Map(order.map((roll) => [roll.id, roll])),
	)
	/** Ids that turned out not to be rolls (any more), or couldn't be read. */
	const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())
	/** The page's own deal has come (or isn't needed): until then nothing of the shared deal is read ahead. */
	const [dealt, setDealt] = useState(!shared)
	const asking = useRef(new Set<string>())
	const warmed = useRef(new Set<string>())
	const dealing = useRef(false)

	const visited = useMemo(
		() =>
			shown.roll && !shown.visited.some((roll) => roll.id === shown.roll?.id)
				? [...shown.visited, shown.roll]
				: shown.visited,
		[shown],
	)
	const seen = useMemo(() => new Set(visited.map((roll) => roll.id)), [visited])
	const upcoming = useMemo(
		() => upcomingRolls({ queue, kept: kept?.queue ?? null, seen, gone }),
		[queue, kept, seen, gone],
	)
	/** The next rolls that are whole, in rolling order: the first is what a roll shows. */
	const ready = useMemo(
		() =>
			upcoming.ids.slice(0, AHEAD).flatMap((id) => {
				const roll = known.get(id)
				return whole(roll) ? [roll] : []
			}),
		[upcoming, known],
	)
	// What the callbacks read as it stands when they run.
	const now = useRef({ known, gone, seen, queue, language, roll: shown.roll })
	now.current = { known, gone, seen, queue, language, roll: shown.roll }

	/** A roll the page has heard of: what is known whole stays whole. */
	const learn = useCallback((roll: Roll) => {
		setKnown((was) => {
			const had = was.get(roll.id)
			if (had && had.titles.length >= roll.titles.length) return was
			return new Map(was).set(roll.id, had ? { ...had, ...roll } : roll)
		})
	}, [])

	/** Shows a roll. `instead`: in place of the one on show, which then never counts as rolled. */
	const go = useCallback((roll: Roll, instead = false) => {
		setBusy(false)
		setWanted(null)
		setShown((was) => ({
			roll,
			visited:
				!instead && was.roll && !was.visited.some((seen) => seen.id === was.roll?.id)
					? [...was.visited, was.roll]
					: was.visited,
			turn: was.turn + 1,
		}))
	}, [])

	/** Reads a roll's titles once, however often it is asked for. */
	const read = useCallback(
		(id: string) => {
			if (whole(now.current.known.get(id)) || asking.current.has(id) || now.current.gone.has(id))
				return
			asking.current.add(id)
			const lost = () => setGone((was) => new Set(was).add(id))
			fetchRoll(id, now.current.language)
				.then((roll) => {
					if (whole(roll ?? undefined)) learn(roll as Roll)
					else lost()
				})
				.catch(lost)
				.finally(() => {
					asking.current.delete(id)
				})
		},
		[learn],
	)

	// The rolls that would keep a tag are dealt when its menu is about to open, once a tag (and again while a kept tag
	// runs low). The last id left out is the roll on show: the deal's first roll shares no other tag with it.
	const keepAsked = useRef(new Set<string>())
	const dealKept = useCallback(
		(keep: string, also: readonly string[] = [], id = now.current.roll?.id) => {
			const { seen: seenNow, queue: queueNow, language: languageNow } = now.current
			return fetchDeal({
				seed: newSeed(),
				count: KEEP_SIZE,
				exclude: [...queueNow, ...also, ...seenNow, ...(id ? [id] : [])],
				language: languageNow,
				keep,
			}).then((rolls) => {
				for (const roll of rolls) learn(roll)
				return rolls.map((roll) => roll.id)
			})
		},
		[learn],
	)
	// An explicit URL takes precedence over the history entry and fresh deals. Otherwise the history entry restores
	// a Back navigation, and fresh visits still get a new deal when they have already seen the first roll.
	const settled = useRef(false)
	const first = shown.roll
	useEffect(() => {
		if (settled.current) return
		settled.current = true
		const requested = readRollLocation(window.location.search)
		const reload = isReload()
		const held = returned ?? (requested || !reload ? readRollReturn() : null)
		if (held?.tab && !reload) setReturnTab(held.tab)
		if (requested) {
			setBusy(true)
			const restore = async () => {
				try {
					const saved = held?.roll ?? order.find((roll) => roll.id === requested.id)
					const roll = whole(saved) ? saved : await fetchRoll(requested.id, now.current.language)
					if (!roll) return
					learn(roll)
					const { keep } = requested
					const tag = keep ? roll.tags.find((item) => keptTagOf(roll, item) === keep) : null
					const token = tag ? tokenOfTag(roll, tag) : null
					if (keep && tag && token) {
						const ids = await dealKept(keep, [], roll.id).catch(() => [])
						setKept({ keep, tag, token, queue: ids })
						if (ids.length) {
							keepAsked.current.add(keep)
							setKeepable((was) => new Map(was).set(keep, ids))
						}
					}
					if (roll.id !== first?.id || !whole(first ?? undefined)) go(roll, true)
				} catch {
					// A roll that can no longer be loaded leaves the page's deal in place.
				} finally {
					setBusy(false)
					setDealt(true)
					setLocationReady(true)
				}
			}
			void restore()
			return
		}
		setLocationReady(true)
		if (held) {
			setDealt(true)
			if (held.roll.id !== first?.id && whole(held.roll)) {
				learn(held.roll)
				go(held.roll, true)
			}
			return
		}
		const arrivals = readArrivals()
		const moving =
			!!first && arrivedBefore(first.id, arrivals, shared) && window.scrollY < ARRIVAL_SCROLL
		const arrive = (from: readonly Roll[]) => {
			const fresh = moving ? arrivalRoll(first, from, arrivals, shared) : null
			if (fresh) {
				noteArrival(fresh.id)
				setBusy(true)
				setWanted(fresh.id)
				read(fresh.id)
				return
			}
			if (moving) setBusy(false)
			if (first) noteArrival(first.id)
		}
		// Without a first roll the server had none yet: the page's next deal comes as for any page.
		if (!shared || !first) {
			setDealt(true)
			arrive(order)
			return
		}
		if (moving) setBusy(true)
		fetchDeal({
			seed: newSeed(),
			count: DEAL_SIZE,
			// The last left out is the roll before the deal's first: the roll on show.
			exclude: [...arrivals.filter((id) => id !== first.id), first.id],
			language: now.current.language,
		})
			.then((rolls) => {
				for (const roll of rolls) learn(roll)
				if (rolls.length) setQueue(rolls.map((roll) => roll.id))
				arrive(rolls.length ? rolls : order)
			})
			.catch(() => arrive(order))
			.finally(() => setDealt(true))
	}, [returned, first, order, shared, learn, go, read, dealKept])

	// Only write once an incoming roll and its lock have had a chance to restore.
	useEffect(() => {
		if (locationReady && shown.roll) saveRollReturn({ roll: shown.roll, tab }, kept?.keep ?? null)
	}, [locationReady, shown.roll, tab, kept?.keep])

	const needKeep = useCallback(
		(tag: RollTag) => {
			const roll = now.current.roll
			const keep = roll ? keptTagOf(roll, tag) : null
			if (!keep || keepAsked.current.has(keep)) return
			keepAsked.current.add(keep)
			dealKept(keep)
				.then((ids) => setKeepable((was) => new Map(was).set(keep, ids)))
				.catch(() => {
					keepAsked.current.delete(keep)
				})
		},
		[dealKept],
	)

	// The next rolls are read before they are rolled, and their first posters with them.
	useEffect(() => {
		if (!dealt) return
		for (const id of upcoming.ids.slice(0, AHEAD)) read(id)
	}, [dealt, upcoming, read])
	// Warming images has no UI state. A pointerdown must not render the whole start page.
	useEffect(() => {
		let active = true
		onFirstInteraction(() => {
			if (!active) return
			for (const roll of ready.slice(0, 2)) {
				if (warmed.current.has(roll.id)) continue
				warmed.current.add(roll.id)
				void loadPosters(roll.titles.slice(0, AHEAD_POSTERS), GUEST_LAYOUT.sizes, 0)
			}
		})
		return () => {
			active = false
		}
	}, [ready])

	// A new deal before this one runs out, without anything seen or already waiting. While the server has no rolls
	// at all (its pool is warming), the deal is asked for again every few seconds.
	const waiting = useMemo(
		() => upcomingRolls({ queue, kept: null, seen, gone }).ids.length,
		[queue, seen, gone],
	)
	const [retry, again] = useReducer((n: number) => n + 1, 0)
	useEffect(() => {
		// `retry` moves when a deal that brought nothing is to be asked for again.
		void retry
		if (!locationReady || waiting >= DEAL_BELOW || dealing.current) return
		dealing.current = true
		let timer = 0
		const { seen: seenNow, queue: queueNow, language: languageNow } = now.current
		fetchDeal({
			seed: newSeed(),
			count: DEAL_SIZE,
			exclude: [...seenNow, ...queueNow],
			language: languageNow,
		})
			.then((rolls) => {
				const fresh = rolls.filter((roll) => !seenNow.has(roll.id))
				for (const roll of fresh) learn(roll)
				if (fresh.length)
					setQueue((was) => [
						...was.filter((id) => !seenNow.has(id)),
						...fresh.map((roll) => roll.id),
					])
				// Everything has been seen: the trail starts over, and every roll may come again.
				else if (seenNow.size) setShown((was) => ({ ...was, visited: [] }))
				else timer = window.setTimeout(again, WARMING_RETRY)
			})
			.catch(() => {
				if (!seenNow.size) timer = window.setTimeout(again, WARMING_RETRY)
			})
			.finally(() => {
				dealing.current = false
			})
		return () => window.clearTimeout(timer)
	}, [locationReady, waiting, retry, learn])

	// A kept tag running low: more rolls that keep it, until a deal brings none.
	const keptLeft = kept ? upcoming.ids.length : 0
	const keptDealing = useRef<string | null>(null)
	/** A kept tag whose last deal brought nothing new. */
	const keptDone = useRef<string | null>(null)
	useEffect(() => {
		if (!kept || upcoming.lastKept || keptLeft >= DEAL_BELOW) return
		const { keep, queue: had } = kept
		if (keptDealing.current || keptDone.current === keep) return
		keptDealing.current = keep
		dealKept(keep, had)
			.then((ids) => {
				const added = ids.filter((id) => !had.includes(id))
				if (!added.length) {
					keptDone.current = keep
					return
				}
				setKept((was) => (was?.keep === keep ? { ...was, queue: [...was.queue, ...added] } : was))
			})
			.catch(() => {
				keptDone.current = keep
			})
			.finally(() => {
				keptDealing.current = null
			})
	}, [kept, keptLeft, upcoming.lastKept, dealKept])

	const nextReady = ready[0] ?? null
	const lastKept = upcoming.lastKept
	const advance = useCallback(() => {
		if (!locationReady) return
		if (!nextReady) {
			// The next rolls are still being read: the first to arrive is shown.
			setBusy(true)
			return
		}
		// The last roll with the kept tag has been shown: the roll lets it go.
		if (lastKept) setKept(null)
		go(nextReady)
	}, [locationReady, nextReady, lastKept, go])

	// Only an explicit press can wait for restoration. The automatic busy/empty check below
	// also runs while restoring a shared roll and must never queue a second roll.
	const [pressed, setPressed] = useState(false)
	const next = useCallback(() => {
		if (!locationReady || !dealt || wanted) {
			setPressed(true)
			return
		}
		advance()
	}, [locationReady, dealt, wanted, advance])

	// A roll that waited for its titles: the one this browser arrives on instead of the deal's first, a roll asked for
	// while the next ones were still being read, and the first roll of all when the server had none yet.
	const wantedRoll = wanted ? known.get(wanted) : undefined
	const wantedGone = !!wanted && gone.has(wanted)
	const none = !shown.roll
	useEffect(() => {
		if (wanted) {
			if (whole(wantedRoll)) go(wantedRoll, true)
			else if (wantedGone) {
				setWanted(null)
				setBusy(false)
			}
			return
		}
		if (pressed && locationReady && dealt) {
			setPressed(false)
			advance()
		} else if ((busy || none) && nextReady) advance()
	}, [
		wanted,
		wantedRoll,
		wantedGone,
		busy,
		none,
		nextReady,
		go,
		advance,
		locationReady,
		dealt,
		pressed,
	])

	const show = useCallback(
		(roll: Roll) => {
			if (!locationReady || roll.id === shown.roll?.id) return
			setPressed(false)
			// What is known whole stays whole: a roll made from a tag's choice comes without its titles.
			const had = now.current.known.get(roll.id)
			const full = had && had.titles.length >= roll.titles.length ? had : roll
			learn(full)
			// A roll without the kept tag lets it go.
			if (kept && !full.tags.some((tag) => keptTagOf(full, tag) === kept.keep)) setKept(null)
			go(full)
		},
		[locationReady, shown.roll, kept, go, learn],
	)

	const fill = useCallback(
		(full: Roll) => {
			if (!full.titles.length) return
			learn(full)
			setShown((was) => {
				if (was.roll?.id !== full.id || was.roll.titles.length) return was
				return { ...was, roll: { ...was.roll, ...full } }
			})
		},
		[learn],
	)

	/** The rolls dealt to keep this tag of the roll on show that haven't been shown. */
	const candidates = useCallback(
		(tag: RollTag): { keep: string; ids: string[] } | null => {
			const keep = shown.roll ? keptTagOf(shown.roll, tag) : null
			const ids = keep ? keepable.get(keep) : undefined
			return keep && ids ? { keep, ids: ids.filter((id) => !seen.has(id) && !gone.has(id)) } : null
		},
		[shown.roll, keepable, seen, gone],
	)

	const canKeep = useCallback((tag: RollTag) => !!candidates(tag)?.ids.length, [candidates])

	const toggleKeep = useCallback(
		(tag: RollTag) => {
			const roll = shown.roll
			if (!locationReady || !roll) return
			if (kept && sameTag(kept.tag, tag)) {
				setPressed(false)
				setKept(null)
				return
			}
			const token = tokenOfTag(roll, tag)
			const found = candidates(tag)
			if (!token || !found?.ids.length) return
			setPressed(false)
			setBusy(false)
			keptDone.current = null
			setKept({ token, keep: found.keep, tag, queue: found.ids })
		},
		[locationReady, shown.roll, kept, candidates],
	)

	return {
		roll: shown.roll,
		visited,
		turn: shown.turn,
		kept,
		lastKept,
		busy: busy || pressed,
		canKeep,
		needKeep,
		next,
		show,
		fill,
		toggleKeep,
		returnTab,
	}
}

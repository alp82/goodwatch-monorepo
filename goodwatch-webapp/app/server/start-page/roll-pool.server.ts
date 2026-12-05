// The start page's roll pool (docs/implementation/start-page-redesign.md), and the deal and reads of rolls. A roll is a
// Browse blend of two or three tags (roll-blends.server.ts reads one).
//
// - The dice deals from its measured table (roll-steps.server.ts, domain/start-roll/step-deal.ts): only full rolls,
//   built tag by tag. Until a process has built that table, the pool's seeded sample deals (domain/start-roll/deal.ts).
// - The pool: Browse's own curated blends and the hand-named ones (domain/start-roll/blends.ts), plus several hundred
//   blends nobody named, found by trying every combination of the tag families' patterns and keeping the ones whose
//   Browse page has enough well-known titles; each with its first titles, in memory. Built in the background, once
//   per title snapshot version and UTC day (a title's release day decides whether it is listed), by `startRollPool`
//   when a page process starts and by the first request that finds the pool out of date. A search role never builds
//   it (it serves no page).
// - While a new pool is built, the pool before it keeps dealing: nobody waits for a rebuild. Only the very first
//   build of a process has nothing to deal from: a request then waits at most POOL_BUDGET_MS and deals from what is
//   ready (the named blends come first, within the first seconds), or gets no rolls.
// - A pool roll's first titles come from memory. What the pool doesn't hold is read on demand and kept in small
//   bounded caches: a roll the dice built or a visitor made in the tag menu, and the pages of a roll's list after its
//   first titles.
import type { Ingredient, Kind } from "~/domain/browse/address"
import { FAVORITES, FEATURED, ODD } from "~/domain/browse/curated"
import { demonym } from "~/domain/browse/words"
import {
	FIRST_DECADE,
	FREE_PATTERNS,
	MIN_SHOWN,
	OBSCURE_TROPES,
	PAIR_FLOOR,
	SEARCH_FLOOR,
	SKIPPED_GENRES,
	SKIPPED_STYLES,
	SKIPPED_THEMES,
	SPOKEN_TROPES,
	TRAVELLED_COUNTRIES,
	TRIPLE_FLOOR,
	WRITTEN_BLENDS,
	WRITTEN_FLOOR,
	WRITTEN_MIN_SHOWN,
	combinationsOf,
	fairSample,
	saysTwice,
	wordOf,
} from "~/domain/start-roll/blends"
import {
	type Dealable,
	MAX_DEAL,
	type Turn,
	dealRolls,
	placeOwn,
	seededRandom,
	shuffled,
	turnOf,
} from "~/domain/start-roll/deal"
import { ROLL_PAGE, type Roll, type RollResponse, type RollTitle } from "~/domain/start-roll/roll"
import { isRollSize, parseRollId, rollId } from "~/domain/start-roll/roll-id"
import { type DealMedia, type StepDeal, dealSteps, partOf } from "~/domain/start-roll/step-deal"
import { WORD_BY_ID } from "~/domain/taste-picker"
import { TROPES } from "~/domain/tropes/catalog"
import { isCrudeTrope } from "~/domain/tropes/crude"
import { breathe } from "~/server/browse/breathe"
import type { Places } from "~/server/browse/places.server"
import { base } from "~/server/browse/rows.server"
import { ensureTropes, tropesVersion } from "~/server/browse/tropes.server"
import { processRole } from "~/server/role.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import {
	type Atlases,
	type Measure,
	canonical,
	displaysOf,
	ensureTropesOf,
	firstTitles,
	measure,
	namingAtlases,
	openAtlas,
	orderedRows,
	reaches,
	rollOf,
	rollTitleOf,
} from "./roll-blends.server"
import { type Steps, fullAs, idOf, readySteps, tableWith } from "./roll-steps.server"

/** How long a request waits for the pool of a process that has none yet. */
export const POOL_BUDGET_MS = 600
/** How long a member's page waits for their own rolls the first time (they are kept for ten minutes). */
const PERSONAL_BUDGET_MS = 900
const PERSONAL_KEEP_MS = 10 * 60_000
const PERSONAL_KEPT = 300
/** A member gets at most this many rolls of their own. */
const PERSONAL_MOST = 3
/** No title leads two rolls of a deal: this many first titles count as a roll's lead. */
const LEAD = 6
/** Rolls whose titles are read at the same time while the pool is built. */
const FILL_AT_ONCE = 4
/** An atlas keeps every card it reads, so a build worker opens a new one after this many rolls. */
const ATLAS_USES = 25
/** A failed build is tried again after this long, by the next request. */
const RETRY_MS = 30_000

/** A roll of the pool and what the pool keeps beside it. */
export interface PoolRoll extends Dealable {
	/** With its first titles. */
	roll: Roll
	/** Its tags as Browse parts, in Browse's order. */
	parts: Ingredient[]
	/** Somebody named this blend (Browse's curated ones and the hand-named ones). */
	written: boolean
	/** The titles' snapshot keys, in the order of `roll.titles`. */
	keys: number[]
}

export interface RollPool {
	key: string
	/** In a stable order once `complete`, so a deal depends on its seed alone. */
	rolls: PoolRoll[]
	byId: Map<string, PoolRoll>
	complete: boolean
}

// ---------------------------------------------------------------------------------------------------------
// The words a roll is made of

export type Vocabulary = Record<
	"mood" | "genre" | "theme" | "style" | "decade" | "country" | "trope",
	string[]
>

/** A catalog trope a roll may carry: no endings, nothing that gives a story away, no crude names. */
export const offeredTrope = (trope: { id: string; group: string | null; spoilersOff: boolean }) =>
	trope.group !== "endings" && !trope.spoilersOff && !isCrudeTrope(trope.id)

/** A kind's tag words: Browse's own places of each family, without the ones that make no shelf. */
export function vocabularyOf(atlases: Atlases, media: Kind): Vocabulary {
	const atlas = atlases[media]
	return {
		mood: atlas.catalog.mood.map((value) => value.slug),
		genre: atlas.catalog.genre
			.filter((value) => !SKIPPED_GENRES.has(value.slug))
			.map((value) => value.slug),
		theme: atlas.catalog.theme
			.filter((value) => !SKIPPED_THEMES.has(value.slug))
			.map((value) => value.slug),
		style: atlas.catalog.style
			.filter((value) => !SKIPPED_STYLES.has(value.slug))
			.map((value) => value.slug),
		decade: atlas.catalog.decade
			.filter((value) => Number(value.id) >= FIRST_DECADE[media === "show" ? "show" : "movie"])
			.map((value) => value.slug),
		// Countries with a page of their own that Browse can say as an adjective ("Japanese movies").
		country: atlas
			.members("country")
			.filter((ref) => ref.code && TRAVELLED_COUNTRIES.has(ref.code) && demonym(ref.code))
			.map((ref) => ref.slug),
		trope: TROPES.filter((trope) => offeredTrope(trope) && !OBSCURE_TROPES.has(trope.id)).map(
			(trope) => trope.slug,
		),
	}
}

// ---------------------------------------------------------------------------------------------------------
// Building

type Seed = { media: Kind; parts: Ingredient[]; label?: string }

const hasTrope = (seed: Seed) => seed.parts.some((part) => part.family === "trope")

/** The blends somebody named: Browse's curated ones (named by Browse), then the hand-named ones. */
function writtenSeeds(): Seed[] {
	const seeds: Seed[] = []
	for (const set of [FEATURED, FAVORITES, ODD])
		for (const media of ["movie", "show"] as const)
			for (const blend of set[media]) seeds.push({ media, parts: blend.parts })
	return [...seeds, ...WRITTEN_BLENDS].filter((seed) => isRollSize(seed.parts.length))
}

/**
 * The blends of a kind that nobody named and that are worth dealing: per pattern, a seeded sample of the valid
 * combinations in which no word takes over.
 */
async function freeSeeds(
	atlases: Atlases,
	media: "movie" | "show",
	taken: ReadonlySet<string>,
	seedText: string,
	measured: Map<string, Measure>,
): Promise<Seed[]> {
	const vocabulary = vocabularyOf(atlases, media)
	vocabulary.trope = vocabulary.trope.filter((slug) => SPOKEN_TROPES.has(slug))
	const out: Seed[] = []
	const ids = new Set<string>()
	for (const pattern of FREE_PATTERNS) {
		const quota = pattern[media]
		if (!quota) continue
		const floor = pattern.families.length > 2 ? TRIPLE_FLOOR : PAIR_FLOOR
		const valid: (Seed & { id: string })[] = []
		for (const picked of combinationsOf(vocabulary, pattern.families)) {
			await breathe()
			if (saysTwice(picked)) continue
			const parts = canonical(atlases, media, picked)
			if (!parts) continue
			// A roll needs a colored tag: the room is lit by it.
			if (!parts.some((part) => atlases[media].ref(part).hue)) continue
			const id = rollId(media, parts)
			if (taken.has(id) || ids.has(id)) continue
			if (!reaches(measure(atlases, media, parts, measured), floor)) continue
			valid.push({ media, parts, id })
		}
		const order = shuffled(
			valid,
			seededRandom(`${seedText}|${media}|${pattern.families.join("+")}`),
		)
		for (const seed of fairSample(order, quota)) {
			ids.add(seed.id)
			out.push(seed)
		}
	}
	return out
}

/** A build worker's atlases for showcase reads, replaced now and then so their card memory stays small. */
function showcaseAtlases() {
	const open = new Map<Kind, { atlas: Promise<Places>; uses: number }>()
	return (media: Kind): Promise<Places> => {
		let hit = open.get(media)
		if (!hit || hit.uses >= ATLAS_USES) {
			hit = { atlas: openAtlas(media), uses: 0 }
			open.set(media, hit)
		}
		hit.uses++
		return hit.atlas
	}
}

/** The seed as a pool roll with its first titles, or null: an unknown tag, or too few titles to be worth a roll. */
async function poolRollOf(
	atlases: Atlases,
	atlasFor: (media: Kind) => Promise<Places>,
	seed: Seed,
	options: {
		written: boolean
		measured?: Map<string, Measure>
		/** A member's own roll: `personal` and `because`. */
		extra?: Pick<Roll, "personal" | "because">
	},
): Promise<PoolRoll | null> {
	const parts = canonical(atlases, seed.media, seed.parts)
	if (!parts || !isRollSize(parts.length)) return null
	const found = measure(atlases, seed.media, parts, options.measured)
	if (!reaches(found, WRITTEN_FLOOR)) return null
	const shell = rollOf(atlases, seed.media, parts, seed.label)
	const { titles, keys } = await firstTitles(atlases, await atlasFor(seed.media), parts)
	if (titles.length < (options.written ? WRITTEN_MIN_SHOWN : MIN_SHOWN)) return null
	return {
		id: shell.id,
		roll: { ...shell, titles, ...options.extra },
		parts,
		written: options.written,
		turn: options.written ? "written" : turnOf(parts),
		words: shell.tags.map((tag) => `${tag.kind}:${tag.key}`),
		lead: keys.slice(0, LEAD),
		keys,
	}
}

let current: RollPool | null = null
let building: { key: string; done: Promise<void> } | null = null
let failedAt = 0

const poolKey = () => {
	const snapshot = getTitleSnapshot()
	return snapshot ? `${snapshot.version}|${Math.floor(Date.now() / 864e5)}` : null
}

async function build(key: string): Promise<void> {
	const started = performance.now()
	const atlases = await namingAtlases()
	const next: RollPool = { key, rolls: [], byId: new Map(), complete: false }
	// A process without a whole pool deals from this one as it fills; a whole pool keeps dealing until this one is.
	if (!current?.complete) current = next
	const measured = new Map<string, Measure>()
	const random = seededRandom(key)
	let dropped = 0

	const addAll = async (seeds: readonly Seed[], written: boolean) => {
		let at = 0
		const worker = async () => {
			const atlasFor = showcaseAtlases()
			while (at < seeds.length) {
				const seed = seeds[at++]
				await breathe()
				try {
					const made = await poolRollOf(atlases, atlasFor, seed, {
						written,
						measured,
					})
					if (!made || next.byId.has(made.id)) {
						dropped++
						continue
					}
					next.byId.set(made.id, made)
					next.rolls.push(made)
				} catch (error) {
					dropped++
					console.error("Start page: a roll couldn't be read", seed, error)
				}
			}
		}
		await Promise.all(Array.from({ length: FILL_AT_ONCE }, worker))
	}

	// The named blends first (they are few and deal well on their own), the ones without a trope before the trope
	// members are loaded.
	const written = shuffled(writtenSeeds(), random)
	await addAll(
		written.filter((seed) => !hasTrope(seed)),
		true,
	)
	await ensureTropes()
	await addAll(written.filter(hasTrope), true)
	const version = key.split("|")[0]
	const taken = new Set(next.byId.keys())
	const free = shuffled(
		[
			...(await freeSeeds(atlases, "movie", taken, version, measured)),
			...(await freeSeeds(atlases, "show", taken, version, measured)),
		],
		random,
	)
	await addAll(free, false)

	next.rolls.sort((a, b) => a.id.localeCompare(b.id))
	next.complete = true
	current = next
	// The pool's size in memory, by what it would be as JSON (its objects take a few times that).
	const kb = Math.round(JSON.stringify(next.rolls).length / 1024)
	console.info(
		`Start page: roll pool ready, ${next.rolls.length} rolls (${dropped} dropped, ${kb} KB as JSON) in ${Math.round(performance.now() - started)} ms`,
	)
}

const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))

/**
 * The pool that deals now: the one of the loaded snapshot once it is whole, until then the one before it, and in a
 * process that never had one, whatever is built after at most `budgetMs`. Null while the title snapshot loads, and
 * always in a search role. Starts a build when the pool is out of date.
 */
export async function readyPool(budgetMs = POOL_BUDGET_MS): Promise<RollPool | null> {
	if (processRole() === "search") return null
	const key = poolKey()
	if (!key) return null
	if (current?.key === key && current.complete) return current
	if (building?.key !== key && Date.now() - failedAt > RETRY_MS) {
		const done = build(key)
			.catch((error) => {
				failedAt = Date.now()
				console.error("Start page: building the roll pool failed", error)
			})
			.finally(() => {
				if (building?.done === done) building = null
			})
		building = { key, done }
	}
	if (current?.complete) return current
	if (building && budgetMs > 0) await Promise.race([building.done, wait(budgetMs)])
	return current
}

let started = false

/**
 * Builds the pool and the dice's table (roll-steps.server.ts) as soon as the title snapshot is loaded, so the first
 * visitor after a deploy finds rolls. Later rebuilds (a new snapshot, a new day) start with the first request that
 * finds them out of date. Not in a search role. Safe to call more than once.
 */
export function startRollPool(): void {
	if (started || processRole() === "search") return
	started = true
	// Until the first whole pool: the snapshot may still load, and a build can fail on a store that isn't up yet.
	const check = () => {
		const steps = poolKey() ? readySteps(vocabularyOf, writtenSeeds) : null
		if (current?.complete && steps) return
		if (poolKey()) void readyPool(0)
		setTimeout(check, 5000).unref()
	}
	check()
}

// ---------------------------------------------------------------------------------------------------------
// A member's own rolls

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const WORD_FAMILY = { mood: "mood", theme: "theme", style: "style" } as const
const personalKept = new Map<string, { at: number; rolls: Promise<PoolRoll[]> }>()

/**
 * Up to three rolls from the member's taste groups (the Taste page's own, read-only): each group's words as a blend
 * of three or two tags, whichever has a shelf first, named as the group is ("Dark, gritty crime").
 */
async function readPersonal(userId: string): Promise<PoolRoll[]> {
	const snapshot = getTitleSnapshot()
	if (!snapshot) return []
	const [atlases, { getMemberViewerContext }, { loadMemberTaste }, { tasteGroupsFor }] =
		await Promise.all([
			namingAtlases(),
			import("~/server/viewer.server"),
			import("~/server/taste/member.server"),
			import("~/server/watch-next-taste-picker.server"),
		])
	const [ctx, taste] = await Promise.all([
		getMemberViewerContext(userId, "US"),
		loadMemberTaste(userId),
	])
	const groups = (await tasteGroupsFor(ctx, taste, snapshot))?.groups ?? []
	const atlasFor = showcaseAtlases()
	const out: PoolRoll[] = []
	for (const group of groups) {
		if (out.length >= PERSONAL_MOST) break
		const parts = group.madeOf.flatMap((id): Ingredient[] => {
			const word = WORD_BY_ID[id]
			if (!word) return []
			const family = WORD_FAMILY[word.kind]
			const value = atlases.all.catalog[family].find((v) => v.id === word.key)
			return value ? [{ family, slug: value.slug }] : []
		})
		for (let size = Math.min(3, parts.length); size >= 2; size--) {
			const blend = parts.slice(0, size)
			const name = group.name || atlases.all.name(blend)
			const made = await poolRollOf(
				atlases,
				atlasFor,
				{ media: "all", parts: blend, label: name },
				{
					written: true,
					extra: {
						personal: true,
						because: `Because you love ${lowerFirst(name)}`,
					},
				},
			)
			if (!made) continue
			if (!out.some((roll) => roll.id === made.id)) out.push(made)
			break
		}
	}
	return out
}

/** The member's rolls, waited for at most PERSONAL_BUDGET_MS (the read goes on and serves the next request). */
async function personalRolls(userId: string): Promise<PoolRoll[]> {
	let kept = personalKept.get(userId)
	if (!kept || Date.now() - kept.at > PERSONAL_KEEP_MS) {
		const rolls = readPersonal(userId).catch((error) => {
			console.error("Start page: reading a member's own rolls failed", error)
			personalKept.delete(userId)
			return [] as PoolRoll[]
		})
		kept = { at: Date.now(), rolls }
		personalKept.delete(userId)
		// The oldest go first (a Map keeps the order its keys were set in).
		for (const id of personalKept.keys()) {
			if (personalKept.size < PERSONAL_KEPT) break
			personalKept.delete(id)
		}
		personalKept.set(userId, kept)
	}
	return (await Promise.race([kept.rolls, wait(PERSONAL_BUDGET_MS)])) ?? []
}

// ---------------------------------------------------------------------------------------------------------
// Reads

/** A roll as a deal carries it when its titles come later: its tags' one-liners come with them. */
const withoutTitles = (roll: Roll): Roll => ({
	...roll,
	tags: roll.tags.map((tag) => ({ ...tag, description: null })),
	titles: [],
})

/** A kept tag as `dealStartRolls` reads it: "movies.mood-funny" (the roll's kind and the tag's id token). */
const keptOf = (atlases: Atlases, keep: string): { media: DealMedia; part: Ingredient } | null => {
	const parsed = parseRollId(keep)
	if (!parsed || parsed.parts.length !== 1) return null
	// A roll of both kinds keeps its tag among movies first (the deal's fallback takes it on to both).
	const media: DealMedia = parsed.media === "show" ? "show" : "movie"
	const part = canonical(atlases, media, parsed.parts)?.[0]
	return part ? { media, part } : null
}

/** The dice's deal from its measured table (roll-steps.server.ts): rolls without titles, the pool's where it has them. */
function dealFromSteps(
	steps: Steps,
	pool: RollPool | null,
	options: {
		seed: string
		count: number
		exclude: ReadonlySet<string>
		previous?: string
		keep?: string
	},
): Roll[] | null {
	const { atlases } = steps
	const kept = options.keep ? keptOf(atlases, options.keep) : null
	if (options.keep && !kept) return []
	let deal: StepDeal = steps
	if (kept) {
		const table = tableWith(steps, kept.media, wordOf(kept.part))
		if (!table) return []
		deal = { tables: { ...steps.tables, [kept.media]: table }, written: steps.written }
	}
	const previous = options.previous ? parseRollId(options.previous) : null
	const dealt = dealSteps(deal, {
		random: seededRandom(options.seed),
		count: options.count,
		exclude: options.exclude,
		previous: previous?.parts.map(wordOf),
		keep: kept ? { word: wordOf(kept.part), media: kept.media } : undefined,
		idOf: (media, words) => idOf(atlases, media, words),
		tripleOf: (media, words) => fullAs(atlases, media, words),
	})
	return dealt.flatMap((rolled) => {
		const pooled = pool?.byId.get(rolled.id)?.roll
		if (pooled) return [pooled]
		const sorted = canonical(atlases, rolled.media, rolled.words.map(partOf))
		return sorted ? [rollOf(atlases, rolled.media, sorted, rolled.label)] : []
	})
}

/**
 * A deal of rolls: `count` for `seed` (the same seed deals the same rolls while the dice's table, or the pool it
 * falls back on, is the same), and a member's own on top: one of them first in about every other deal, the others
 * mixed in (deal.ts `placeOwn`, by the seed). The dice's table deals once a
 * process has built it (step-deal.ts); until then the pool's seeded sample does (deal.ts). `keep`: every roll has
 * this tag ("movies.mood-funny"). The first `titled` rolls and a member's own come with their titles (a member's own
 * exist only in their deal: their name and `because` can't be read again by id); the rest come without, and
 * `loadRoll` brings them. Empty while there is nothing to deal from yet. Never throws.
 */
export async function dealStartRolls(options: {
	seed: string
	count: number
	/** Roll ids to leave out (what the page has shown and holds; the last is the roll before the deal's first). */
	exclude?: readonly string[]
	/** A member: their own rolls come with the deal. */
	userId?: string | null
	/** How many of the dealt rolls carry their titles. */
	titled?: number
	/** A kept tag: the roll's kind and the tag's id token, "movies.mood-funny". */
	keep?: string | null
	budgetMs?: number
}): Promise<Roll[]> {
	try {
		const steps = readySteps(vocabularyOf, writtenSeeds)
		const pool = await readyPool(steps ? 0 : options.budgetMs)
		const exclude = new Set(options.exclude ?? [])
		const personal =
			options.userId && !options.keep
				? (await personalRolls(options.userId)).filter((roll) => !exclude.has(roll.id))
				: []
		for (const roll of personal) exclude.add(roll.id)
		const count = Math.max(0, Math.min(MAX_DEAL, Math.floor(options.count)))
		let rolls = steps
			? dealFromSteps(steps, pool, {
					seed: options.seed,
					count,
					exclude,
					previous: options.exclude?.at(-1),
					keep: options.keep ?? undefined,
				})
			: null
		if (!rolls) {
			if (!pool?.rolls.length) return personal.map(({ roll }) => roll)
			const ordered = pool.complete
				? pool.rolls
				: [...pool.rolls].sort((a, b) => a.id.localeCompare(b.id))
			const keptPart = options.keep ? parseRollId(options.keep)?.parts[0] : undefined
			const from = options.keep
				? ordered.filter(
						(roll) =>
							!!keptPart &&
							roll.parts.some(
								(part) => part.family === keptPart.family && part.slug === keptPart.slug,
							),
					)
				: ordered
			rolls = dealRolls(from, { seed: options.seed, count, exclude }).map(({ roll }) => roll)
		}
		const titled = options.titled ?? 0
		const out: Roll[] = []
		for (const [i, roll] of rolls.entries()) {
			if (i >= titled) {
				out.push(withoutTitles(roll))
				continue
			}
			if (roll.titles.length) {
				out.push(roll)
				continue
			}
			// A roll the page draws whole: its titles are read now (a roll that can't be read is left out).
			const read = await findRoll(roll.id)
			if (read?.roll.titles.length) out.push({ ...read.roll, label: roll.label })
		}
		// A member's own rolls lead about every other view, a different one each time, the rest mixed in.
		return placeOwn(
			personal.map(({ roll }) => roll),
			out,
			seededRandom(`${options.seed}|own`),
		)
	} catch (error) {
		console.error("Start page: dealing rolls failed", error)
		return []
	}
}

/** Bounded memory for what is read on demand: the oldest entry goes when a new one comes. */
function remember<T>(kept: Map<string, T>, most: number, id: string, value: T): T {
	kept.delete(id)
	for (const oldest of kept.keys()) {
		if (kept.size < most) break
		kept.delete(oldest)
	}
	kept.set(id, value)
	return value
}

const BLENDS_KEPT = 300
const PAGES_KEPT = 300
/** Blends outside the pool that were asked for (a visitor's tag choice), with their first titles. */
const blends = new Map<string, PoolRoll>()
/** Pages of a roll's list, by roll and page. */
const pages = new Map<string, RollTitle[]>()

/** A blend outside the pool as a roll with its first titles; null when it has too few titles to answer. */
async function readBlend(
	atlases: Atlases,
	media: Kind,
	parts: Ingredient[],
	cacheId: string,
): Promise<PoolRoll | null> {
	const hit = blends.get(cacheId)
	if (hit) return hit
	if (!reaches(measure(atlases, media, parts), SEARCH_FLOOR)) return null
	const shell = rollOf(atlases, media, parts)
	const { titles, keys } = await firstTitles(atlases, await openAtlas(media), parts)
	if (!titles.length) return null
	return remember(blends, BLENDS_KEPT, cacheId, {
		id: shell.id,
		roll: { ...shell, titles },
		parts,
		written: false,
		turn: turnOf(parts) as Turn,
		words: shell.tags.map((tag) => `${tag.kind}:${tag.key}`),
		lead: keys.slice(0, LEAD),
		keys,
	})
}

/** The roll an id names, from the pool or read on demand; null for an id that names no roll with titles. */
async function findRoll(id: string): Promise<PoolRoll | null> {
	const parsed = parseRollId(id)
	if (!parsed || !isRollSize(parsed.parts.length)) return null
	const pool = await readyPool()
	const pooled = pool?.byId.get(id)
	if (pooled) return pooled
	if (!base(parsed.media)) return null
	const atlases = await namingAtlases()
	await ensureTropesOf(parsed.parts)
	const parts = canonical(atlases, parsed.media, parsed.parts)
	// An id that isn't spelled the kind's own way names no roll: every id the page holds came from here.
	if (!parts || rollId(parsed.media, parts) !== id) return null
	return readBlend(atlases, parsed.media, parts, `${pool?.key ?? ""}|${tropesVersion()}|${id}`)
}

/**
 * A roll with a page of its titles (ROLL_PAGE a page): its first titles, then the rest of its Browse page's list,
 * best known first. Any blend of two or three tags answers, in the pool or not. `roll` is null for an id that names
 * no blend with titles. Never throws.
 */
export async function loadRoll(options: { id: string; page?: number }): Promise<RollResponse> {
	const page = Math.max(1, Math.floor(options.page ?? 1))
	const none: RollResponse = { roll: null, titles: [], hasMore: false, page }
	try {
		const found = await findRoll(options.id)
		if (!found) return none
		const atlases = await namingAtlases()
		const b = base(found.roll.media)
		if (!b) return none
		const rows = orderedRows(atlases, found.roll.media, found.parts)
		const pointIds = b.snap.columns.pointIds
		const first = new Set(found.keys)
		// The first titles, then the rest of the list in its own order.
		const keys = [
			...found.keys,
			...rows.map((row) => pointIds[row]).filter((key) => !first.has(key)),
		]
		const from = (page - 1) * ROLL_PAGE
		const slice = keys.slice(from, from + ROLL_PAGE)
		const pageId = `${b.snap.version}|${b.today}|${tropesVersion()}|${found.id}|${page}`
		let titles = pages.get(pageId)
		if (!titles) {
			const displays = await displaysOf(slice.filter((key) => !first.has(key)))
			titles = slice.flatMap((key) => {
				const at = found.keys.indexOf(key)
				if (at >= 0) return found.roll.titles[at]
				const display = displays.get(key)
				return (display && rollTitleOf(display)) ?? []
			})
			remember(pages, PAGES_KEPT, pageId, titles)
		}
		return {
			roll: found.roll,
			titles,
			hasMore: from + ROLL_PAGE < keys.length,
			page,
		}
	} catch (error) {
		console.error("Start page: reading a roll failed", options.id, error)
		return none
	}
}

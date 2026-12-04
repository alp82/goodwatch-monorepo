// The tag menu's read: what one tag of a roll can become (or, for a roll of two, what a third tag can be) so that the
// tags that stay and the new one are a real roll: one of the pool's where there is one, else a Browse blend with
// enough well-known titles. A choice never leads to a roll of one tag or of four.
//
// - Without a search: every kind's whole list (a tab each in the menu) and the first view, in one answer.
// - With a search: the matches across all kinds, and every trope with a page (the tropes hub's index, some 23,000,
//   beyond the catalog's 119): a found trope's titles are read on demand, and it is only listed when its blend with
//   the tags that stay has real titles.
//
// The rules are in domain/start-roll/tag-menu.ts and blends.ts; the reads in roll-blends.server.ts. A menu takes tens
// of milliseconds to work out, so answers are kept (bounded, ten minutes) and the routes let caches keep them too.
import { type Ingredient, type Kind, browsePath, place } from "~/domain/browse/address"
import { demonym } from "~/domain/browse/words"
import {
	CHOICE_FLOOR,
	type Floor,
	OBSCURE_TROPES,
	SEARCH_FLOOR,
	SPOKEN_TROPES,
	mayJoin,
} from "~/domain/start-roll/blends"
import {
	ROLL_PLAIN_HUE,
	ROLL_TAG_KINDS,
	type RollTagKind,
	type RollTagName,
	type TagChoice,
	type TagChoicesResponse,
	type TagRemoval,
} from "~/domain/start-roll/roll"
import {
	FAMILY_OF_TAG_KIND,
	TAG_KIND_OF_FAMILY,
	isRollSize,
	parseRollId,
	rollId,
} from "~/domain/start-roll/roll-id"
import {
	type ChoiceRank,
	type SearchText,
	compareChoices,
	compareForFirstView,
	firstView,
	holdsQuery,
	nameScore,
	queryOf,
	searchTextOf,
	sizeAfterChoice,
} from "~/domain/start-roll/tag-menu"
import { TROPES } from "~/domain/tropes/catalog"
import { breathe } from "~/server/browse/breathe"
import { valueOf } from "~/server/browse/rows.server"
import { ensureTropeMember } from "~/server/browse/trope-members.server"
import { tropesHub } from "~/server/browse/tropes-hub/data.server"
import { tropesVersion } from "~/server/browse/tropes.server"
import {
	type Atlases,
	aboutOf,
	canonical,
	ensureTropesOf,
	labelOf,
	measure,
	namingAtlases,
	reaches,
	tagOf,
} from "./roll-blends.server"
import { type RollPool, offeredTrope, readyPool, vocabularyOf } from "./roll-pool.server"

/** A search answers at most this many, this many of them tropes found beyond the lists. */
const SEARCH_LIMIT = 24
const DEEP_TROPES = 14
/** How long a search waits for the tropes index, and for the found tropes' titles. */
const INDEX_BUDGET_MS = 1200
const DEEP_BUDGET_MS = 1800
const MENU_TTL_MS = 10 * 60_000
const MENUS_KEPT = 120
const SEARCHES_KEPT = 300

/** The kinds a blend is looked for in: the roll's own first. */
const MEDIA_ORDER: Record<Kind, readonly Kind[]> = {
	movie: ["movie", "show", "all"],
	show: ["show", "movie", "all"],
	all: ["all", "movie", "show"],
}

const NOTHING: TagChoicesResponse = {
	roll: null,
	slot: null,
	q: "",
	kinds: [],
	choices: [],
	best: [],
	remove: null,
	deep: false,
}

const wait = <T>(ms: number, value: T) =>
	new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

const nameOfTag = (tag: RollTagName): RollTagName => ({
	kind: tag.kind,
	key: tag.key,
	name: tag.name,
	hue: tag.hue,
})

type Found = { media: Kind; sorted: Ingredient[]; id: string; known: number }

/** The roll these parts make: in the first kind (the roll's own first) that has it in the pool or above the floor. */
function blendOf(
	atlases: Atlases,
	pool: RollPool | null,
	own: Kind,
	parts: readonly Ingredient[],
	floor: Floor,
): Found | null {
	for (const media of MEDIA_ORDER[own]) {
		const sorted = canonical(atlases, media, parts)
		if (!sorted) continue
		const id = rollId(media, sorted)
		const found = measure(atlases, media, sorted)
		if (pool?.byId.has(id) || reaches(found, floor))
			return { media, sorted, id, known: found.known }
	}
	return null
}

/** The roll a blend makes, as a choice carries it. */
function removalOf(atlases: Atlases, pool: RollPool | null, found: Found): TagRemoval {
	const pooled = pool?.byId.get(found.id)?.roll
	const tags = found.sorted.flatMap((part) => tagOf(atlases, found.media, part) ?? [])
	return {
		rollId: found.id,
		media: found.media,
		label: pooled?.label ?? labelOf(atlases, found.media, found.sorted),
		hue: pooled?.hue ?? tags.find((tag) => tag.hue)?.hue ?? ROLL_PLAIN_HUE,
		href: pooled?.href ?? browsePath(place(found.media, found.sorted)),
		tags: tags.map(nameOfTag),
	}
}

function choiceOf(
	atlases: Atlases,
	pool: RollPool | null,
	found: Found,
	word: Ingredient,
): TagChoice | null {
	const value = valueOf(atlases[found.media].catalog, word)
	const part = value ? { family: word.family, slug: value.slug } : null
	const tag = part ? tagOf(atlases, found.media, part) : null
	const removal = removalOf(atlases, pool, found)
	if (!part || !tag || removal.tags.length !== found.sorted.length) return null
	return {
		...removal,
		tag: nameOfTag(tag),
		about: aboutOf(atlases, found.media, part),
	}
}

// ---------------------------------------------------------------------------------------------------------
// The whole menu for one tag (no search)

type Menu = {
	at: number
	media: Kind
	own: Ingredient[]
	keep: Ingredient[]
	/** How many tags a choice's roll has; null when nothing can change in this slot. */
	size: number | null
	atlases: Atlases
	pool: RollPool | null
	response: TagChoicesResponse
	/** How well known each choice's roll is, by `rollId`. */
	known: Map<string, number>
	/** What a search reads of each choice, by `rollId`. */
	text: Map<string, SearchText>
}
const menus = new Map<string, Menu>()

/** Bounded memory: the oldest entry goes when a new one comes. */
function remember<T>(kept: Map<string, T>, most: number, id: string, value: T) {
	kept.delete(id)
	for (const oldest of kept.keys()) {
		if (kept.size < most) break
		kept.delete(oldest)
	}
	kept.set(id, value)
}

async function menuOf(id: string, slot: number | "add"): Promise<Menu | null> {
	const parsed = parseRollId(id)
	if (!parsed || !isRollSize(parsed.parts.length)) return null
	await ensureTropesOf(parsed.parts)
	const [atlases, pool] = await Promise.all([namingAtlases(), readyPool()])
	const cacheId = `${pool?.key}|${pool?.complete}|${tropesVersion()}|${id}|${slot}`
	const hit = menus.get(cacheId)
	if (hit && Date.now() - hit.at < MENU_TTL_MS) return hit
	const own = canonical(atlases, parsed.media, parsed.parts)
	if (!own) return null
	const size = sizeAfterChoice(own.length, slot)
	const keep = slot === "add" ? own : own.filter((_, i) => i !== slot)
	const ownKind: RollTagKind | null =
		slot === "add" ? null : (TAG_KIND_OF_FAMILY[own[slot]?.family] ?? null)
	const roll = {
		id: rollId(parsed.media, own),
		tags: own.flatMap((part) => {
			const tag = tagOf(atlases, parsed.media, part)
			return tag ? [nameOfTag(tag)] : []
		}),
	}

	// A roll of three without this tag, when the other two are a roll.
	let remove: TagRemoval | null = null
	if (slot !== "add" && own.length === 3 && slot >= 0 && slot < own.length) {
		const found = blendOf(atlases, pool, parsed.media, keep, CHOICE_FLOOR)
		if (found) remove = removalOf(atlases, pool, found)
	}

	const lists = new Map<RollTagKind, { choice: TagChoice; rank: ChoiceRank }[]>()
	if (size !== null) {
		// The words: the vocabulary of the roll's kind and the next one, every word a pool roll is made of, and every
		// trope of the catalog.
		const words = new Map<Ingredient["family"], Set<string>>()
		const add = (family: Ingredient["family"], slug: string) => {
			const set = words.get(family)
			if (set) set.add(slug)
			else words.set(family, new Set([slug]))
		}
		for (const media of MEDIA_ORDER[parsed.media].slice(0, 2)) {
			const vocabulary = vocabularyOf(atlases, media)
			for (const family of Object.keys(vocabulary) as (keyof typeof vocabulary)[])
				for (const slug of vocabulary[family]) add(family, slug)
		}
		for (const pooled of pool?.rolls ?? [])
			for (const part of pooled.parts) add(part.family, part.slug)
		for (const trope of TROPES) if (offeredTrope(trope)) add("trope", trope.slug)

		const seen = new Set<string>()
		const named = new Set<string>()
		for (const kind of ROLL_TAG_KINDS) {
			const family = FAMILY_OF_TAG_KIND[kind]
			const list: { choice: TagChoice; rank: ChoiceRank }[] = []
			for (const slug of words.get(family) ?? []) {
				await breathe()
				const word = { family, slug }
				if (!mayJoin(keep, word)) continue
				if (own.some((part) => part.family === family && part.slug === slug)) continue
				const found = blendOf(atlases, pool, parsed.media, [...keep, word], CHOICE_FLOOR)
				if (!found || found.sorted.length !== size || seen.has(found.id)) continue
				const catalog = atlases[found.media].catalog
				const value = valueOf(catalog, word)
				// The same word under another slug (movies' "science-fiction" inside shows' "sci-fi-fantasy") is no change.
				if (
					!value ||
					own.some((part) => part.family === family && valueOf(catalog, part)?.slug === value.slug)
				)
					continue
				const choice = choiceOf(atlases, pool, found, word)
				if (!choice) continue
				const name = `${choice.tag.kind}:${choice.tag.name}`
				if (named.has(name)) continue
				seen.add(found.id)
				named.add(name)
				list.push({
					choice,
					rank: {
						name: choice.tag.name,
						written: !!pool?.byId.get(found.id)?.written,
						spoken: family === "trope" && SPOKEN_TROPES.has(value.slug),
						obscure: family === "trope" && OBSCURE_TROPES.has(value.id),
						known: found.known,
						order:
							family === "decade"
								? Number.parseInt(value.id, 10) || 0
								: family === "mood"
									? catalog.mood.findIndex((mood) => mood.slug === value.slug)
									: 0,
					},
				})
			}
			list.sort((a, b) => compareChoices(kind, a.rank, b.rank))
			if (list.length) lists.set(kind, list)
		}
	}

	const kinds = ROLL_TAG_KINDS.filter((kind) => lists.has(kind))
	const choices = kinds.flatMap((kind) => (lists.get(kind) ?? []).map((item) => item.choice))
	const known = new Map<string, number>()
	const text = new Map<string, SearchText>()
	for (const kind of kinds)
		for (const { choice, rank } of lists.get(kind) ?? []) {
			known.set(choice.rollId, rank.known)
			text.set(
				choice.rollId,
				searchTextOf({
					...choice.tag,
					about: choice.about,
					demonym:
						choice.tag.kind === "place"
							? demonym(
									atlases[choice.media].ref({
										family: "country",
										slug: choice.tag.key,
									}).code,
								)
							: null,
				}),
			)
		}
	const best = firstView(
		new Map(
			kinds.map((kind) => {
				const list = lists.get(kind) ?? []
				const ranked =
					kind === "mood" || kind === "era"
						? [...list].sort((a, b) => compareForFirstView(a.rank, b.rank))
						: list
				return [kind, ranked.map((item) => item.choice.rollId)]
			}),
		),
		ownKind,
	)

	const menu: Menu = {
		at: Date.now(),
		media: parsed.media,
		own,
		keep,
		size,
		atlases,
		pool,
		response: { roll, slot, q: "", kinds, choices, best, remove, deep: false },
		known,
		text,
	}
	remember(menus, MENUS_KEPT, cacheId, menu)
	return menu
}

// ---------------------------------------------------------------------------------------------------------
// The search

const searches = new Map<string, TagChoicesResponse>()

async function searchOf(
	menu: Menu,
	id: string,
	slot: number | "add",
	text: string,
): Promise<TagChoicesResponse> {
	const q = queryOf(text)
	const cacheId = `${menu.at}|${id}|${slot}|${q}`
	const hit = searches.get(cacheId)
	if (hit) return hit
	const scored: { choice: TagChoice; score: number }[] = []
	for (const choice of menu.response.choices) {
		const read = menu.text.get(choice.rollId)
		const score = read ? nameScore(read, q) : 0
		// Among equal matches the better known roll leads.
		if (score)
			scored.push({
				choice,
				score: score + Math.min(9, (menu.known.get(choice.rollId) ?? 0) / 40),
			})
	}

	// Every trope with a page: the hub's own search (names first, then one-liners), best known first.
	let deep = false
	if (menu.size !== null && q.length >= 3) {
		const hub = await Promise.race([tropesHub().catch(() => null), wait(INDEX_BUDGET_MS, null)])
		if (hub) {
			deep = true
			const kind = menu.media
			const listed = new Set(
				menu.response.choices
					.filter((choice) => choice.tag.kind === "trope")
					.map((choice) => choice.tag.key),
			)
			const ownSlugs = new Set(
				menu.own.filter((part) => part.family === "trope").map((part) => part.slug),
			)
			const found = hub.search.search(text, {
				prior: hub.prior[kind],
				limit: 60,
				allow: (i) => {
					const entry = hub.entries[i]
					return (
						entry.known[kind] >= SEARCH_FLOOR.known &&
						entry.leads &&
						!entry.ends &&
						!entry.covered &&
						offeredTrope(entry.t) &&
						!listed.has(entry.t.slug) &&
						!ownSlugs.has(entry.t.slug)
					)
				},
			})
			const entries = (found.loose ? [] : found.hits)
				.map((hit) => hub.entries[hit.i])
				.filter((entry) => holdsQuery(entry.t, q))
				.slice(0, DEEP_TROPES)
			await Promise.race([
				Promise.all(
					entries.map((entry) =>
						entry.catalogued ? undefined : ensureTropeMember(entry.t.id).catch(() => undefined),
					),
				),
				wait(DEEP_BUDGET_MS, undefined),
			])
			entries.forEach((entry, at) => {
				const word: Ingredient = { family: "trope", slug: entry.t.slug }
				if (!mayJoin(menu.keep, word)) return
				const blend = blendOf(
					menu.atlases,
					menu.pool,
					menu.media,
					[...menu.keep, word],
					SEARCH_FLOOR,
				)
				if (!blend || blend.sorted.length !== menu.size) return
				const choice = choiceOf(menu.atlases, menu.pool, blend, word)
				// After the listed tags whose name answers, in the hub's order.
				if (choice) scored.push({ choice, score: 40 - at })
			})
		}
	}

	scored.sort(
		(a, b) =>
			b.score - a.score ||
			ROLL_TAG_KINDS.indexOf(a.choice.tag.kind) - ROLL_TAG_KINDS.indexOf(b.choice.tag.kind) ||
			a.choice.tag.name.localeCompare(b.choice.tag.name),
	)
	const choices = scored.slice(0, SEARCH_LIMIT).map((item) => item.choice)
	const out: TagChoicesResponse = {
		...menu.response,
		q,
		kinds: ROLL_TAG_KINDS.filter((kind) => choices.some((choice) => choice.tag.kind === kind)),
		choices,
		best: [],
		deep,
	}
	// An answer without the deep search is asked again (the index loads once, in a few seconds).
	if (deep || menu.size === null || q.length < 3) remember(searches, SEARCHES_KEPT, cacheId, out)
	return out
}

/**
 * What one tag of a roll can become. `slot`: the tag's place in the roll's tags, or "add" for a third tag. Without
 * `q` every kind's choices and the first view; with `q` the matches across all kinds, tropes with a page included.
 * `roll` is null for an id that names no roll. Never throws.
 */
export async function loadTagChoices(options: {
	id: string
	slot: number | "add"
	q?: string | null
}): Promise<TagChoicesResponse> {
	try {
		const menu = await menuOf(options.id, options.slot)
		if (!menu) return NOTHING
		// The tropes index loads on the menu's first opening, so the first search finds it ready.
		void tropesHub().catch(() => null)
		const q = (options.q ?? "").trim()
		return queryOf(q) ? await searchOf(menu, options.id, options.slot, q) : menu.response
	} catch (error) {
		console.error("Start page: reading a tag's choices failed", error)
		return NOTHING
	}
}

// /random draws: which pool each subcommand draws from, bounded reads, and the recheck before a draw is shown.
// Cards and custom IDs: random-cards.ts. Draws start private. Shares use public reads only.
import { tropeUrlOf, type Trope } from "../../domain/tropes/catalog.ts"
import { tropePath } from "../../domain/tropes/destination.ts"
import {
	RANDOM_KINDS,
	RANDOM_TROPES,
	frameCard,
	parseRandomId,
	pickOne,
	randomGemCard,
	randomNextCard,
	randomTitleCard,
	randomTropeCard,
	type RandomKind,
	type TitleSource,
} from "./random-cards.ts"
import {
	GOODWATCH_ORIGIN,
	countryName,
	linkPromptCard,
	subscriptionOffer,
	textCard,
	type EmojiIds,
	type GuestTitle,
	type MemberMarks,
} from "./cards.ts"
import { providerFamily } from "../mcp/watch-links.ts"
import type { readGuestTool } from "../mcp/guest.server.ts"

type ReadArgs = Parameters<typeof readGuestTool>[3]
type Place = { country: string; services: number[] }

export interface RandomReads {
	/** Per eligible similar member (blocks, opt-outs and hidden parts already applied), their 9–10 favorites the viewer
	 * hasn't scored. */
	similarPicks(memberId: string): Promise<string[][]>
	/** Each random trope's first intro paragraph, for tropes whose first paragraph holds no spoiler. */
	tropeIntros(): Promise<ReadonlyMap<string, string>>
	/** Up to three well-known titles where the trope matters most. */
	definingTitles(trope: Trope): Promise<GuestTitle[]>
	/** A movie's backdrops checked offline to be real frames from the film, as TMDB file paths. */
	frames(titleId: string): Promise<string[]>
	/** How many ratings a title's GoodWatch score is built on. */
	votes(titleId: string): Promise<number | null>
}

export interface RandomRequest {
	kind: RandomKind | "reveal"
	last?: string
	service?: number
	image?: string
	memberId: string | null
	/** The viewer's place: a member's saved country and services, else the server's setup or the locale's country. */
	country: string
	services: number[]
	guest: (
		name: Parameters<typeof readGuestTool>[2],
		args: ReadArgs,
		place?: Place,
	) => Promise<Record<string, unknown>>
	/** Reads as the linked member; only called with a memberId. */
	member: (
		name: "get_title" | "discover_titles",
		args: ReadArgs,
	) => Promise<Record<string, unknown>>
	emojis: EmojiIds
	linkUrl: string
	random?: () => number
	reads?: Partial<RandomReads>
}

/** Draws per call before a pool counts as empty: each failed recheck costs one keyed title read. */
const TRIES = 4

// readDiscover sends each page to getDisplayFields in one call (title-cards.server.ts MAX_KEYS).
const DISCOVER_PAGE_SIZE = 60

const ids = (result: Record<string, unknown>) =>
	((result.items ?? []) as { id?: unknown }[])
		.map((item) => item.id)
		.filter((id): id is string => typeof id === "string" && /^(movie|show):[1-9]\d{0,9}$/.test(id))

/** Draws from a pool until `accept` takes one, trying each title at most once. */
async function drawUntil<T>(
	pool: string[],
	last: string | undefined,
	random: () => number,
	accept: (id: string) => Promise<T | null>,
): Promise<{ id: string; value: T; only: boolean } | null> {
	const unique = [...new Set(pool)]
	const tried = new Set<string>()
	for (let i = 0; i < TRIES; i++) {
		const id = pickOne(
			unique.filter((x) => !tried.has(x)),
			last,
			(x) => x,
			random,
		)
		if (!id) return null
		tried.add(id)
		const value = await accept(id)
		if (value) return { id, value, only: unique.length === 1 }
	}
	return null
}

export async function randomCard(req: RandomRequest) {
	const random = req.random ?? Math.random
	const reads = { ...randomReads, ...req.reads }
	const memberId = req.memberId
	const guestTitleOf = async (id: string, place?: Place) => {
		const result = await req.guest("get_title", { title_id: id }, place)
		return result.title ? (result.title as GuestTitle) : null
	}
	/** The title as the viewer sees it: a member's read carries their marks and their saved services' offers. */
	const titleOf = async (id: string, place?: Place) => {
		const result = memberId
			? await req.member("get_title", { title_id: id })
			: await req.guest("get_title", { title_id: id }, place)
		return result.title
			? { title: result.title as GuestTitle, marks: (result.member ?? {}) as MemberMarks }
			: null
	}
	const live = (title: GuestTitle, services: number[]) => {
		const family = new Set(services.flatMap((id) => providerFamily(id)))
		const offers = (title.availability?.offers ?? []).filter(
			(o) => subscriptionOffer(o) && (!family.size || family.has(o.service_id ?? 0)),
		)
		return offers.length ? { ...title, availability: { ...title.availability, offers } } : null
	}

	switch (req.kind) {
		case "title": {
			let source: TitleSource = "popular"
			let pool: string[] = []
			let groups: string[][] = []
			const forYou = async () =>
				ids(
					await req.member("discover_titles", {
						order: "for_you",
						for_you: true,
						exclude_seen: true,
						minimum_score: 70,
						limit: 40,
					}),
				)
			if (memberId) {
				groups = (await reads.similarPicks(memberId)).filter((g) => g.length)
				source = groups.length ? "similar" : "taste"
				if (!groups.length) pool = await forYou()
			} else
				pool = ids(
					await req.guest("discover_titles", { order: "popularity", minimum_score: 75, limit: 40 }),
				)
			// Unscored and unseen when shown: the cached similar-taste picks may predate the member's latest scores.
			const accept = async (id: string) => {
				const read = await titleOf(id)
				if (!read) return null
				const { marks } = read
				if (
					memberId &&
					(marks.score != null || marks.status === "seen" || (marks.watch_count ?? 0) > 0)
				)
					return null
				return read.title
			}
			let drawn: { id: string; value: GuestTitle; only: boolean } | null = null
			if (groups.length) {
				// A member first, then one of their favorites, so members with more favorites don't weigh more.
				const tried = new Set<string>()
				const all = new Set(groups.flat())
				for (let i = 0; i < TRIES && !drawn; i++) {
					const open = groups.map((g) => g.filter((id) => !tried.has(id)))
					const fresh = open.map((g) => g.filter((id) => id !== req.last)).filter((g) => g.length)
					const choice = fresh.length ? fresh : open.filter((g) => g.length)
					const group = choice[Math.min(choice.length - 1, Math.floor(random() * choice.length))]
					if (!group) break
					const id = group[Math.min(group.length - 1, Math.floor(random() * group.length))]
					tried.add(id)
					const title = await accept(id)
					if (title) drawn = { id, value: title, only: all.size === 1 }
				}
			} else drawn = await drawUntil(pool, req.last, random, accept)
			// Every similar-taste pick tried was scored after the cached picks were built: draw from For you instead.
			if (!drawn && memberId && groups.length) {
				source = "taste"
				drawn = await drawUntil(await forYou(), req.last, random, accept)
			}
			if (!drawn)
				return textCard(
					memberId
						? "No new picks for your taste right now. Score a few more titles and try /random title again."
						: "No picks right now. Try /random title again in a minute.",
				)
			return randomTitleCard(drawn.value, source, {
				only: drawn.only,
				emojis: req.emojis,
				country: req.country,
				linkUrl: req.linkUrl,
			})
		}
		case "trope": {
			const intros = await reads.tropeIntros()
			const pool = RANDOM_TROPES.filter((t) => intros.has(t.id))
			const trope = pickOne(pool, req.last, (t) => t.id, random)
			if (!trope)
				return textCard("No tropes to draw right now. Try /random trope again in a minute.")
			const titles = await reads.definingTitles(trope).catch(() => [])
			return randomTropeCard(trope, intros.get(trope.id)!, titles, {
				emojis: req.emojis,
				only: pool.length === 1,
				url: GOODWATCH_ORIGIN + tropePath(tropeUrlOf(trope.id)),
			})
		}
		case "gem": {
			let services = req.services
			let where = req.services.length
				? memberId
					? "Your services"
					: "This server’s services"
				: "Every service"
			if (req.service) {
				const filters = await req.guest("get_discover_filters", {})
				const provider = ((filters.providers ?? []) as { id: number; name: string }[]).find(
					(p) => p.id === req.service,
				)
				if (!provider)
					return textCard("Choose a service from /random gem in " + countryName(req.country) + ".")
				services = [provider.id]
				where = provider.name
			}
			const place = { country: req.country, services }
			const args: ReadArgs = {
				minimum_score: 75,
				min_votes: 1000,
				max_votes: 9999,
				order: "score",
				limit: DISCOVER_PAGE_SIZE,
				...(req.service
					? { providers: services }
					: services.length
						? memberId
							? { on_my_services: true }
							: { providers: services }
						: { any_service: true }),
				...(memberId
					? { exclude_seen: true, ...(req.service ? { streaming_country: req.country } : {}) }
					: {}),
			}
			const pool = ids(
				memberId
					? await req.member("discover_titles", args)
					: await req.guest("discover_titles", args, place),
			)
			// Discover's availability index can trail the live offers: show only a title playable on those services now.
			// Member get_title only checks the member's saved services, so an explicit service or empty saved-service
			// scope must recheck availability via the guest read with that exact place.
			const drawn = await drawUntil(pool, req.last, random, async (id) => {
				const title =
					memberId && !req.service && services.length
						? ((await titleOf(id))?.title ?? null)
						: await guestTitleOf(id, place).catch(() => null)
				return title ? live(title, services) : null
			})
			if (!drawn)
				return textCard(
					"No hidden gems on " +
						(req.service ? where : services.length ? "these services" : "streaming") +
						" in " +
						countryName(req.country) +
						" right now. Try another service.",
				)
			return randomGemCard(drawn.value, {
				where: where + " · " + countryName(req.country).replace(/^the /, ""),
				ratings: await reads.votes(drawn.id).catch(() => null),
				country: req.country,
				service: req.service,
				only: drawn.only,
				emojis: req.emojis,
			})
		}
		case "next": {
			if (!memberId)
				return linkPromptCard(
					req.linkUrl,
					"Link your account to spin your Wishlist with /random next.",
				)
			if (!req.services.length)
				return textCard(
					"Save your streaming services in GoodWatch Settings to spin your Wishlist with /random next.",
				)
			const args: ReadArgs = {
				wishlist_only: true,
				on_my_services: true,
				order: "popularity",
				limit: DISCOVER_PAGE_SIZE,
			}
			const accept = async (id: string) => {
				const read = await titleOf(id)
				return read ? live(read.title, req.services) : null
			}
			const first = await req.member("discover_titles", args)
			const total = typeof first.total === "number" ? first.total : 0
			const firstPage = ids(first)
			let drawn: { id: string; value: GuestTitle; only: boolean } | null = null
			if (total <= firstPage.length) drawn = await drawUntil(firstPage, req.last, random, accept)
			else {
				// A long Wishlist: one uniform position, then the titles after it (wrapping) when it fails the recheck.
				const at = Math.min(total - 1, Math.floor(random() * total))
				const window = async (from: number, count: number) =>
					from + count <= firstPage.length
						? firstPage.slice(from, from + count)
						: ids(
								await req.member("discover_titles", {
									...args,
									cursor: "offset:" + from,
									limit: count,
								}),
							)
				const count = Math.min(total, TRIES + 1)
				const head = await window(at, Math.min(count, total - at))
				const candidates =
					head.length < count ? [...head, ...(await window(0, count - head.length))] : head
				for (const id of candidates.filter((x) => x !== req.last).slice(0, TRIES)) {
					const value = await accept(id)
					if (value) {
						drawn = { id, value, only: false }
						break
					}
				}
			}
			if (!drawn)
				return textCard(
					"No Wishlist titles are on your services right now. Add more on GoodWatch, then spin again.",
				)
			return randomNextCard(drawn.value, {
				country: req.country,
				only: total <= 1 || drawn.only,
				emojis: req.emojis,
			})
		}
		case "frame": {
			const pool = ids(
				await req.guest("discover_titles", {
					type: "movie",
					order: "popularity",
					min_votes: 50000,
					limit: DISCOVER_PAGE_SIZE,
				}),
			)
			// Only movies with checked stills take part, so a run of uncovered popular movies can't use up the tries.
			const frames = await Promise.all(pool.map((id) => reads.frames(id)))
			const covered = pool.filter((_, i) => frames[i].length)
			const drawn = await drawUntil(covered, req.last, random, async (id) => {
				const stills = frames[pool.indexOf(id)]
				const image = stills[Math.min(stills.length - 1, Math.floor(random() * stills.length))]
				return image ? { image } : null
			})
			if (!drawn)
				return textCard("No frames to guess right now. Try /random frame again in a minute.")
			// Only the ID is needed until Reveal: the card never carries the name or year.
			return frameCard({ id: drawn.id, name: "", year: null }, drawn.value.image, {
				country: req.country,
				revealed: false,
				only: drawn.only,
				emojis: req.emojis,
			})
		}
		case "reveal": {
			if (!req.last?.startsWith("movie:") || !req.image)
				return textCard("This frame expired. Try /random frame.")
			const result = await req.guest("get_title", { title_id: req.last })
			if (!result.title) return textCard("Could not load this movie. Try /random frame again.")
			return frameCard(result.title as GuestTitle, req.image, {
				country: req.country,
				revealed: true,
				only: false,
				emojis: req.emojis,
			})
		}
	}
}

export async function sharedTrope(
	trope: Trope,
	overrides: Partial<RandomReads>,
	emojis: EmojiIds = {},
) {
	const reads = { ...randomReads, ...overrides }
	const paragraph = (await reads.tropeIntros()).get(trope.id)
	if (!paragraph) return textCard("Trope unavailable.")
	return randomTropeCard(trope, paragraph, await reads.definingTitles(trope), {
		emojis,
		share: true,
		only: false,
		url: GOODWATCH_ORIGIN + tropePath(tropeUrlOf(trope.id)),
	})
}

// ---------- reads ----------

const tmdb = (path: string | null | undefined, size: string) =>
	path ? "https://image.tmdb.org/t/p/" + size + path : null
let intros: Promise<ReadonlyMap<string, string>> | null = null
const DEFINING_TTL_MS = 12 * 60 * 60 * 1000
/** Well known enough to recognize from a name. */
const DEFINING_MIN_VOTES = 20000

/** Uses the precomputed columnar integer length instead of scanning full FULLTEXT `content` strings with GROUP BY. */
export const DEFINING_TITLES_SQL =
	"SELECT media_type, media_tmdb_id FROM trope WHERE url = ? AND media_type IN ('movie', 'show') AND content_length > 0 ORDER BY content_length DESC LIMIT 200"

interface DefiningDeps {
	query: <T extends {}>(
		sql: string,
		params?: (string | number | Date)[],
		options?: { timeoutMs?: number },
	) => Promise<T[]>
	getTitleSnapshot: () => {
		facts(
			key: number,
		): { adult: boolean; hasPoster: boolean; score: number | null; votes: number } | null
	} | null
	getDisplayFields: (keys: number[]) => Promise<
		Map<
			number,
			{
				media_type: "movie" | "show"
				tmdb_id: number
				title: string
				release_year: number | null
				poster_path: string | null
				goodwatch_overall_score_normalized_percent: number | null
			}
		>
	>
}

/** The titles where the trope matters most: longest write-ups among well-known titles, one per name. Null before snapshot loads. */
export async function loadDefiningTitles(
	trope: Trope,
	deps?: DefiningDeps,
): Promise<GuestTitle[] | null> {
	const { titleKey } = await import("../../utils/title-key.ts")
	const resolved: DefiningDeps =
		deps ??
		(await Promise.all([
			import("../../utils/crate"),
			import("../title-snapshot/index.server"),
			import("../title-cards.server"),
		]).then(([crate, snap, cards]) => ({
			query: crate.query,
			getTitleSnapshot: snap.getTitleSnapshot,
			getDisplayFields: cards.getDisplayFields,
		})))
	const snapshot = resolved.getTitleSnapshot()
	if (!snapshot) return null
	const rows = await resolved.query<{ media_type: "movie" | "show"; media_tmdb_id: number }>(
		DEFINING_TITLES_SQL,
		[tropeUrlOf(trope.id)],
		{ timeoutMs: 4000 },
	)
	const seen = new Set<number>()
	const keys: number[] = []
	for (const r of rows) {
		const key = titleKey(r.media_type, Number(r.media_tmdb_id))
		if (seen.has(key)) continue
		seen.add(key)
		const facts = snapshot.facts(key)
		if (
			facts &&
			!facts.adult &&
			facts.hasPoster &&
			facts.score != null &&
			facts.votes >= DEFINING_MIN_VOTES
		) {
			keys.push(key)
			if (keys.length === 8) break
		}
	}
	if (!keys.length) return []
	const displays = await resolved.getDisplayFields(keys)
	const names = new Set<string>()
	return keys
		.flatMap((key) => {
			const d = displays.get(key)
			if (!d || names.has(d.title)) return []
			names.add(d.title)
			return [
				{
					id: d.media_type + ":" + d.tmdb_id,
					name: d.title,
					year: d.release_year,
					poster_url: tmdb(d.poster_path, "w342"),
					goodwatch_score: d.goodwatch_overall_score_normalized_percent,
				},
			]
		})
		.slice(0, 3)
}

/** Caches defining titles per trope for half a day, skipping cache writes when the snapshot wasn't ready yet. */
export function cachedDefiningTitles(
	load: (trope: Trope) => Promise<GuestTitle[] | null>,
	ttlMs = DEFINING_TTL_MS,
) {
	const cache = new Map<string, { at: number; titles: Promise<GuestTitle[]> }>()
	return (trope: Trope) => {
		const hit = cache.get(trope.id)
		if (hit && Date.now() - hit.at < ttlMs) return hit.titles
		const entry: { at: number; titles: Promise<GuestTitle[]> } = {
			at: Date.now(),
			titles: load(trope)
				.then((titles) => {
					if (titles === null) {
						if (cache.get(trope.id) === entry) cache.delete(trope.id)
						return []
					}
					return titles
				})
				.catch((error) => {
					if (cache.get(trope.id) === entry) cache.delete(trope.id)
					throw error
				}),
		}
		cache.set(trope.id, entry)
		return entry.titles
	}
}

const definingTitles = cachedDefiningTitles((trope) => loadDefiningTitles(trope))

export const randomReads: RandomReads = {
	similarPicks: async (memberId) => {
		const { getSimilarTaste } = await import("../community/similar-taste.server.ts")
		const data = await getSimilarTaste(memberId, "taste")
		return data.matches.map((m) => m.picks.map((p) => p.mediaType + ":" + p.tmdbId))
	},
	tropeIntros: () =>
		(intros ??= (async () => {
			const [{ ownTropeDescriptions, ownTropeDescriptionsLoaded }, { tropeIntro }] =
				await Promise.all([
					import("../browse/trope-descriptions.server.ts"),
					import("../../domain/tropes/intro.ts"),
				])
			const own = await ownTropeDescriptions()
			const result = new Map<string, string>()
			for (const t of RANDOM_TROPES) {
				const intro = tropeIntro("", own.get(t.id))
				// Our own intros only, and only a first paragraph without a spoiler.
				if (
					intro.source === "goodwatch" &&
					intro.prose[0] &&
					!intro.marks?.prose[0]?.spoilers.length
				)
					result.set(t.id, intro.prose[0])
			}
			// Without the intros file, try again on the next draw.
			if (!ownTropeDescriptionsLoaded()) intros = null
			return result
		})()),
	definingTitles,
	frames: async (titleId) => {
		const { frameStills } = await import("./frame-stills.server.ts")
		return [...((await frameStills()).get(titleId) ?? [])]
	},
	votes: async (titleId) => {
		const [{ getTitleSnapshot }, { titleKey }] = await Promise.all([
			import("../title-snapshot/index.server"),
			import("../../utils/title-key.ts"),
		])
		const [kind, id] = titleId.split(":")
		return (
			getTitleSnapshot()?.facts(titleKey(kind === "show" ? "show" : "movie", Number(id)))?.votes ??
			null
		)
	},
}

// ---------- interactions ----------

type Viewer = { country: string; services?: number[] }
export interface RandomContext {
	user: string
	/** The router's quick place: the member when the link lookup answered in time, and their or the server's place. */
	memberId: string | null
	/** True when `viewer` already came from the linked member's own saved settings (never guild services). */
	memberPlace?: boolean
	viewer: Viewer
	linkedUser: (discordId: string) => Promise<string | null>
	memberRead: (
		userId: string,
		name: "get_title" | "get_settings" | "discover_titles",
		args: ReadArgs,
	) => Promise<Record<string, unknown>>
	read: typeof readGuestTool
	emojis: EmojiIds
	linkUrl: string
	reads?: Partial<RandomReads>
	random?: () => number
}
type Pressed = {
	type: number
	data?: {
		custom_id?: string
		options?: {
			name: string
			value?: string | number
			options?: { name: string; value?: unknown }[]
		}[]
	}
}

/** A /random command or a press on a draw: the card, and what was opened for the member's analytics. */
export async function randomInteraction(interaction: Pressed, ctx: RandomContext) {
	let press: ReturnType<typeof parseRandomId> = null
	if (interaction.type === 3) press = parseRandomId(interaction.data?.custom_id ?? "")
	else {
		const sub = interaction.data?.options?.[0]
		const service = sub?.options?.find((o) => o.name === "service")?.value
		if (sub && (RANDOM_KINDS as readonly string[]).includes(sub.name)) {
			if (service !== undefined && !/^[1-9]\d{0,8}$/.test(String(service)))
				return { card: textCard("Choose a service from /random gem."), memberId: ctx.memberId }
			press = {
				kind: sub.name as RandomKind,
				...(service !== undefined && sub.name === "gem" ? { service: Number(service) } : {}),
			}
		}
	}
	if (!press) return { card: textCard("Choose a draw from /random."), memberId: ctx.memberId }
	if (press.kind === "reveal" && (!press.last || !press.image))
		return { card: textCard("This frame expired. Try /random frame."), memberId: ctx.memberId }
	// A slow link lookup or missing saved country must never turn a member into a guest or inherit guild services.
	const memberId = ctx.memberId ?? (await ctx.linkedUser(ctx.user))
	let viewer = ctx.viewer
	if (memberId && !ctx.memberPlace) {
		const settings = await ctx.memberRead(memberId, "get_settings", {})
		viewer = {
			country: typeof settings.country === "string" ? settings.country : viewer.country,
			services: Array.isArray(settings.service_ids) ? (settings.service_ids as number[]) : [],
		}
	}
	const services = (viewer.services ?? []).filter((id) => Number.isSafeInteger(id) && id > 0)
	const card = await randomCard({
		...press,
		memberId,
		country: viewer.country,
		services,
		guest: (name, args, place) => ctx.read(place ?? viewer, GOODWATCH_ORIGIN, name, args),
		member: (name, args) => ctx.memberRead(memberId!, name, args),
		emojis: ctx.emojis,
		linkUrl: ctx.linkUrl,
		random: ctx.random,
		reads: ctx.reads,
	})
	return {
		card,
		memberId,
		opened: "random " + (press.kind === "reveal" ? "frame reveal" : press.kind),
	}
}

/** Service choices for /random gem: the place's providers by name, at most 25. */
export async function randomAutocomplete(
	options:
		| { name: string; options?: { name: string; value?: unknown; focused?: boolean }[] }[]
		| undefined,
	read: (name: "get_discover_filters", args: ReadArgs) => Promise<Record<string, unknown>>,
) {
	const focused =
		options?.[0]?.name === "gem" ? options[0].options?.find((o) => o.focused) : undefined
	if (focused?.name !== "service") return []
	const query = String(focused.value ?? "")
		.trim()
		.slice(0, 100)
		.toLowerCase()
	const filters = await read("get_discover_filters", {})
	return ((filters.providers ?? []) as { id: number; name: string }[])
		.filter((p) => p.name.toLowerCase().includes(query))
		.slice(0, 25)
		.map((p) => ({ name: p.name.slice(0, 100), value: String(p.id) }))
}

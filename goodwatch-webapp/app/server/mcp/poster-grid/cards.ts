// What the poster cards show for one tool result. Pure, so Node tests run it and the widget bundles it.
// Everything here comes from a tool result, which the widget treats as untrusted: a title link must lead to
// GoodWatch, every image must come from TMDB's image host, and a provider link must be http(s), or the field
// is left out.

export interface WatchOffer {
	/** "Watch on Netflix" for a direct provider link, "Where to watch" for the site's TMDB fallback. */
	label: string
	url: string
	logo: string | null
}

export interface PosterCard {
	name: string
	year: number | null
	kind: "Movie" | "Show"
	url: string
	poster: string | null
	/** The w342 file for screens with a pixel ratio of 2 and above. */
	poster2x: string | null
	backdrop: string | null
	/** The w1280 file for screens with a pixel ratio of 2 and above. */
	backdrop2x: string | null
	/** 50 to 99, or null without a GoodWatch taste match. */
	match: number | null
	/** GoodWatch score, 0 to 100. */
	score: number | null
	runtime: number | null
	tagline: string | null
}

export interface PersonCard {
	name: string
	url: string
	/** "Acting", "Directing" and so on. */
	department: string | null
	profile: string | null
	/** The h632 file for screens with a pixel ratio of 2 and above. */
	profile2x: string | null
	/** The backdrop of the person's top known-for title. */
	backdrop: string | null
	backdrop2x: string | null
	/** Up to two, as "Dune (2021)". */
	knownFor: string[]
}

export interface PosterView {
	/**
	 * "pick" is Watch next's single card; "grid" is a banner (the first title, or the person of a filmography) and a
	 * row of posters; "people" is a banner for the first person and a row of the others.
	 */
	layout: "pick" | "grid" | "people" | "message" | "empty"
	/** The line above the first title, such as "Next episode · S3 E7" or "Best match on your Wishlist". */
	eyebrow: string
	/** The episode name after the eyebrow; narrow cards leave it out. */
	eyebrowDetail: string | null
	cards: PosterCard[]
	/** A filmography's person, shown in the banner. */
	person: PersonCard | null
	people: PersonCard[]
	watch: WatchOffer | null
	pageUrl: string | null
	message: string | null
}

export const TMDB_IMAGE_ORIGIN = "https://image.tmdb.org"
export const TVDB_IMAGE_ORIGIN = "https://artworks.thetvdb.com"
const IMAGE_PATH =
	/^\/t\/p\/(w45|w92|w154|w185|w300|w342|w500|w780|w1280|h632)\/[A-Za-z0-9_-]{1,80}\.(?:jpg|jpeg|png|webp|svg)$/
// The statuses a successful tool answer can carry; any other status string is an error answer.
const OK_STATUSES = new Set(["not_started", "watching", "on_hold", "dropped", "seen"])
const MAX_CARDS = 60
const SORTS: Record<string, string> = {
	match: "Best match",
	added: "Last added",
	waiting: "Waiting longest",
	last: "Last watched",
	score: "Your top score",
	title: "First by title",
	runtime: "Longest",
}
const REASONS: Record<string, string> = {
	startShow: "Start this show",
	landed: "New on your services",
	suggestion: "A pick for you",
	notOnServices: "Closest on your Wishlist",
}

const record = (value: unknown): Record<string, unknown> | null =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null
const text = (value: unknown, max = 200): string | null =>
	typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null
const int = (value: unknown, min: number, max: number): number | null =>
	typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
		? value
		: null

/** A GoodWatch page on the given origin, or null. */
export function safePageUrl(value: unknown, origin: string): string | null {
	if (typeof value !== "string") return null
	try {
		const url = new URL(value)
		return url.origin === origin && url.protocol === "https:" ? url.href : null
	} catch {
		return null
	}
}

/** A TMDB image file, or null. `sizes` limits the size steps. */
export function safeImageUrl(value: unknown, sizes?: readonly string[]): string | null {
	if (typeof value !== "string") return null
	try {
		const url = new URL(value)
		const match = IMAGE_PATH.exec(url.pathname)
		return url.origin === TMDB_IMAGE_ORIGIN &&
			!url.search &&
			!url.hash &&
			match &&
			(!sizes || sizes.includes(match[1]))
			? url.href
			: null
	} catch {
		return null
	}
}

/** A primary actor photo from either supported image provider. */
export function safeProfileUrl(value: unknown): string | null {
	const tmdb = safeImageUrl(value, ["w45", "w185", "h632"])
	if (tmdb) return tmdb
	if (typeof value !== "string") return null
	try {
		const url = new URL(value)
		return url.origin === TVDB_IMAGE_ORIGIN &&
			!url.username &&
			!url.password &&
			!url.search &&
			!url.hash &&
			url.pathname.startsWith("/banners/") &&
			/\.(?:jpe?g|png|webp)$/i.test(url.pathname)
			? url.href
			: null
	} catch {
		return null
	}
}

/** A poster file, or null. */
export const safePosterUrl = (value: unknown) =>
	safeImageUrl(value, ["w92", "w154", "w185", "w342", "w500"])

/** A provider's link: any http(s) address. The host asks before it opens one. */
export function safeExternalUrl(value: unknown): string | null {
	if (typeof value !== "string") return null
	try {
		const url = new URL(value)
		return ["https:", "http:"].includes(url.protocol) && !url.username ? url.href : null
	} catch {
		return null
	}
}

const resized = (url: string | null, from: string, to: string) =>
	url?.includes(`/${from}/`) ? url.replace(`/${from}/`, `/${to}/`) : null

function card(value: unknown, origin: string): PosterCard | null {
	const row = record(value)
	// Titles only: a people search (get_person without an ID) lists people, which have no poster card.
	if (!row || typeof row.id !== "string" || !/^(movie|show):\d+$/.test(row.id)) return null
	const name = text(row.name)
	const url = safePageUrl(row.url, origin)
	if (!name || !url) return null
	const poster = safePosterUrl(row.poster_url)
	const backdrop = safeImageUrl(row.backdrop_url, ["w300", "w780", "w1280"])
	return {
		name,
		year: int(row.year, 1800, 2200),
		kind: typeof row.id === "string" && row.id.startsWith("show:") ? "Show" : "Movie",
		url,
		poster,
		poster2x: resized(poster, "w185", "w342"),
		backdrop,
		backdrop2x: resized(backdrop, "w780", "w1280"),
		match: int(row.match, 0, 100),
		score: int(row.goodwatch_score, 0, 100),
		runtime: int(row.runtime_minutes, 1, 2000),
		tagline: text(row.tagline, 160),
	}
}

function personCard(value: unknown, origin: string): PersonCard | null {
	const row = record(value)
	if (!row || int(row.person_id, 1, 2_000_000_000) === null) return null
	const name = text(row.name)
	const url = safePageUrl(row.url, origin)
	if (!name || !url) return null
	const profile = safeProfileUrl(row.profile_url)
	const backdrop = safeImageUrl(row.backdrop_url, ["w300", "w780", "w1280"])
	const knownFor = (Array.isArray(row.known_for) ? row.known_for : [])
		.slice(0, 2)
		.flatMap((item) => {
			const title = record(item)
			const label = text(title?.name, 80)
			if (!label) return []
			const year = int(title?.year, 1800, 2200)
			return [year === null ? label : `${label} (${year})`]
		})
	return {
		name,
		url,
		department: text(row.known_for_department, 40),
		profile,
		profile2x: resized(profile, "w185", "h632"),
		backdrop,
		backdrop2x: resized(backdrop, "w780", "w1280"),
		knownFor,
	}
}

function watchOffer(title: Record<string, unknown> | null): WatchOffer | null {
	const offers = record(title?.availability)?.offers
	if (!Array.isArray(offers)) return null
	const usable = offers
		.map(record)
		.filter((offer): offer is Record<string, unknown> =>
			Boolean(offer && safeExternalUrl(offer.url)),
		)
	const offer = usable.find((item) => item.link_kind === "provider") ?? usable[0]
	if (!offer) return null
	const name = text(offer.name, 40)
	return {
		label: offer.link_kind === "provider" && name ? `Watch on ${name}` : "Where to watch",
		url: safeExternalUrl(offer.url) as string,
		logo: safeImageUrl(offer.logo_url, ["w45", "w92", "w154"]),
	}
}

/**
 * The view for a tool result's structuredContent. `origin` is the GoodWatch site, such as https://goodwatch.app.
 * `args` are the tool call's arguments, when the host sent them: they name the library filter and search query.
 */
export function posterView(
	structured: unknown,
	origin: string,
	args: Record<string, unknown> = {},
): PosterView {
	const data = record(structured) ?? {}
	const pageUrl = safePageUrl(data.page_url, origin)
	const base = {
		eyebrowDetail: null,
		cards: [] as PosterCard[],
		person: null,
		people: [] as PersonCard[],
		watch: null,
		pageUrl,
	}
	const status = text(data.status)
	const message = text(data.message, 300)
	const notice: PosterView = {
		...base,
		layout: "message",
		eyebrow: "GoodWatch",
		message: message ?? "GoodWatch could not answer this.",
	}
	if (status && !OK_STATUSES.has(status)) return notice
	if ("pick" in data) {
		const pick = record(data.pick)
		const title = record(pick?.title)
		const one = card(title, origin)
		if (!pick || !one)
			return {
				...base,
				layout: "message",
				eyebrow: "Watch next",
				message: "There is nothing to pick right now.",
			}
		const episode = record(pick.episode)
		const code = text(episode?.code, 20)
		return {
			...base,
			layout: "pick",
			eyebrow: code ? `Next episode · ${code}` : (REASONS[String(pick.reason)] ?? "Watch next"),
			eyebrowDetail: code ? text(episode?.name, 120) : null,
			cards: [{ ...one, match: one.match ?? int(pick.match, 0, 100) }],
			watch: watchOffer(title),
			message: null,
		}
	}
	const items = Array.isArray(data.items) ? data.items : []
	// Some tools report unavailable data with a message and no status.
	const empty: PosterView =
		message || !Array.isArray(data.items)
			? notice
			: { ...base, layout: "empty", eyebrow: "", message: null }
	const query = text(args.query, 60)
	// search_people: people, not titles.
	if (items.some((item) => record(item)?.person_id !== undefined)) {
		const people = items
			.slice(0, MAX_CARDS)
			.map((item) => personCard(item, origin))
			.filter((item): item is PersonCard => item !== null)
		if (!people.length) return empty
		return {
			...base,
			layout: "people",
			eyebrow: query ? `Top result for “${query}”` : "People",
			people,
			message: null,
		}
	}
	const cards = items
		.slice(0, MAX_CARDS)
		.map((item) => card(item, origin))
		.filter((item): item is PosterCard => item !== null)
	// get_person: the person heads the card, the filmography fills the row.
	const person = personCard(data.person, origin)
	if (person)
		return {
			...base,
			layout: "grid",
			eyebrow: "Filmography",
			cards,
			person,
			message: null,
		}
	if (!cards.length) return empty
	const source = text(record(data.source)?.name, 80)
	const list = text(data.name, 80)
	const eyebrow = source
		? `More like ${source}`
		: "list_id" in data
			? list
				? `On your list “${list}”`
				: "On your list"
			: "sort" in data
				? `${SORTS[String(data.sort)] ?? "First"} ${args.filter === "want_to_see" ? "on your Wishlist" : "in My library"}`
				: "sort_used" in data
					? "Top pick in Discover"
					: query
						? `Top result for “${query}”`
						: "Top result"
	return {
		...base,
		layout: "grid",
		eyebrow,
		cards,
		message: null,
	}
}

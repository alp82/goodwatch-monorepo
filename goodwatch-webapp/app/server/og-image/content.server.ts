// Maps a page path to what its Open Graph card shows. Image fields hold remote URLs here;
// the renderer inlines them.
import { getAwardBody, getAwardCategory, getAwardCeremony } from "~/server/award-pages.server"
import { postLinkedTitles } from "~/server/blog/linked-titles.server"
import { blogPosts, findBlogPost } from "~/server/blog/posts.server"
import { getDetailsForMovie, getDetailsForShow } from "~/server/details.server"
import {
	type CombinationType,
	type DiscoverParams,
	type StreamingPreset,
	type WatchedType,
	getDiscoverResults,
} from "~/server/discover.server"
import { newDeps } from "~/server/new-on-services.server"
import { awardsContent, canonicalAwardsPath } from "~/server/og-image/awards-content.server"
import { blogCardContent, canonicalBlogPath } from "~/server/og-image/blog-content.server"
import { communityCardContent } from "~/server/og-image/community-content.server"
import { hotCardContent } from "~/server/og-image/hot-content.server"
import { statsCardContent } from "~/server/og-image/stats-content.server"
import { canonicalNewPath, newServicesContent } from "~/server/og-image/new-services-content.server"
import {
	profileCardContent,
	recapCardContent,
	recapTeaserCardContent,
} from "~/server/og-image/profile-content.server"
import { parsePairCode } from "~/domain/taste-invite"
import {
	type TitleSubPage,
	titleSubPageContent,
} from "~/server/og-image/title-sub-page-content.server"
import { getPersonProfile } from "~/server/person.server"
import { talkedAboutNowMode } from "~/server/talked-about-now/flags.server"
import { titleTropes } from "~/ui/details/tropes/title-tropes.server"
import { moods } from "~/ui/explore/category/moods"
import { type NavType, type PageData, defaultDiscoverParams, navLabel } from "~/ui/explore/config"
import { mainHierarchy, mainNavigation } from "~/ui/explore/main-nav"
import type { OgContent } from "~/ui/og-image/OgCard"
import {
	AI_CHAT_COPY,
	type CommunityCardPage,
	DEPARTMENT_LABELS,
	DISCOVERY_COPY,
	HOME_COPY,
	MEDIA_LABELS,
	STATIC_PAGE_COPY,
	topListCopy,
	categoryIndexCopy,
	collectionCopy,
	personTag,
	runtimeLabel,
	seasonsLabel,
	typeIndexCopy,
} from "~/ui/og-image/copy"
import { PROFILE_CARD_TABS, PROFILE_CARD_VIEWS } from "~/ui/og-image/profile-card-model"
import { hasGoodwatchScore } from "~/utils/ratings"
import { canonicalTitleId } from "~/utils/title-identity"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { COMMUNITY_PATHS, WATCH_PATHS } from "../../domain/member-paths.ts"

type Category = keyof typeof mainHierarchy

const tmdbImage = (size: string, path?: string | null) => (path ? tmdbImageUrl(path, size) : null)
// Some pages use local .webp backdrops, which satori can't decode.
const tmdbBackdrop = (path?: string | null) =>
	path?.startsWith("/images/") ? null : tmdbImage("w1280", path)
const hasKey = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)
const stripEmoji = (text: string) => text.replace(/\p{Extended_Pictographic}/gu, "").trim()
const TITLE_MAX_LENGTH = 80
const clip = (text: string) =>
	text.length <= TITLE_MAX_LENGTH ? text : `${text.slice(0, TITLE_MAX_LENGTH - 1).trim()}…`

const PROFILE_TABS = new Set<string>(PROFILE_CARD_TABS)
const PROFILE_VIEWS = new Set<string>(PROFILE_CARD_VIEWS)

const positiveId = (segment: string | undefined) => {
	const id = Number(segment?.split("-")[0])
	return Number.isSafeInteger(id) && id > 0 ? id : null
}

/** The last segment of a title's sub-page address (ui/details/sub-page/paths.ts, title-sub-page-content.server.ts). */
const TITLE_SUB_PAGES = ["fingerprint", "tropes", "at-a-glance"]

/** The Community pages with a card of their own, by canonical path. */
const COMMUNITY_CARD_PAGES: Record<string, CommunityCardPage> = {
	[COMMUNITY_PATHS.overview]: "overview",
	[COMMUNITY_PATHS.activity]: "activity",
	[COMMUNITY_PATHS.find]: "find",
}

/**
 * Turns any page path into the canonical path its card is cached under, such as
 * "/movie/27205" for "/movie/27205-inception". Returns null for paths that can't have a card.
 * Unknown static paths share the home card.
 */
export function canonicalOgPath(path: string): string | null {
	const segments = path.split("/").filter(Boolean)
	const [first, second, third, fourth, fifth] = segments

	if (first === "movie" || first === "show" || first === "tv") {
		const id = positiveId(second)
		// A title's sub-page (its fingerprint, tropes, at a glance) has its own card.
		const subPage = segments.length === 3 && TITLE_SUB_PAGES.includes(third ?? "")
		if (!id || (segments.length > 2 && !subPage)) return null
		const title = first === "movie" ? `/movie/${canonicalTitleId("movie", id)}` : `/show/${id}`
		return subPage ? `${title}/${third}` : title
	}
	if (first === "person") {
		const id = positiveId(second)
		if (!id || segments.length > 2) return null
		return `/person/${id}`
	}
	if (first === "movies" || first === "shows") {
		if (segments.length === 1) return `/${first}`
		if (second === "top" && segments.length === 2) return `/${first}/top`
		if (!hasKey(mainHierarchy, second) || segments.length > 3) return null
		if (third && !hasKey(mainHierarchy[second as Category], third)) return null
		return `/${segments.join("/")}`
	}
	if (first === "u") {
		// A member's profile, each of its tabs, and two sections of the Stats tab (/u/<handle>/stats/everyone and
		// /stats/sides) have their own card; list pages have theirs too (og.lists). Stats was called Taste before, and
		// card addresses already shared under /taste get the Stats cards.
		const handle = second?.toLowerCase() ?? ""
		if (!/^[a-z][a-z0-9_]{2,29}$/.test(handle)) return null
		const tab = third === "taste" ? "stats" : third === "want" ? "wishlist" : third
		// The Tropes tab has no card of its own yet: its link preview is the profile's card.
		if (tab === "tropes" && !fourth) return `/u/${handle}`
		// A year recap's card is its top 5 (#821); /teaser is its Year-in-Numbers Discord teaser (owner Q232).
		if (tab === "recap") {
			if (!/^\d{4}$/.test(fourth ?? "")) return null
			if (segments.length === 4) return `/u/${handle}/recap/${fourth}`
			if (segments.length === 5 && fifth === "teaser") return `/u/${handle}/recap/${fourth}/teaser`
			return null
		}
		if (tab === "scores" && (fourth === "not-rated" || fourth === "rate") && segments.length === 4)
			return `/u/${handle}/scores`
		// The taste invitation's Contrasts picture: two chosen groups (/stats/sides/2-4).
		if (fourth === "sides" && tab === "stats" && segments.length === 5)
			return parsePairCode(fifth ?? "") ? `/u/${handle}/stats/sides/${fifth}` : null
		if (fourth)
			return segments.length === 4 && tab === "stats" && PROFILE_VIEWS.has(fourth)
				? `/u/${handle}/stats/${fourth}`
				: null
		if (tab && !PROFILE_TABS.has(tab)) return null
		return tab ? `/u/${handle}/${tab}` : `/u/${handle}`
	}
	if (first === "new") return canonicalNewPath(segments)
	if (first?.toLowerCase() === "awards") return canonicalAwardsPath(segments)
	if (first === "blog") return canonicalBlogPath(segments, blogPosts)
	// /hot-on-socials moves to /hot.
	if ((first === "hot" || first === "hot-on-socials") && segments.length === 1) return "/hot"
	if (first === "discover") return "/discover"
	if (first === "for-you" && segments.length === 1) return WATCH_PATHS.forYou
	// By your tropes, and its old address /for-you/tropes.
	if (
		(first === "for-you" && second === "tropes" && segments.length === 2) ||
		(first === "watch" && second === "for-you" && third === "tropes" && segments.length === 3)
	)
		return WATCH_PATHS.forYouTropes
	if (first === "watch") {
		if (second === "for-you" && segments.length === 2) return WATCH_PATHS.forYou
		if (second === "movies") return WATCH_PATHS.tonight
		return WATCH_PATHS.nextEpisodes
	}
	if ((first === "explorer" || first === "map") && segments.length === 1) return "/map"

	const clean = `/${segments.join("/")}`
	// The Community Overview, Activity and Find each have their own card; the other Community pages share the home card.
	if (hasKey(COMMUNITY_CARD_PAGES, clean)) return clean
	return hasKey(STATIC_PAGE_COPY, clean) ? clean : "/"
}

// The same defaults the discover pages use for a visitor without settings. Unset filters are
// empty strings there too, even where the type doesn't allow it.
const DISCOVER_DEFAULTS: DiscoverParams = {
	type: "all",
	country: "",
	language: "en",
	watchedType: "" as WatchedType,
	minAgeRating: "",
	maxAgeRating: "",
	minYear: "",
	maxYear: "",
	minScore: "",
	maxScore: "",
	withCast: "",
	withCastCombinationType: "" as CombinationType,
	withoutCast: "",
	withCrew: "",
	withCrewCombinationType: "" as CombinationType,
	withoutCrew: "",
	withGenres: "",
	withoutGenres: "",
	withKeywords: "",
	withoutKeywords: "",
	streamingPreset: "" as StreamingPreset,
	withStreamingProviders: "",
	withStreamingTypes: "free,flatrate",
	similarTitles: "",
	fingerprintPillars: "",
	fingerprintPillarMinTier: "",
	fingerprintConditions: "",
	suitabilityFilters: "",
	contextFilters: "",
	sortBy: "popularity",
	sortDirection: "desc",
	page: 1,
}

async function discoverBackdrops(params: Partial<DiscoverParams>, size = "w780") {
	const results = await getDiscoverResults({
		...DISCOVER_DEFAULTS,
		...defaultDiscoverParams,
		...params,
	})
	return results.map((r) => tmdbImage(size, r.backdrop_path))
}

// Rotates a list by a hash of the page path, so pages that share the same results
// still lead with different titles.
const rotateByPath = <T>(items: T[], path: string) => {
	const n = Math.min(items.length, 8)
	if (!n) return items
	const k = [...path].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % n
	return [...items.slice(k), ...items.slice(0, k)]
}

// The details loaders throw a 404 Response for unknown titles; any other error is an outage.
async function loadDetails(type: "movie" | "show", id: number) {
	try {
		return type === "movie"
			? await getDetailsForMovie(
					{
						movieId: String(id),
						country: "US",
						language: "en",
					},
					{ canonical: true },
				)
			: await getDetailsForShow(
					{
						showId: String(id),
						country: "US",
						language: "en",
					},
					{ canonical: true },
				)
	} catch (error) {
		if (error instanceof Response && error.status === 404) return null
		throw error
	}
}

async function titleContent(type: "movie" | "show", id: number): Promise<OgContent | null> {
	const media = await loadDetails(type, id)
	if (!media) return null
	const d = media.details
	// A movie's length or a show's season count.
	const length =
		media.mediaType === "movie"
			? runtimeLabel(media.details.runtime)
			: media.details.number_of_seasons
				? seasonsLabel(media.details.number_of_seasons)
				: ""
	const score = d.goodwatch_overall_score_normalized_percent
	return {
		kind: "title",
		tag: [MEDIA_LABELS[type], d.release_year, length].filter(Boolean).join(" · "),
		title: clip(d.title),
		score: hasGoodwatchScore(score) && score <= 100 ? score : null,
		poster: tmdbImage("w500", d.poster_path),
	}
}

async function personContent(id: number): Promise<OgContent | null> {
	const person = await getPersonProfile(id)
	if (!person) return null
	const department = person.known_for_department
		? (DEPARTMENT_LABELS[person.known_for_department] ?? person.known_for_department)
		: null
	return {
		kind: "person",
		tag: personTag(department, person.stats.titles),
		name: clip(person.name),
		photo: tmdbImage("h632", person.profile_path),
	}
}

async function browseContent(path: string): Promise<OgContent | null> {
	const [type, category, pageKey] = path.split("/").filter(Boolean) as [NavType, Category?, string?]
	const typeLabel = navLabel[type]
	const discoverType = type === "shows" ? "show" : "movie"

	if ((category as string) === "top") {
		const backdrops = await discoverBackdrops({
			type: discoverType,
			minScore: "85",
		})
		return {
			kind: "page",
			...topListCopy(type),
			backdrop: rotateByPath(backdrops, path)[0] ?? null,
		}
	}

	if (!category) {
		const backdrops = await discoverBackdrops({
			type: discoverType,
			minScore: "75",
		})
		return {
			kind: "page",
			...typeIndexCopy(typeLabel),
			backdrop: rotateByPath(backdrops, path)[0] ?? null,
		}
	}

	const main = mainNavigation[category]
	const pages: Record<string, PageData> = mainHierarchy[category]
	if (pageKey) {
		const page = hasKey(pages, pageKey) ? pages[pageKey] : undefined
		if (!page) return null
		const backdrop =
			tmdbBackdrop(page.backdrop_path) ??
			rotateByPath(
				await discoverBackdrops({ type: discoverType, ...page.discoverParams }, "w1280"),
				path,
			)[0] ??
			null
		return {
			kind: "collection",
			...collectionCopy(typeLabel, main.label, stripEmoji(page.label)),
			subtitle: page.subtitle,
			backdrop,
			providerId:
				category === "streaming" ? page.discoverParams.withStreamingProviders || null : null,
		}
	}

	const first = Object.values(pages).find((p) => p.type === "all" || p.type === type)
	const backdrop =
		tmdbBackdrop(first?.backdrop_path) ??
		(await discoverBackdrops({ type: discoverType, ...first?.discoverParams }, "w1280"))[0] ??
		null
	return {
		kind: "collection",
		...categoryIndexCopy(typeLabel, main.label),
		subtitle: main.subtitle,
		backdrop,
		providerId: null,
	}
}

// Well-known, top-scored movies: popular, scored 80 or more, and a few years old.
async function scoredPosters(params: Partial<DiscoverParams> = {}) {
	const results = await getDiscoverResults({
		...DISCOVER_DEFAULTS,
		...defaultDiscoverParams,
		type: "movie",
		minScore: "80",
		maxYear: String(new Date().getFullYear() - 3),
		...params,
	})
	// One title per franchise, so a wall of Avengers posters doesn't crowd out the rest.
	const franchises = new Set<string>()
	return results
		.filter((r) => {
			const franchise = r.title.toLowerCase().replace(/^the /, "").split(/[\s:]/)[0]
			if (!r.poster_path || franchises.has(franchise)) return false
			franchises.add(franchise)
			return true
		})
		.map((r) => ({
			id: r.tmdb_id,
			src: tmdbImage("w342", r.poster_path),
			score: r.goodwatch_overall_score_normalized_percent ?? null,
		}))
}

const toPoster = ({ src, score }: { src: string | null; score: number | null }) => ({
	src,
	score,
})

// The answer to the card's search (DISCOVERY_COPY.discover.search) from the live search on November 2, 2026, its
// less known titles left out. Fixed, since a search costs money and a card is drawn without a visitor asking for one.
const DISCOVER_SEARCH_POSTERS = [
	"/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg", // Game of Thrones
	"/yaGt4GIutpbXHsv48tWceWg6s56.jpg", // Avatar: The Last Airbender
	"/zjQTSYZEmy0GVnK1aFLvNiAwluo.jpg", // The Legend of Vox Machina
	"/m3ru6JG7qQ8nZQiZeviYZWPjsl.jpg", // Masters of the Universe: Revolution
	"/bMXWXKM9ydUmMTNvDnYo9QtCBRt.jpg", // The Lord of the Rings: The Rings of Power
	"/7V0Ebks0GgpKvQ7QbLAIdX5dos4.jpg", // House of the Dragon
	"/k8yARbD9iYn2nRX2HvsopfKDN2r.jpg", // A Knight of the Seven Kingdoms
	"/g6tIKGc3f1H5QMz1dcgCwADKpZ7.jpg", // His Dark Materials
	"/ihBi24EIr5kwAeY2PqmsgAcCj4n.jpg", // The Wheel of Time
	"/gxTojpKEOtue85EEFlozwRbDXwJ.jpg", // The Seven Deadly Sins
	"/d7PIRa6ez7ZEl9D4JUrnSsmcnVD.jpg", // The Dragon Prince
	"/qJTZanXDiJKABLNGRM9LmSg8YT7.jpg", // The Mighty Nein
]

function discoverCardContent(): OgContent {
	return {
		kind: "discovery",
		feature: "discover",
		groups: [
			{
				label: "",
				posters: DISCOVER_SEARCH_POSTERS.map((path) => ({
					src: tmdbImage("w342", path),
					score: null,
				})),
			},
		],
	}
}

// Params for titles in every given mood: their fingerprint conditions and context filters all apply.
const allMoods = (keys: readonly string[]): Partial<DiscoverParams> => {
	const params = keys.map((key) => moods[key].discoverParams ?? {})
	const conditions = params.flatMap((p) =>
		p.fingerprintConditions ? JSON.parse(p.fingerprintConditions) : [],
	)
	const contexts = params.flatMap((p) => p.contextFilters || [])
	return {
		fingerprintConditions: JSON.stringify([{ logic: "AND", conditions }]),
		contextFilters: contexts.join(","),
	}
}

async function explorerCardContent(): Promise<OgContent> {
	const { islands, bridge } = DISCOVERY_COPY.explorer
	const [first, second, shared] = await Promise.all([
		...islands.map((island) => scoredPosters(allMoods([island.mood]))),
		scoredPosters(allMoods(islands.map((island) => island.mood))),
	])
	const sharedIds = new Set(shared.map((p) => p.id))
	// An island's picks lead when the mood still includes them, then its top titles follow.
	const only = (posters: typeof first, picks: readonly number[] = []) =>
		[
			...picks.flatMap((id) => posters.filter((p) => p.id === id)),
			...posters.filter((p) => !picks.includes(p.id)),
		]
			.filter((p) => !sharedIds.has(p.id))
			.slice(0, 2)
			.map(toPoster)
	return {
		kind: "discovery",
		feature: "explorer",
		groups: [
			{ label: islands[0].label, posters: only(first, islands[0].picks) },
			{ label: islands[1].label, posters: only(second, islands[1].picks) },
			{ label: bridge.label, posters: shared.slice(0, 3).map(toPoster) },
		],
	}
}

// Top-scored movies and shows on the service the chat asks about.
async function chatCardContent(): Promise<OgContent> {
	const posters = await scoredPosters({
		type: "all",
		country: "US",
		withStreamingProviders: AI_CHAT_COPY.providerId,
	})
	return { kind: "chat", posters: posters.slice(0, 3).map(toPoster) }
}

// The example taste that visitors see on the page, over a wall of top-scored posters. A shared link has no viewer, so
// the card never shows a member's own taste.
async function forYouCardContent(): Promise<OgContent> {
	const { getTastePortrait, portraitViewer } = await import("~/server/taste-portrait/index.server")
	const who = await portraitViewer(
		new Request(`https://goodwatch.app${WATCH_PATHS.forYou}`),
		undefined,
		null,
	)
	const [fingerprint, posters] = await Promise.all([
		getTastePortrait(who, "fingerprint"),
		scoredPosters(),
	])
	// Right after a start the title snapshot isn't loaded; throwing keeps the generic card from being stored.
	if (fingerprint.status !== "ready")
		throw new Error(`For you card: taste is ${fingerprint.status}`)
	return {
		kind: "for-you",
		attributes: fingerprint.attributes.map(({ key, label, family, edge }) => ({
			key,
			label,
			family,
			edge,
		})),
		// Discover can list a title twice; each shows once (the card also drops repeated pictures).
		posters: [...new Map(posters.map((p) => [p.id, p.src])).values()].slice(0, 20),
	}
}

async function staticPageContent(path: string): Promise<OgContent> {
	if (path === "/discover") return discoverCardContent()
	if (path === WATCH_PATHS.forYou) return forYouCardContent()
	if (path === WATCH_PATHS.forYouTropes) return { kind: "tropes" }
	if (path === "/use-with-ai") return chatCardContent()
	if (path === "/map") return explorerCardContent()
	const page = STATIC_PAGE_COPY[path] ?? HOME_COPY
	const backdrops = await discoverBackdrops({ type: "movie", minScore: "80" })
	// Taste pages skip the rotation, so they lead with a different title than the other main pages.
	const backdrop = path.startsWith("/taste") ? backdrops[2] : rotateByPath(backdrops, path)[0]
	// Rate titles: the taste bar card over the same backdrop (TasteQuizCard.tsx).
	if (path === "/taste/quiz") return { kind: "taste-quiz", backdrop: backdrop ?? null }
	return { kind: "page", ...page, backdrop: backdrop ?? null }
}

// A blog post's card: the backdrop of a title it links to, else a top-scored movie's.
function blogContent(path: string) {
	return blogCardContent(path, {
		post: findBlogPost,
		linkedTitles: postLinkedTitles,
		backdrop: async (type, id) =>
			tmdbBackdrop((await loadDetails(type, id))?.details.backdrop_path),
		fallbackBackdrop: async () =>
			rotateByPath(await discoverBackdrops({ type: "movie", minScore: "80" }, "w1280"), path)[0] ??
			null,
	})
}

// The Hot on socials card: the page's own ranking, while the page is on for guests.
async function hotContent() {
	const { getHotOnSocials } = await import("~/server/talked-about-now/start-row.server")
	return hotCardContent({
		enabled: () => talkedAboutNowMode("row") === "on",
		ranking: () => getHotOnSocials(),
	})
}

// A Community page's card, from the same public data the page reads (community-content.server.ts).
async function communityContent(page: CommunityCardPage) {
	const [{ communityOverview }, { readPublicWeek }, { cardFace }] = await Promise.all([
		import("~/server/community/overview.server"),
		import("~/server/community/activity.server"),
		import("~/server/og-image/member-photo.server"),
	])
	const now = Date.now()
	return communityCardContent(page, {
		now,
		week: () => communityOverview(now),
		// The cached week keeps the newest public ratings, so the card never waits on the live feed.
		feed: async () => (await communityOverview(now)).newest,
		publicWeek: () => readPublicWeek(now),
		picture: cardFace,
	})
}

/**
 * What the card for a canonical path (see canonicalOgPath) shows, or null when the page has
 * no data. Throws when the data can't be loaded.
 */
export async function resolveOgContent(path: string): Promise<OgContent | null> {
	const [first, second, third, fourth, fifth] = path.split("/").filter(Boolean)
	if ((first === "movie" || first === "show") && third)
		return titleSubPageContent(first, Number(second), third as TitleSubPage, {
			details: loadDetails,
			tropes: titleTropes,
		})
	if (first === "movie" || first === "show") return titleContent(first, Number(second))
	if (first === "person") return personContent(Number(second))
	if (first === "u" && third === "recap")
		return fifth === "teaser"
			? recapTeaserCardContent(second, Number(fourth))
			: recapCardContent(second, Number(fourth))
	if (first === "u") return profileCardContent(second, third, fourth, fifth)
	if (first === "movies" || first === "shows") return browseContent(path)
	if (first === "new") return newServicesContent(path, newDeps)
	if (first === "blog" && second) return blogContent(path)
	if (first === "hot") return hotContent()
	if (path === "/stats")
		return statsCardContent({
			snapshot: async () => (await import("~/server/stats/stats.server")).readStatsSnapshot(),
		})
	if (hasKey(COMMUNITY_CARD_PAGES, path)) return communityContent(COMMUNITY_CARD_PAGES[path])
	if (first === "awards")
		return awardsContent(path, {
			body: getAwardBody,
			ceremony: getAwardCeremony,
			category: getAwardCategory,
		})
	return staticPageContent(path)
}

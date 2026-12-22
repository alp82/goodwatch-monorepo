import { WATCH_PATHS } from "../../domain/member-paths.ts"
import { MOOD_BY_KEY } from "../../domain/moods.ts"
// Every piece of text the Open Graph cards show, in one place to review and edit.
// After changing a card's text, bump its version in card-versions.ts (or, for every card, CACHE_PREFIX in
// app/server/og-image/store.server.ts), or cached cards keep the old text for up to a day.
//
// Text that comes from elsewhere:
// - Mood, streaming, and genre names and subtitles: app/ui/explore/category/*.ts and
//   app/ui/explore/main-nav.ts (shared with the pages themselves).
// - Score words such as "Masterpiece": scoreLabels in app/utils/ratings.ts.
// - Titles, names, years, and runtimes: the database.
// - A blog post's kind, headline and preview line: app/content/blog/posts.json.
// - The Community card's score counts ("101 tens"): the Overview's own words, app/ui/community/overview/words.ts.

// Relative with the extension, because copy.test.ts runs this file in plain Node.
import { type TopKind, listName, listNoun } from "../../domain/top-lists.ts"
import { countOf } from "../community/overview/words.ts"
import { TONIGHT_ASK } from "../connector/example-prompts.ts"

export const BRAND_NAME = "GoodWatch"

// Subtexts longer than this are left off the card, because they can't be read at a glance.
export const SUBTEXT_MAX_LENGTH = 40

type PageCopy = { tag: string; title: string; subtitle: string }

// Movies and shows: the tag above the title, such as "Movie · 2010 · 2h 28m".
export const MEDIA_LABELS = { movie: "Movie", show: "TV Show" } as const
/** A movie's length, such as "2h 16m", "1h", or "45m". Empty without a positive whole number of minutes. */
export const runtimeLabel = (minutes: number | null | undefined) => {
	if (!minutes || !Number.isFinite(minutes) || minutes <= 0) return ""
	const whole = Math.round(minutes)
	const hours = Math.floor(whole / 60)
	const rest = whole % 60
	return [hours ? `${hours}h` : "", rest ? `${rest}m` : ""].filter(Boolean).join(" ")
}

export const seasonsLabel = (count: number) => `${count} season${count > 1 ? "s" : ""}`

// People: the tag above the name, such as "Actor · 198 titles".
export const DEPARTMENT_LABELS: Record<string, string> = {
	Acting: "Actor",
	Directing: "Director",
	Writing: "Writer",
	Production: "Producer",
}
// TMDB leaves the department empty for some people: the tag is then the title count alone.
export const personTag = (department: string | null, titles: number) =>
	[department, `${titles} titles`].filter(Boolean).join(" · ")

// /movies and /shows. typeLabel is "Movies" or "TV Shows".
export const typeIndexCopy = (typeLabel: string): PageCopy => ({
	tag: typeLabel,
	title: `The best ${typeLabel.toLowerCase()} to watch right now`,
	subtitle:
		typeLabel === "Movies"
			? "By genre, mood, or streaming service. Scored from IMDb, Letterboxd, Rotten Tomatoes, and Metacritic."
			: "By genre, mood, or streaming service. Scored from IMDb, Rotten Tomatoes, and Metacritic.",
})

// /movies/top, /shows/top and /all/top.
export const topListCopy = (kind: TopKind): PageCopy => ({
	tag: listName(kind),
	title: `Top ${listNoun(kind)} of all time`,
	subtitle: "Ranked by GoodWatch score",
})

// /movies/moods, /shows/genres, and so on. categoryLabel is "Moods", "Streaming", "Genres".
export const categoryIndexCopy = (typeLabel: string, categoryLabel: string) => ({
	tag: `Browse ${typeLabel}`,
	title: `${typeLabel} by ${categoryLabel.toLowerCase()}`,
})

// /movies/moods/scary and so on. pageLabel is "Scary", "Netflix", "Comedy".
export const collectionCopy = (typeLabel: string, categoryLabel: string, pageLabel: string) => ({
	tag: `${categoryLabel} · ${typeLabel}`,
	title: `${pageLabel} ${typeLabel}`,
})

// Home, and every page without its own entry below.
export const HOME_COPY: PageCopy = {
	tag: "GoodWatch",
	title: "What should you watch next?",
	subtitle:
		"Every streaming service, every rating, one place. Find movies and shows by mood, vibe, and where they stream.",
}

// Main pages, keyed by path.
export const STATIC_PAGE_COPY: Record<string, PageCopy> = {
	"/": HOME_COPY,
	"/discover": {
		tag: "Discover",
		title: "Discover your next favorite",
		subtitle: "Filter by streaming service, score, mood, cast, and more.",
	},
	"/people": {
		tag: "People",
		title: "Popular actors",
		subtitle: "Their best-known movies and shows",
	},
	"/how-it-works": {
		tag: "How it works",
		title: "How GoodWatch works",
		subtitle: "One score, every service, picks for your taste.",
	},
	"/about": {
		tag: "About",
		title: "Why GoodWatch exists",
		subtitle: "Made by people who watch too much.",
	},
	// Drawn as the numbers card (STATS_CARD_COPY). Listed here so the path has a card of its own.
	"/stats": {
		tag: "In numbers",
		title: "GoodWatch in numbers",
		subtitle: "Every movie, show, score and streaming offer, counted daily.",
	},
	"/streaming-changes": {
		tag: "Streaming changes",
		title: "What arrived and left on US streaming",
		subtitle: "Every big service, counted daily by GoodWatch.",
	},
	// A post's card takes its text from app/content/blog/posts.json (server/og-image/blog-content.server.ts).
	"/blog": {
		tag: "Blog",
		title: "Studies and notes",
		subtitle: "Data studies and how GoodWatch is built.",
	},
	"/taste": {
		tag: "Taste profile",
		title: "Your taste",
		subtitle: "We understand what you really love in movies and shows.",
	},
	// Drawn as the taste bar card (TASTE_QUIZ_CARD_COPY). Listed here so the path has a card of its own.
	"/taste/quiz": {
		tag: "Your taste",
		title: "5 liked titles. Your taste is ready.",
		subtitle: "",
	},
	"/lists/new": {
		tag: "Top 5",
		title: "Rank your top 5. Share it.",
		subtitle: "Pick five movies or shows, choose a card design, and share the link.",
	},
	[WATCH_PATHS.nextEpisodes]: {
		tag: "Watch",
		title: "Your next episodes",
		subtitle: "Continue your shows and find what to start next.",
	},
	[WATCH_PATHS.forYou]: {
		tag: "For you",
		title: "Picks for your taste",
		subtitle: "Movies and shows that fit what you love.",
	},
	[WATCH_PATHS.tonight]: {
		tag: "Want to See",
		title: "Your watch-next list",
		subtitle: "Everything you want to watch, and where it streams.",
	},
	"/sign-in": {
		tag: "Sign in",
		title: "Welcome back",
		subtitle: "Pick up where you left off.",
	},
	"/sign-up": {
		tag: "Sign up",
		title: "Watch what you love",
		subtitle: "Track, rate, and get picks tailored to your taste.",
	},
	"/privacy": {
		tag: "Privacy",
		title: "Privacy policy",
		subtitle: "Why your taste is safe with us.",
	},
	// Drawn as the chat card (AI_CHAT_COPY). Listed here so the path has a card of its own.
	"/use-with-ai": {
		tag: "Use with AI",
		title: "Ask your AI what to watch",
		subtitle: "GoodWatch in Claude, ChatGPT and more. It knows your taste.",
	},
	"/discord": {
		tag: "Discord bot",
		title: "GoodWatch in Discord",
		subtitle: "Pick what to watch, right in the chat.",
	},
	"/yepwatch": {
		tag: "YepWatch",
		title: "Find a movie you all want to watch.",
		subtitle: "Vote in private and see what everyone likes.",
	},
	"/support": {
		tag: "Support",
		title: "How can we help?",
		subtitle: "Write to us, fix an AI app, or get back into your account.",
	},
	"/disclaimer": {
		tag: "Disclaimer",
		title: "Disclaimer",
		subtitle: "GoodWatch sources and attributions.",
	},
	"/settings": {
		tag: "Settings",
		title: "Your settings",
		subtitle: "Country, streaming services, and account.",
	},
}

// /discover and /map: headline lines are set as written, one per line.
export const DISCOVERY_COPY = {
	discover: {
		lines: ["Describe it.", "We find it."],
		// The wall under it is this search's answer: DISCOVER_SEARCH_POSTERS in server/og-image/content.server.ts.
		search: "epic fantasy shows",
	},
	explorer: {
		tag: "Explorer",
		lines: ["Get lost in", "good movies"],
		subtitle: "Every mood is an island. The best finds are in between.",
		// Keys into moods in app/ui/explore/category/moods.ts. The bridge shows titles in both.
		islands: [
			// Preferred picks, as TMDB ids: Inception and The Matrix.
			{
				label: MOOD_BY_KEY.mind.name,
				mood: "mind-bending",
				picks: [27205, 603],
			},
			// The Grand Budapest Hotel and Back to the Future, so the island isn't family animation.
			{ label: MOOD_BY_KEY.funny.name, mood: "funny", picks: [120467, 105] },
		],
		bridge: { label: `${MOOD_BY_KEY.mind.name} + ${MOOD_BY_KEY.funny.name}` },
	},
} as const

// /use-with-ai: the pitch, and the chat on the dark panel. The prompt is the page's own example, in the casual voice
// example-prompts.ts keeps; the posters are top-scored titles on the service it names (STREAMING_PROVIDER_ID).
export const AI_CHAT_COPY = {
	tag: "Use with AI",
	lines: ["Ask your AI", "what to watch"],
	subtitle: "In Claude, ChatGPT and more.",
	prompt: TONIGHT_ASK,
	// TMDB watch provider id of the service the prompt names: Netflix.
	providerId: "8",
	toolLine: "Used GoodWatch",
	reply: "Top picks on Netflix for your taste.",
} as const

// The /taste/quiz card: the rating flow's taste bar, lit as at a milestone, with its words (ui/rating-flow/words.ts,
// tasteBarWords) across the seam between the backdrop and the band, and the band's headline under it.
export const TASTE_QUIZ_CARD_COPY = {
	tag: "Your taste",
	title: "5 liked titles. Your taste is ready.",
	bar: "Your taste is ready",
	line: "5 liked · picks waiting",
	// The dots of the flow's top row, all lit.
	dots: 5,
} as const

// The /for-you card. The family words match the pills on the page.
export const FOR_YOU_CARD_COPY = {
	title: ["For", "you"],
	line: "Recommendations for your taste",
	families: {
		feel: "Feel",
		humor: "Humor",
		world: "World",
		story: "Story",
		craft: "Craft",
	},
} as const

// The member profile cards (/u/<handle> and its tabs). No counts and no viewer type: lines use shares and words.
// The cards of the "New on your services" pages (/new): a service in a country, a country, the member's own page, and
// the share link that sends each viewer to their own country.
export const NEW_SERVICES_CARD_COPY = {
	service: (brand: string) => `New on ${brand}`,
	country: "New on streaming",
	member: "New on your services",
	shareTag: "In your country",
	tally: (count: number) =>
		count === 1 ? "1 new movie or show" : `${count.toLocaleString("en-US")} new movies and shows`,
	// The member card's wall marks a few services as the viewer's own, the rest step back.
	memberPicks: ["netflix", "hulu", "paramount-plus"],
	// The share card's disc: a few countries' flags stand for "yours, wherever you are".
	shareFlags: ["US", "DE", "GB", "JP"],
} as const

export const PROFILE_CARD_COPY = {
	/** Under the picks on the main card: the question a visitor answers by opening the profile. */
	teaser: "How well does your taste match?",
	tabs: {
		seen: "Seen",
		scores: "Scores",
		wishlist: "Want to See",
		shows: "Shows",
		lists: "Lists",
		stats: "Stats",
	},
	/** Header names of the Stats tab sections with a card of their own (/u/<handle>/stats/<view>). */
	views: {
		everyone: "Vs everyone",
		sides: "Taste groups",
	},
	/** The everyone card's legend. */
	theirScore: "Their score",
	everyoneScore: "Everyone",
	/** The taste groups card: "Loves X", "And just as much Y". */
	loves: "Loves",
	justAsMuch: "And just as much",
	topScores: "Top scores",
	latestAdditions: "Latest additions",
	wishlistLine: "Next on their list",
	watchingLine: "What they're watching now",
	followingLine: "The shows they follow",
	tasteGroups: "Their taste groups",
	seenLine: (medium: string, decade: string | null) =>
		decade ? `${medium} · leans ${decade}` : medium,
	tasteLine: (pulls: string) => `Drawn to ${pulls}`,
	movies: "Movies",
	shows: "Shows",
} as const

// The cards of the awards pages (/awards). Category names, body names and titles come from the award data
// (domain/award-pages.ts). No counts: a card never says how many awards a title won.
export const AWARDS_CARD_COPY = {
	hubTag: "Film and TV awards",
	hub: "Award winners",
	/** The hub's row: these bodies in this order, each with its latest top winner. Slugs from AWARD_BODIES. */
	hubBodies: ["oscars", "emmys", "golden-globes", "bafta", "cesars"],
	body: (name: string) => `${name} winners`,
	/** A body's tag when its official name is its page name ("César Awards"), from its kind ("Film"). */
	kindTag: (kind: string) => `${kind} awards`,
	/** Under the year on a ceremony's card. */
	yearLine: "Winners",
} as const

// The card of the Hot on socials page (/hot, HotCard.tsx): the headline beside the ranking's top five, each with its
// rank, its name and its daily reads. The names come from the ranking.
export const HOT_CARD_COPY = {
	tag: "Talked about now",
	headline: "Hot on socials",
	rank: (rank: number) => `#${rank}`,
} as const

// The card of GoodWatch in numbers (/stats, StatsCard.tsx): four of the page's numbers stacked on ink, each with its
// words, and "Stats" on an amber strip. The numbers come from the page's daily snapshot.
export const STATS_CARD_COPY = {
	strip: "Stats",
	updated: "Updated every day.",
	titles: "movies and shows",
	years: "years to watch all",
	/** The most common movie title: "173 movies called Home". */
	commonTitle: (title: string) => `movies called ${title}`,
	/** The longest movie, by name; `longestShort` when the name doesn't fit beside the number. */
	longest: (title: string) => `${title}, the longest movie`,
	longestShort: "the longest movie",
	hours: (hours: number) => `${hours} h`,
} as const

export type CommunityCardPage = "overview" | "activity" | "find"

// The cards of the Community pages (CommunityCards.tsx): /community's score columns under "COMMUNITY / THIS WEEK", and
// beside an amber strip that names the page, Activity's newest ratings and Find's pitch with two members who scored
// alike (faces only, no names). Titles, handles and counts come from the week's public data. A week too thin to draw
// shows the strip with the page's pitch alone.
export const COMMUNITY_CARD_COPY = {
	community: "Community",
	/** /community's header, after "COMMUNITY /". */
	header: "This week",
	/** Under each score chip, as the Overview says it: "101 tens", "a single 9", "no fives". */
	countOf,
	/** The strip's big word, and the line under it. */
	strip: { overview: "Community", activity: "Activity", find: "Find" },
	stripLine: { overview: "This week", activity: "As it happens", find: "Members like you" },
	/** The headline on ink when there is no list to show: always on Find, on the others when the week is thin. Set as
	 * written, one line each. */
	pitch: {
		overview: ["What members", "rate this week"],
		activity: ["What members are", "rating right now"],
		find: ["Find people who", "rate like you"],
	},
	/** Find: beside the two members' faces. */
	sameScore: (titles: number) => `Same score on ${titles.toLocaleString("en-US")} titles this week`,
} as const satisfies {
	strip: Record<CommunityCardPage, string>
	stripLine: Record<CommunityCardPage, string>
	pitch: Record<CommunityCardPage, readonly string[]>
	[key: string]: unknown
}

// The card of By your tropes (/watch/for-you/tropes, TropesCard.tsx): a cloud of trope names in three sizes. A shared
// link has no viewer, so the cloud is a fixed set: four epic, four hilarious and four relatable tropes, in the order
// they sit in the cloud. `weight` 3 sets largest; weight 1 sets smallest, in a lighter ink.
export const TROPES_CARD_COPY = {
	tag: "By your tropes",
	tropes: [
		{ name: "Heroic Sacrifice", weight: 3 },
		{ name: "Deadpan Snarker", weight: 2 },
		{ name: "Oh, Crap!", weight: 2 },
		{ name: "Leeroy Jenkins", weight: 1 },
		{ name: "Cringe Comedy", weight: 2 },
		{ name: "The Chosen One", weight: 1 },
		{ name: "Too Dumb to Live", weight: 2 },
		{ name: "Large Ham", weight: 1 },
		{ name: "Mundane Made Awesome", weight: 3 },
		{ name: "Rousing Speech", weight: 1 },
		{ name: "I Need a Freaking Drink", weight: 1 },
		{ name: "Big Damn Heroes", weight: 2 },
	],
} as const satisfies {
	tag: string
	tropes: { name: string; weight: 1 | 2 | 3 }[]
}

// The cards of a title's sub-pages (TitleSubPageCards.tsx): its fingerprint, tropes and at a glance. The title's own
// name, effects, tropes and facts fill them; these are the words around them.
export const TITLE_SUB_PAGE_CARD_COPY = {
	/** Fingerprint: above the title, as "Fingerprint · Movie · 2021". */
	fingerprintTag: "Fingerprint",
	/** Tropes: the tag in the corner and the count under the poster. */
	tropesTag: "Tropes",
	tropesCount: (n: number) => `${n.toLocaleString("en-US")} trope${n === 1 ? "" : "s"}`,
	/** At a glance: the tile labels. */
	tiles: {
		released: "Released",
		firstAired: "First aired",
		runtime: "Runtime",
		seasons: "Seasons",
		episodes: "Episodes",
		rated: "Rated",
		madeIn: "Made in",
		language: "Language",
		boxOffice: "Box office",
		genres: "Genres",
	},
} as const

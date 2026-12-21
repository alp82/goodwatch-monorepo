import { deliver } from "../badges/ai.ts"
import { record } from "../badges/record.server.ts"
import { SIMILAR_TASTE_NAME } from "../../domain/profile.ts"
import { member } from "../../domain/member-paths.ts"
import { getCachedProfileByUserId } from "../share-lists/view.server"
import { McpServer } from "@modelcontextprotocol/server"
import * as z from "zod4"
import { counter, durationBuckets, histogram } from "../metrics/registry.server.ts"
import {
	type DiscoverFilterArgs,
	discoverFilters,
	isDiscoverySearch,
	validDiscoverRanges,
} from "./discover-filters.ts"
import { instrumentMcpServer } from "./analytics.server.ts"
import { mcpServerInfo } from "./identity.ts"
import { resultFacts, withPageLink } from "./links.ts"
import { readToolEnabled, writeToolEnabled } from "./policy.server.ts"
import { registerPrompts } from "./prompts.server.ts"
import { POSTER_GRID_TOOLS, posterGridToolMeta, registerPosterGrid } from "./poster-grid.server.ts"
import type { RankedSearch } from "./ranked.server.ts"
import {
	memberListParams,
	validMemberLists,
	paging,
	selected,
	similarTitles,
	titleDetails,
	titleDetailsOutput,
} from "./schemas.ts"
import type { enrichTitleResults } from "./title-results.server.ts"
import { registerWriteTools, writeToolDefinitions } from "./write-tools.server.ts"

const calls = counter(
	"goodwatch_mcp_tool_calls_total",
	"MCP tool calls by outcome.",
	["tool", "outcome"],
	64,
)
const durations = histogram(
	"goodwatch_mcp_tool_duration_seconds",
	"MCP tool duration.",
	["tool"],
	durationBuckets,
	32,
)
type EnrichTitleResults = typeof enrichTitleResults
export type ReadToolName =
	| "search_titles"
	| "discover_titles"
	| "get_discover_filters"
	| "get_title"
	| "get_similar_titles"
	| "get_my_shows"
	| "get_show_progress"
	| "get_tonight"
	| "get_library"
	| "get_taste"
	| "get_similar_taste"
	| "get_following_activity"
	| "get_badges"
	| "get_recap"
	| "search_people"
	| "get_person"
	| "get_my_lists"
	| "get_list"
	| "get_settings"
/** The fields that name one title, in read and write calls alike. */
export interface TitleSelector {
	title_id?: string
	title_name?: string
	year?: number
}
export interface ReadArgs extends DiscoverFilterArgs, TitleSelector {
	/** Internal callers can avoid recent picks; not exposed by the MCP schema. */
	exclude_title_ids?: string[]
	cursor?: string
	limit?: number
	query?: string
	ranked?: boolean
	for_you?: boolean
	exclude_seen?: boolean
	filter?: string
	sort?:
		| "added"
		| "waiting"
		| "last"
		| "score"
		| "title"
		| "match"
		| "runtime"
		| "for_you"
		| "newest"
	kind?: "all" | "movie" | "show"
	person_id?: number
	role?: "all" | "acting" | "directing" | "writing"
	list_id?: string
	include?: ("cast" | "scores" | "analysis" | "seasons" | "episodes")[]
	season_number?: number
	episode_cursor?: string
	episode_limit?: number
}
export const readToolDefinitions: {
	name: ReadToolName
	title: string
	description: string
	schema: z.ZodType<ReadArgs>
}[] = [
	{
		name: "search_titles",
		title: "Search titles by name",
		description:
			"Search movie and show names across the GoodWatch catalog, separate from your library. For seen, wishlist and not_interested, include applies no restriction, exclude removes matches and only requires a match. Seen and Wishlist default to include. Name lookup includes Not interested by default. Ranked and Discover exclude them. Legacy seen_only, wishlist_only and exclude_seen are deprecated. Name lookup by default; for descriptive queries, explicitly set ranked=true for an optional smarter match, ordered For you by default. Defaults to everywhere and includes seen titles. get_discover_filters describes every filter group, scales, presets, names and example calls. similar_to filters similar titles; more_like/less_like add temporary taste hints; people filters cast/crew; original_languages selects original language codes such as en, production_countries matches any production country, including co-productions, regardless of language, streaming_country selects viewing availability, and rating_country selects age ratings independently. Use the shared Discover filters to narrow by type, genres, years, runtime, score, services, moods and more; filters accept catalog genre and provider IDs. Tag groups match any pick by default; match_all requires all picks in the named groups. Repeat filters with offset cursors; ranked cursors inherit their view. Except when paging with a ranked cursor, a missing, empty or whitespace-only query runs the native Discover path, filters and For you default; ranked is ignored and no smarter-match attempt is charged. seen=exclude returns only unseen results, filtered before pagination. Returns up to 40 results by default; limit bounds the page size. Different works can share a name and year: use runtime_minutes to distinguish them. Smarter matches allow 20 uncached attempts per member per UTC day, one in flight, normalized queries cached for 60 seconds and paging is free.",
		schema: z
			.object({
				...discoverFilters,
				query: z
					.string()
					.trim()
					.max(120)
					.default("")
					.describe("A title name or descriptive query. Blank queries run discovery."),
				ranked: z
					.boolean()
					.default(false)
					.describe(
						"Use an optional smarter match for descriptive queries instead of name lookup. Costs one of 20 daily attempts unless cached; paging is free.",
					),
				...paging,
				limit: z.number().int().min(1).max(40).default(40),
				for_you: z
					.boolean()
					.optional()
					.describe(
						"Smarter matches: use the site's For you ordering (default true). Keep unchanged when paging; a cursor inherits its original filters.",
					),
				exclude_seen: z
					.boolean()
					.optional()
					.describe(
						"Deprecated. Use seen=exclude instead of true. True uses the site's Not seen yet rule: exclude rated, watched, in-progress, on-hold, dropped and quiz-skipped titles. Apply natively before paging.",
					),
				cursor: z
					.string()
					.regex(/^(offset:[0-9]{1,8}|ranked:[a-f0-9]{32}:[0-9]{1,8})$/)
					.optional(),
			})
			.strict()
			.refine(
				validDiscoverRanges,
				"Use ascending year/runtime bounds, choose either saved services or explicit providers, and avoid conflicting seen or wishlist filters (including seen_only with exclude_seen=true)",
			)
			.refine(
				(value) =>
					!value.cursor ||
					(value.cursor.startsWith("ranked:")
						? value.ranked
						: !value.ranked || isDiscoverySearch(value)),
				"Smarter matches use ranked: result cursors; name lookup and discovery use offset: cursors",
			),
	},
	{
		name: "discover_titles",
		title: "Discover movies and shows",
		description:
			"Discover without a query using the same catalog, filters and ordering as GoodWatch Discover/Explore. get_discover_filters describes every filter group, scales, presets, names and example calls. similar_to filters similar titles; more_like/less_like add temporary taste hints; people filters cast/crew; original_languages selects original language codes such as en, production_countries matches any production country, including co-productions, regardless of language, streaming_country selects viewing availability, and rating_country selects age ratings independently. For you by default; everywhere and seen titles included. Choose popularity, newest, score or match ordering. Use on_my_services=true for saved services, or providers for specific services, in your saved country. Tag groups match any pick by default; match_all requires all picks in the named groups. Not interested titles are excluded by default. For seen, wishlist and not_interested, include applies no restriction, exclude removes matches and only requires a match. Seen and Wishlist default to include. Legacy seen_only, wishlist_only and exclude_seen are deprecated. Use minimum_match=60 for 60%+, or outside_usual for taste match 50–59. Filters apply before pagination. Repeat filters when paging with offset cursors. Returns up to 40 titles and a Discover page_url. See page_note when the website cannot reproduce wishlist=exclude or not_interested=only.",
		schema: z
			.object({
				...discoverFilters,
				...paging,
				limit: z.number().int().min(1).max(40).default(40),
				for_you: z.boolean().optional(),
				exclude_seen: z
					.boolean()
					.optional()
					.describe("Deprecated. Use seen=exclude instead of true."),
			})
			.strict()
			.refine(
				validDiscoverRanges,
				"Use ascending year/runtime bounds, choose either saved services or explicit providers, and avoid conflicting seen or wishlist filters (including seen_only with exclude_seen=true)",
			),
	},
	{
		name: "get_discover_filters",
		title: "Get Discover filter options",
		description:
			"List Discover metadata for discover_titles and search_titles: exact genres, provider IDs/names in your saved country (plus saved providers), saved services, shared score scales and range presets with existing arguments, Released and length presets, mood keys/names/old-name aliases, taste and list filters, match_all, rating_country and facts_available. Industry/region options include usable production_countries arguments. filter_groups explains every argument with use cases; examples contains valid discover_titles calls. Optional streaming_country scopes provider options without changing saved settings. Reads existing settings without changing them.",
		schema: z.object({ streaming_country: discoverFilters.streaming_country }).strict(),
	},
	{
		name: "get_title",
		title: "Get a title",
		description:
			"Catalog details include original_language, production_countries and country-coded age_certifications when known. Shows include series_status and year_range (first and last aired years). Member show results with nonempty include return newest_ep and next_ep for regular episodes when known, using TMDB numbering. Requested episode rows have air_date when matched by TMDB episode ID. Also returns trailer, availability evidence, reported TVDB awards when available, and your marks. Awards have partial coverage, so they don't establish totals, and an omitted awards field doesn't mean a title has none. Wins and nominations are capped separately; truncated=true means some results were left out. Default include=[cast,scores,analysis] adds five top-billed people and directors/creators, each with a ready-made person link, provider scores on labelled scales, and title analysis (moods, themes, tags, featured tropes). Pass include=[] for the smallest answer, or add seasons/episodes for the website’s season/episode ratings. Episodes use the website’s displayed numbering, which can differ from tracking; page with episode_cursor/episode_limit and optionally season_number. Unknown scores and watch dates stay unknown.",
		schema: titleDetails,
	},
	{
		name: "get_similar_titles",
		title: "More like this",
		description:
			"Find more like a movie or show from GoodWatch’s own title-page fingerprint neighbors (up to 80 candidates), with each result’s GoodWatch taste match and posters. Ordered For you by default; for_you=false keeps similarity order. Similarity describes the source title, never your taste match. Searches everywhere and includes seen titles by default. For seen, wishlist and not_interested use include (unrestricted), exclude or only. Seen and Wishlist default to include. Not interested defaults to exclude. Dropped shows remain hidden unless also marked Not interested and explicitly included. exclude_seen is deprecated. kind filters all/movie/show. Keep title and filters unchanged when paging. No paid descriptive search is used.",
		schema: similarTitles,
	},
	{
		name: "get_my_shows",
		title: "Get my shows",
		description:
			"Only your shows: Continue, Pick up, Waiting for episodes, Want to See, On hold and Dropped.",
		schema: z.object(paging).strict(),
	},
	{
		name: "get_show_progress",
		title: "Get show progress",
		description:
			"Your current pass, next episode and paged watches. Dates are unknown unless recorded.",
		schema: selected.safeExtend(paging),
	},
	{
		name: "get_tonight",
		title: "Watch next",
		description:
			"Choose one thing to watch next, using your saved country and services: a next episode from a show you are watching, otherwise a Wishlist movie or show to start (or a suggestion if the Wishlist is empty). Returns one recommendation rather than the complete Wishlist.",
		schema: z.object({}).strict(),
	},
	{
		name: "get_library",
		title: "Get my library",
		description:
			"Your marked titles, including scores, Wishlist / Want to See, watch progress and Not interested. filter=want_to_see selects your Wishlist. Use filter=unrated for Seen titles without a score, or search_titles then get_title to check for member.score=null elsewhere. Includes added_at (Wishlist date, null when absent), runtime_minutes (movie duration or usual show episode length), and GoodWatch match. Defaults to match (Best match by your taste) when taste is available, otherwise the usual date sort. Use sort=runtime for the longest titles first across your entire filtered library, without per-title lookups. Explicit sorts are preserved. Sorts match My library: added (last added), last (last watched), score (highest first), title (ignores leading articles); waiting puts the oldest Wishlist additions first.",
		schema: z
			.object({
				filter: z
					.enum([
						"all",
						"want_to_see",
						"seen",
						"not_interested",
						"rated",
						"watching",
						"on_hold",
						"dropped",
						"unrated",
					])
					.default("all"),
				...paging,
				sort: z.enum(["added", "waiting", "last", "score", "title", "match", "runtime"]).optional(),
				kind: z.enum(["all", "movie", "show"]).default("all"),
			})
			.strict(),
	},
	{
		name: "get_taste",
		title: "Get my taste",
		description:
			"Your real taste signal and strongest attributes; explains when there is not enough evidence.",
		schema: z.object({}).strict(),
	},
	{
		name: "get_similar_taste",
		title: SIMILAR_TASTE_NAME,
		description: `The first 20 members under ${SIMILAR_TASTE_NAME} on your Taste page, in order, with match tiers, titles in common and profile links.`,
		schema: z.object({}).strict(),
	},
	{
		name: "get_following_activity",
		title: "Get activity from people I follow",
		description:
			"The latest 30 ratings and show finishes from people you follow in the past 30 days, optionally filtered by title_id. Includes handles, current scores when available, dates and links.",
		schema: z.object({ title_id: selected.shape.title_id }).strict(),
	},
	{
		name: "get_badges",
		title: "Get my badges",
		description:
			"Your badge steps, rarity, progress and unacknowledged New steps. New steps are listed across all pages. Reading leaves them New.",
		schema: z.object(paging).strict(),
	},
	{
		name: "get_recap",
		title: "Get my saved year recap",
		description:
			"Your saved GoodWatch recap for a year from 2026. Opens January 1 UTC the following year. This read never creates or changes a recap.",
		schema: z.object({ year: z.number().int().min(2026).max(9999) }).strict(),
	},
	{
		name: "search_people",
		title: "Search people",
		description:
			"Search cast and crew by name. Returns canonical person_id values and GoodWatch person links.",
		schema: z.object({ query: z.string().trim().min(2).max(120), ...paging }).strict(),
	},
	{
		name: "get_person",
		title: "Get a person's filmography",
		description:
			"A person's catalog credits with your GoodWatch taste match. Returns the subject’s person link and a link for each credited title. Includes every title, even without a poster or score. Defaults to For you, everywhere, including seen titles. Newest and score sort the whole filmography before paging; seen, wishlist and not_interested default to include (unrestricted). Use exclude to remove matches or only to require them. exclude_seen is deprecated. Links open the person's real GoodWatch page; its grouping can differ.",
		schema: z
			.object({
				person_id: z.number().int().positive().max(2_000_000_000),
				role: z.enum(["all", "acting", "directing", "writing"]).default("all"),
				sort: z.enum(["for_you", "newest", "score"]).default("for_you"),
				...memberListParams,
				...paging,
			})
			.strict()
			.refine(validMemberLists, "exclude_seen=true conflicts with seen"),
	},
	{
		name: "get_my_lists",
		title: "Get my share lists",
		description:
			"Your share lists from Lists, including unlisted lists, newest updated first. Each list has exactly five ranked titles and the share link produced by the site.",
		schema: z.object(paging).strict(),
	},
	{
		name: "get_list",
		title: "Get a share list",
		description:
			"Read one of your share lists and its five titles in rank order, with taste match and the site's share link. Other members' lists are not exposed by this tool.",
		schema: z.object({ list_id: z.string().regex(/^[0-9A-Za-z]{10}$/) }).strict(),
	},
	{
		name: "get_settings",
		title: "Get my settings",
		description:
			"Read Watching from (country), Show titles in (language), and saved streaming service IDs. Browser language is a saved setting, not a language inferred from your country. No browser locale is supplied by MCP.",
		schema: z.object({}).strict(),
	},
]

export const readToolNames: ReadonlySet<string> = new Set(
	readToolDefinitions.map((tool) => tool.name),
)

export function createToolServer(
	userId: string,
	origin: string,
	writes = false,
	rankedSearch?: RankedSearch,
	/** Tests only: replaces the taste and display enrichment. */
	enrich?: EnrichTitleResults,
	app?: string,
) {
	const server = new McpServer(mcpServerInfo, {
		instructions: resultFacts,
	})
	instrumentMcpServer(server, userId)
	for (const tool of readToolDefinitions) {
		if (!readToolEnabled(userId, tool.name)) continue
		const posters = POSTER_GRID_TOOLS.has(tool.name)
		server.registerTool(
			tool.name,
			{
				title: tool.title,
				description: tool.description,
				inputSchema: tool.schema,
				...(tool.name === "get_title" ? { outputSchema: titleDetailsOutput } : {}),
				annotations: {
					title: tool.title,
					readOnlyHint: true,
					destructiveHint: false,
					idempotentHint: true,
					openWorldHint: false,
				},
				_meta: {
					securitySchemes: [{ type: "oauth2", scopes: ["mcp:read"] }],
					...(posters ? posterGridToolMeta : {}),
				},
			},
			async (args: ReadArgs, context) => {
				const start = performance.now()
				let outcome = "ok"
				let data: Record<string, unknown>
				try {
					if (!readToolEnabled(userId, tool.name)) {
						outcome = "disabled"
						data = {
							status: "tool_disabled",
							message: "This tool is disabled for this member",
						}
					} else {
						data =
							tool.name === "search_titles" && args.ranked && !isDiscoverySearch(args)
								? await (rankedSearch ?? (await import("./ranked.server.ts")).rankedSearch)(
										userId,
										origin,
										args,
										context.mcpReq.signal,
									)
								: await (
										await import("./data.server.ts")
									).readMemberTool(userId, origin, tool.name, args)
						if (
							typeof data.status === "string" &&
							!["not_started", "watching", "on_hold", "dropped", "seen"].includes(data.status)
						)
							outcome = "error"
					}
					data = await (enrich ?? (await import("./title-results.server.ts")).enrichTitleResults)(
						userId,
						data,
						{
							posters: posters || tool.name === "get_title",
							taglines: tool.name === "get_tonight",
						},
					)
				} catch {
					outcome = "error"
					data = {
						status: "data_unavailable",
						message: "Could not read GoodWatch data. Try again later.",
					}
				} finally {
					calls.inc([tool.name, outcome])
					durations.observe([tool.name], (performance.now() - start) / 1000)
				}
				const profile = [
					"get_library",
					"get_taste",
					"get_similar_taste",
					"get_badges",
					"get_recap",
				].includes(tool.name)
					? await getCachedProfileByUserId(userId).catch(() => null)
					: null
				if (app && outcome === "ok") {
					const events = deliver(tool.name, data, app, Date.now())
					if (events.length) await record(userId, events)
				}
				data = withPageLink(origin, tool.name, args, data, member(profile?.handle ?? null))
				return {
					content: [{ type: "text", text: JSON.stringify(data) }],
					structuredContent: data,
					isError: outcome !== "ok",
				}
			},
		)
	}
	registerPosterGrid(server, origin)
	if (writes)
		registerWriteTools(server, userId, origin, (name, outcome, elapsed) => {
			calls.inc([name, outcome])
			durations.observe([name], elapsed)
		})
	registerPrompts(
		server,
		new Set([
			...readToolDefinitions
				.filter((tool) => readToolEnabled(userId, tool.name))
				.map((tool) => tool.name),
			...(writes
				? writeToolDefinitions
						.filter((tool) => writeToolEnabled(userId, tool.name))
						.map((tool) => tool.name)
				: []),
		]),
	)
	return server
}
export const createReadToolServer = (userId: string, origin: string) =>
	createToolServer(userId, origin)

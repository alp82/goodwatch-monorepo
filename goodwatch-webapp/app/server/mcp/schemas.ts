import * as z from "zod4"

const awardSource = z.enum(["TVDB", "Wikidata"])
const awardResult = z.object({
	sources: z.array(awardSource).optional(),
	references: z.array(z.string().url()).optional(),
	ceremony: z.string().optional(),
	award: z.string(),
	category: z.string(),
	year: z.string().regex(/^\d{4}$/),
})
export const titleAwardsOutput = z.object({
	coverage: z.literal("partial"),
	note: z
		.string()
		.describe(
			"Reported award results with source attribution. Coverage is incomplete, so these results don't establish award totals.",
		),
	source: z.enum(["TVDB", "Wikidata", "multiple"]),
	sources: z.array(awardSource).optional(),
	wins: z.array(awardResult).max(25),
	nominations: z.array(awardResult).max(25),
	truncated: z.literal(true).optional(),
})
// Preserve existing catalog/member fields and non-title responses (disambiguation, unavailable).
export const titleDetailsOutput = z
	.object({
		title: z.object({ awards: titleAwardsOutput.optional() }).passthrough().optional(),
	})
	.passthrough()

export const paging = {
	cursor: z
		.string()
		.regex(/^offset:[0-9]{1,8}$/)
		.optional(),
	limit: z.number().int().min(1).max(20).default(20),
}
const selector = {
	title_id: z
		.string()
		.regex(/^(movie|show):[1-9]\d{0,9}$/)
		.optional(),
	title_name: z.string().trim().min(2).max(120).optional(),
	year: z.number().int().min(1800).max(2100).optional(),
}
export const selected = z
	.object(selector)
	.strict()
	.refine(
		(value) => Boolean(value.title_id) !== Boolean(value.title_name),
		"Exactly one title_id or title_name is required",
	)

export const writeSelected = z
	.object({
		...selector,
		title_id: selector.title_id.describe(
			"Use this ID when available; it takes precedence over title_name and year.",
		),
		title_name: selector.title_name.describe(
			"Required only without title_id. Ignored when an ID is supplied.",
		),
		year: selector.year.describe("Optional name disambiguation, used only without title_id."),
	})
	.strict()
	.refine(
		(value) => Boolean(value.title_id || value.title_name),
		"Provide title_id, or title_name with an optional year. When title_id is present it takes precedence.",
	)

/** Compact details by default; episode paging never pages watch history. */
export const titleDetails = selected
	.safeExtend({
		include: z
			.array(z.enum(["cast", "scores", "analysis", "seasons", "episodes"]))
			.max(5)
			.default(["cast", "scores", "analysis"]),
		season_number: z
			.number()
			.int()
			.min(-1)
			.max(10000)
			.optional()
			.describe(
				"Displayed season: 0 for Specials; -1 for Additional episodes in a reviewed presentation.",
			),
		episode_cursor: paging.cursor,
		episode_limit: z.number().int().min(1).max(50).default(20),
	})
	.refine(
		(value) =>
			value.include.includes("episodes") ||
			(value.season_number === undefined &&
				value.episode_cursor === undefined &&
				value.episode_limit === 20),
		"Episode filters and paging require include=episodes",
	)

export const memberListParams = {
	seen: z
		.enum(["include", "exclude", "only"])
		.optional()
		.describe("Default include. Exclude uses Not seen yet, only requires Seen before."),
	wishlist: z
		.enum(["include", "exclude", "only"])
		.optional()
		.describe("Default include. Exclude removes saved titles, only requires saved titles."),
	not_interested: z
		.enum(["include", "exclude", "only"])
		.optional()
		.describe(
			"Titles marked Not interested. Default exclude for similar titles and include for filmographies.",
		),
	exclude_seen: z.boolean().default(false).describe("Deprecated alias for seen=exclude when true."),
}
export function validMemberLists(args: { seen?: string; exclude_seen?: boolean }) {
	return !args.exclude_seen || !args.seen || args.seen === "exclude"
}
export const similarTitles = selected
	.safeExtend({
		...paging,
		limit: z.number().int().min(1).max(40).default(40),
		for_you: z.boolean().default(true),
		...memberListParams,
		kind: z.enum(["all", "movie", "show"]).default("all"),
	})
	.refine(validMemberLists, "exclude_seen=true requires seen=exclude or no seen argument")

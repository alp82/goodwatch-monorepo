import { missingListNote, titleProblems } from "../../utils/feedback-list.ts"
import { z } from "zod"
export const FEEDBACK_STATUSES = ["new", "in_progress", "done", "wont_fix", "duplicate"] as const
export const feedbackStatusSchema = z.enum(FEEDBACK_STATUSES)
export type FeedbackStatus = z.infer<typeof feedbackStatusSchema>

/**
 * Every kind a feedback_report row can have. The public form (/api/feedback) takes the first four; `talk` rows come
 * only from Talk's own reports and spam holds (community-talk spec, section 6), never from the form.
 */
export const FEEDBACK_KINDS = ["bug", "idea", "data", "contact", "talk"] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

const text = z.string().max(200)
const value = z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.null()])
export const feedbackSchema = z
	.object({
		kind: z.enum(["bug", "idea", "data", "contact"]),
		message: z.string().trim().min(1).max(10000),
		email: z.string().email().max(254).optional(),
		idempotencyKey: z.string().uuid(),
		website: z.string().max(200),
		startedAt: z.number().int().positive(),
		data: z
			.object({
				area: z.string().trim().min(1).max(50).optional(),
				problem: z.string().trim().min(1).max(50).optional(),
				note: z.string().max(2000).optional(),
				target: z
					.object({
						personId: z.number().int().positive().safe().optional(),
						creditTmdbId: z.number().int().positive().safe().optional(),
						creditMediaType: z.enum(["movie", "tv"]).optional(),
						seasonNumber: z.number().int().min(0).max(10000).optional(),
						episodeNumber: z.number().int().min(0).max(100000).optional(),
						providerId: z.number().int().positive().safe().optional(),
						offerType: z.enum(["flatrate", "free", "ads", "rent", "buy"]).optional(),
						country: z
							.string()
							.regex(/^[A-Z]{2}$/)
							.optional(),
						scoreSource: z.string().min(1).max(100).optional(),
					})
					.strict()
					.optional(),
				entityKind: z.enum(["movie", "show", "season", "episode", "person"]),
				/** The title or person name as the page shows it, for the staff post. Not part of the dedupe key. */
				entityName: z.string().trim().min(1).max(200).optional(),
				ids: z
					.record(
						z.string().max(50),
						z.union([z.string().max(100), z.number().int().nonnegative()]),
					)
					.refine((v) => Object.keys(v).length > 0 && Object.keys(v).length <= 12),
				field: text.min(1),
				currentValue: value.optional(),
				suggestedValue: value.optional(),
				sourceLink: z
					.string()
					.url()
					.max(2000)
					.refine((v) => /^https?:\/\//i.test(v))
					.optional(),
				country: z
					.string()
					.regex(/^[A-Z]{2}$/)
					.optional(),
				providerIds: z.array(z.number().int().positive()).max(50).optional(),
			})
			.strict()
			.optional(),
		metadata: z
			.object({
				titleRef: z
					.object({
						mediaType: z.enum(["movie", "show"]),
						tmdbId: z.number().int().positive().max(2147483647),
						seasonNumber: z.number().int().min(0).max(99999).optional(),
						episodeNumber: z.number().int().positive().max(99999).optional(),
					})
					.optional(),
				url: z.string().max(4000).optional(),
				routeId: text.optional(),
				viewport: z
					.object({
						width: z.number().int().positive().max(20000),
						height: z.number().int().positive().max(20000),
					})
					.strict()
					.optional(),
				dpr: z.number().positive().max(10).optional(),
				locale: z.string().max(50).optional(),
				colorScheme: z.enum(["light", "dark"]).optional(),
				time: z.string().datetime().optional(),
				sentryReplayId: z
					.string()
					.regex(/^[a-f0-9-]{32,36}$/i)
					.optional(),
			})
			.strict()
			.optional(),
		screenshot: z
			.string()
			.max(2796204)
			.regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
			.optional(),
	})
	.strict()
	.superRefine((v, ctx) => {
		if (
			(v.kind === "bug" && missingListNote(v.message)) ||
			(v.data?.problem &&
				titleProblems.has(v.data.problem) &&
				!v.data.note?.trim() &&
				v.data.area !== "watch")
		)
			ctx.addIssue({ code: "custom", message: "Title required" })
		if (v.kind === "contact" && !v.email)
			ctx.addIssue({ code: "custom", message: "Contact email required" })
		if ((v.kind === "data") !== Boolean(v.data))
			ctx.addIssue({
				code: "custom",
				message: "Data payload required only for data reports",
			})
	})
export type FeedbackInput = z.infer<typeof feedbackSchema>
/** Store only local path/query; never credentials, fragments or secret query parameters. */
export function safePath(value: string): string {
	try {
		const url = new URL(value, "https://goodwatch.app")
		for (const key of [...url.searchParams.keys()])
			if (/key|token|secret|code|state|auth|password|credential|session/i.test(key))
				url.searchParams.delete(key)
		return `${url.pathname}${url.search}`.slice(0, 2000)
	} catch {
		return ""
	}
}
/** Discord display text has no links, mentions, email addresses or Markdown. */
export function display(value: string, max = 1500): string {
	return value
		.replace(/https?:\/\/\S+|www\.\S+/gi, "")
		.replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g, "[email]")
		.replace(/<[^>]*>|@\S+/g, "")
		.replace(/[*_~`\[\]()<>#|\\]/g, "")
		.replace(/[\u0000-\u001f]/g, " ")
		.trim()
		.slice(0, max)
}

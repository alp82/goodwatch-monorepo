// Sending the Weekly email (Inbox spec, section 5). A week is read through the Inbox reader, so it follows the bell's
// filters at send time, and rendered by weekly-email-html.ts. `sendWeek` claims the member's week in the sent log
// (`doc.user_weekly_email`) before it sends, so a restart or a second process never sends a week twice, logs an
// empty week without sending, and retries a failed send once.
//
// The defaults import the app lazily, so the tests load this module with their own dependencies and nothing else.
import type { InboxLineView } from "../../domain/inbox.ts"
import {
	type WeekWindow,
	type ToldPremiere,
	type WeeklyContent,
	type WeeklyPremiere,
	isPremiere,
	lastDays,
	nextSendWeek,
	weekKey,
	weekWindow,
	weeklyContent,
} from "../../domain/weekly-email.ts"
import { isDeployed } from "../deployed.server.ts"
import { isAiRating } from "../badges/ai.ts"
import type { Change } from "../badges/activity.ts"
import type { WeeklyPick } from "./weekly-picks.ts"
import { ownerId } from "../admin/access.ts"
import { type WeeklyEmail, weeklyEmail } from "./weekly-email-html.ts"
import { unsubscribeHeaders, weeklyOffUrl } from "./weekly-off.ts"

export const WEEKLY_SITE = "https://goodwatch.app"
// A preview can have a real commit and copied auth settings. Require the
// exact public host in Coolify metadata, which can list bare hosts or origins.
export function weeklyProduction(env: Record<string, string | undefined>) {
	return (
		isDeployed(env) &&
		!env.NODE_TEST_CONTEXT &&
		env.AUTH_LOCAL_SERVICES !== "true" &&
		env.BETTER_AUTH_URL === WEEKLY_SITE &&
		(!env.APP_ORIGIN || env.APP_ORIGIN === WEEKLY_SITE) &&
		[env.COOLIFY_URL, env.COOLIFY_FQDN].some((list) =>
			list?.split(",").some((entry) => /^(?:https?:\/\/)?goodwatch\.app\/?$/i.test(entry.trim())),
		)
	)
}

/**
 * Whether members' Weekly emails tell premieres (docs/streaming-hints.md). Off until the owner has approved a test email
 * with one. The owner's preview and test always have them.
 */
export const PREMIERES_IN_WEEKLY_EMAIL = false

/** The account emails' sender (Q93). */
const FROM = "GoodWatch <hello@goodwatch.app>"

export type SentState = "claimed" | "sent" | "failed" | "empty"

type DeliveryState = Exclude<SentState, "claimed"> | "sent-untracked"

export interface SentLog {
	/** Insert-if-absent: true only for the one caller that claimed the week. */
	claim(userId: string, week: string): Promise<boolean>
	finish(userId: string, week: string, state: DeliveryState, lines: number): Promise<void>
}

export interface WeeklyMessage {
	to: string
	subject: string
	text: string
	html: string
	headers: Record<string, string>
}

export interface WeeklyDeps {
	/** Reads FEEDBACK_STAFF_MEMBER_IDS and BETTER_AUTH_SECRET. */
	env: Record<string, string | undefined>
	site: string
	now: () => number
	/** The member's Inbox lines older than `window.end`, filtered as the bell filters them. */
	lines(userId: string, window: WeekWindow): Promise<InboxLineView[]>
	/** The member's confirmed address, read by id from the auth store; null without one. */
	address(userId: string): Promise<string | null>
	send(message: WeeklyMessage): Promise<void>
	/** Between a failed send and its retry. */
	pause(): Promise<void>
	aiRating(userId: string, window: WeekWindow): Promise<"movie" | "show" | null>
	picks(userId: string, week: string): Promise<WeeklyPick[]>
	record(userId: string, week: string, keys: number[]): Promise<void>
	/** `PREMIERES_IN_WEEKLY_EMAIL`: off, a member's email neither reads nor notes premieres. */
	premieresInWeeklyEmail: boolean
	/** The member's Want to See shows that premiered in the window on one of their services, by a streaming hint. */
	premieres(userId: string, window: WeekWindow): Promise<WeeklyPremiere[]>
	told: ToldLog
	enabled(userId: string): Promise<boolean>
	sent(userId: string, lines: number, kinds: string[]): Promise<void>
	log: SentLog
}

/** The premieres the emails told each member about, so that the offer that follows isn't told as news. */
export interface ToldLog {
	/** From the weeks before `week`. */
	before(userId: string, week: string): Promise<ToldPremiere[]>
	add(userId: string, week: string, premieres: readonly WeeklyPremiere[]): Promise<void>
	/** The week's email didn't go out. */
	remove(userId: string, week: string): Promise<void>
}

type Execute = (
	sql: string,
	args: (string | number | Date | null)[],
) => Promise<{ rowcount?: number }>

export function crateSentLog(execute: Execute): SentLog {
	return {
		async claim(userId, week) {
			const { rowcount } = await execute(
				"INSERT INTO doc.user_weekly_email (user_id, week, state) VALUES (?, ?, 'claimed') ON CONFLICT (user_id, week) DO NOTHING",
				[userId, week],
			)
			return rowcount === 1
		},
		async finish(userId, week, state, lines) {
			await execute("REFRESH TABLE doc.user_weekly_email", [])
			await execute(
				"UPDATE doc.user_weekly_email SET state = ?, lines = ?, sent_at = ? WHERE user_id = ? AND week = ?",
				[
					state,
					lines,
					state === "sent" || state === "sent-untracked" ? new Date() : null,
					userId,
					week,
				],
			)
		},
	}
}

const STATES: SentState[] = ["claimed", "sent", "empty", "failed"]

/** One week of the sent log as counts per state: nobody's id or address. */
export type SentWeek = { week: string } & Record<SentState, number>

type Select = (sql: string, args: string[]) => Promise<{ week: string; state: string; n: number }[]>

/** The current Berlin week and seven preceding weeks, at most four counts each. */
export async function sentLogWeeks(select: Select, now: number): Promise<SentWeek[]> {
	// Anchor on Wednesday so a clock change cannot shift a Monday request into Sunday.
	const wednesday = weekWindow(weekKey(now))!.end
	const weeks = Array.from({ length: 8 }, (_, i) => weekKey(wednesday - i * 7 * 86400000))
	const rows = await select(
		"SELECT week, state, count(*) AS n FROM doc.user_weekly_email WHERE week IN (?, ?, ?, ?, ?, ?, ?, ?) AND state IN (?, ?, ?, ?, ?) GROUP BY week, state",
		[...weeks, ...STATES, "sent-untracked"],
	)
	const byWeek = new Map<string, SentWeek>()
	for (const { week, state: stored, n } of rows) {
		const state = stored === "sent-untracked" ? "sent" : stored
		if (!STATES.includes(state as SentState)) continue
		const row = byWeek.get(week) ?? { week, claimed: 0, sent: 0, empty: 0, failed: 0 }
		row[state as SentState] += Number(n)
		byWeek.set(week, row)
	}
	return [...byWeek.values()].sort((a, b) => b.week.localeCompare(a.week))
}

/** A badge proves the action but doesn't say what was rated. Only mention a
 * media type verified in this week's own journal. No match is a safe fallback. */
export async function weeklyAiRating(
	userId: string,
	window: WeekWindow,
	select: (sql: string, args: (string | number)[]) => Promise<{ payload: string }[]>,
): Promise<"movie" | "show" | null> {
	const rows = await select(
		"SELECT payload FROM doc.user_badge_activity WHERE user_id = ? AND kind = 'score' AND by_import = false AND logged_at >= ? AND logged_at < ? ORDER BY logged_at DESC, event_id LIMIT 64",
		[userId, window.start, window.end],
	)
	for (const row of rows) {
		const event = JSON.parse(row.payload) as Change
		if (isAiRating(event) && (event.type === "movie" || event.type === "show")) return event.type
	}
	return null
}

let transport: { sendMail(message: object): Promise<unknown> } | null = null

export const appWeeklyDeps: WeeklyDeps = {
	env: process.env,
	async enabled(userId) {
		return weeklyEnabled(userId, (await import("../../utils/crate.ts")).query)
	},
	async sent(userId, lines, kinds) {
		const { captureProductEvent } = await import("../../telemetry/product-analytics.server.ts")
		captureProductEvent(userId, "weekly email sent", { lines, kinds })
	},
	site: WEEKLY_SITE,
	now: () => Date.now(),
	async lines(userId, window) {
		const { readInbox } = await import("./read.server.ts")
		// Reading needs a request only for the display language; the member's own settings give the rest.
		const request = new Request(`${WEEKLY_SITE}/api/inbox`)
		// Every line older than the week's end: the cursor's empty id lets a line at that very moment through too.
		const page = await readInbox(request, userId, {
			limit: 200,
			before: { at: window.end, id: "" },
		})
		return page.lines
	},
	async address(userId) {
		const { getBetterAuth } = await import("../auth/runtime.server.ts")
		const { internalAdapter } = await (await getBetterAuth()).$context
		return weeklyAddress(
			userId,
			(id) => internalAdapter.findUserById(id),
			(await import("../../utils/crate.ts")).query,
		)
	},
	async send(message) {
		if (!weeklyProduction(process.env))
			throw new Error("The Weekly email is sent only from a deployed server")
		const { smtpTransport } = await import("../auth/mail.server.ts")
		transport ??= smtpTransport({
			user: process.env.AUTH_SMTP_USER,
			password: process.env.AUTH_SMTP_PASSWORD,
		})
		await transport.sendMail({ from: FROM, ...message })
	},
	pause: () => new Promise((resolve) => setTimeout(resolve, 2000)),
	async aiRating(userId, window) {
		return weeklyAiRating(userId, window, (await import("../../utils/crate.ts")).query)
	},
	async picks(userId, week) {
		return (await import("./weekly-picks.server.ts")).weeklyPicks(userId, week)
	},
	async record(userId, week, keys) {
		const { historyStore } = await import("./weekly-picks.server.ts")
		await historyStore.record(userId, week, keys)
	},
	premieresInWeeklyEmail: PREMIERES_IN_WEEKLY_EMAIL,
	async premieres(userId, window) {
		return (await import("./weekly-premieres.server.ts")).weeklyPremieres(userId, window)
	},
	told: {
		async before(userId, week) {
			return (await import("./weekly-premieres.server.ts")).toldStore.before(userId, week)
		},
		async add(userId, week, premieres) {
			return (await import("./weekly-premieres.server.ts")).toldStore.add(userId, week, premieres)
		},
		async remove(userId, week) {
			return (await import("./weekly-premieres.server.ts")).toldStore.remove(userId, week)
		},
	},
	log: crateSentLog(async (sql, args) =>
		// Crate takes a null parameter as NULL; the driver's type leaves it out.
		(await import("../../utils/crate.ts")).execute(sql, args as (string | number | Date)[]),
	),
}

// Account deletion can leave the setting behind while the auth account is
// being removed. A missing profile is normal for members without a handle.
export async function weeklyAddress(
	userId: string,
	findById: (id: string) => Promise<{
		id: string
		email: string
		emailVerified: boolean
		blocked?: boolean
		banned?: boolean
	} | null>,
	query: (sql: string, args: string[]) => Promise<{ user_id: string }[]>,
) {
	const user = await findById(userId)
	if (
		!user ||
		user.id !== userId ||
		!user.email ||
		user.emailVerified !== true ||
		user.blocked ||
		user.banned
	)
		return null
	const deleted = await query(
		"SELECT user_id FROM doc.user_profile WHERE user_id = ? AND deleted_at IS NOT NULL",
		[userId],
	)
	return deleted.length ? null : user.email
}

// Bypass the preference cache for delivery, including a retry after an opt-out.
export async function weeklyEnabled(
	userId: string,
	query: (sql: string, args: string[]) => Promise<{ value: string }[]>,
) {
	const [row] = await query(
		"SELECT value FROM doc.user_setting WHERE user_id = ? AND key = 'weekly_email'",
		[userId],
	)
	return row?.value === "weekly"
}

function secretOf(deps: WeeklyDeps) {
	const secret = deps.env.BETTER_AUTH_SECRET
	if (!secret) throw new Error("The Weekly email needs the server's secret for its off link")
	return secret
}

export interface RenderedWeek {
	content: WeeklyContent
	picks: WeeklyPick[]
	email: WeeklyEmail
	offUrl: string
}

/** A member's week rendered, or null when nothing in it is worth sending. Sends and logs nothing. */
export async function weekFor(
	userId: string,
	window: WeekWindow,
	deps: WeeklyDeps = appWeeklyDeps,
	sendKey = nextSendWeek(window.end),
): Promise<RenderedWeek | null> {
	// Without these two reads the member still gets the rest of the week.
	const [lines, premieres, told] = await Promise.all([
		deps.lines(userId, window),
		deps.premieres(userId, window).catch(() => {
			console.warn("Weekly premieres unavailable")
			return []
		}),
		deps.told.before(userId, sendKey).catch(() => {
			console.warn("Weekly premiere history unavailable")
			return null
		}),
	])
	// Unknown history could repeat a premiere, so none is told.
	const content = weeklyContent(lines, window, told ? { premieres, told } : {})
	if (!content) return null
	const offUrl = weeklyOffUrl(deps.site, userId, secretOf(deps))
	let picks: WeeklyPick[] = []
	let aiRating: "movie" | "show" | null = null
	if (content.badges.length && !content.memberLines && !content.arrivals.length) {
		const badge = content.badges.find((l) => l.kind === "badge")
		// Neither optional read should prevent the real Inbox news from reaching the member.
		;[picks, aiRating] = await Promise.all([
			deps.picks(userId, sendKey).catch(() => {
				console.warn("Weekly picks unavailable")
				return []
			}),
			badge?.badge?.id === "apps-in-conversation"
				? deps.aiRating(userId, window).catch(() => null)
				: null,
		])
	}
	return {
		content,
		picks,
		email: weeklyEmail(content, { site: deps.site, offUrl, picks, aiRating }),
		offUrl,
	}
}

const lineCount = (c: WeeklyContent) => c.arrivals.length + c.memberLines + c.badges.length

function messageOf(to: string, week: RenderedWeek): WeeklyMessage {
	const { subject, text, html } = week.email
	return { to, subject, text, html, headers: unsubscribeHeaders(week.offUrl) }
}

// Retry only a definite rejection or an error before message submission.
// Unknown errors (including a lost final response) may follow acceptance.
function definitelyRejected(error: unknown) {
	const { code, responseCode, timeoutType, errno } = (error ?? {}) as {
		code?: unknown
		responseCode?: unknown
		timeoutType?: unknown
		errno?: unknown
	}
	return (
		(typeof responseCode === "number" && responseCode >= 400 && responseCode < 600) ||
		code === "EAUTH" ||
		code === "EDNS" ||
		code === "ECONNREFUSED" ||
		errno === "ECONNREFUSED" ||
		timeoutType === "CONNECT_TIMEOUT" ||
		timeoutType === "GREETING_TIMEOUT" ||
		timeoutType === "UPGRADE_TIMEOUT"
	)
}

async function deliver(message: WeeklyMessage, deps: WeeklyDeps, memberId?: string) {
	for (let attempt = 0; attempt < 2; attempt++) {
		if (attempt && memberId && (await deps.address(memberId)) !== message.to) return false
		if (memberId && !(await deps.enabled(memberId))) return false
		try {
			await deps.send(message)
			return true
		} catch (error) {
			const rejected = definitelyRejected(error)
			const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown }
			if (!attempt && rejected) {
				await deps.pause()
				continue
			}
			// The code only: a mail server's message can name the recipient's address.
			console.warn(
				"Weekly email not confirmed:",
				typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code : "unknown",
				typeof responseCode === "number" ? responseCode : "",
			)
			return rejected ? false : null
		}
	}
	return false
}

export type SendResult = "sent" | "empty" | "failed" | "already" | "not-in-audience"

/**
 * Notes the week's premieres as told, before the send: an email that went out without the note would tell them again
 * once their offers arrive. Without the note the week goes out without them.
 */
async function notePremieres(
	userId: string,
	week: string,
	rendered: RenderedWeek,
	window: WeekWindow,
	deps: WeeklyDeps,
) {
	const premieres = rendered.content.arrivals.filter(isPremiere)
	if (!premieres.length) return rendered
	try {
		await deps.told.add(userId, week, premieres)
		return rendered
	} catch {
		console.warn("Weekly premieres left out: not noted")
		return weekFor(userId, window, { ...deps, premieres: async () => [] }, week)
	}
}

/** For an email that surely didn't go out. One that may have gone out keeps its note. */
async function forgetPremieres(
	userId: string,
	week: string,
	rendered: RenderedWeek | null,
	deps: WeeklyDeps,
) {
	if (!rendered?.content.arrivals.some(isPremiere)) return
	await deps.told
		.remove(userId, week)
		.catch(() => console.warn("Weekly premieres still noted as told"))
}

const withoutPremieres = (deps: WeeklyDeps): WeeklyDeps => ({
	...deps,
	premieres: async () => [],
	told: { ...deps.told, before: async () => [] },
})

/** Send one member's week once: claim it in the sent log, then send, log it empty, or log the failure. */
export async function sendWeek(
	userId: string,
	week: string,
	appDeps: WeeklyDeps = appWeeklyDeps,
): Promise<SendResult> {
	const deps = appDeps.premieresInWeeklyEmail ? appDeps : withoutPremieres(appDeps)
	if (!(await deps.enabled(userId))) return "not-in-audience"
	const window = weekWindow(week)
	if (!window) throw new Error(`Not an ISO week: ${week}`)
	if (!(await deps.log.claim(userId, week))) return "already"
	let rendered: RenderedWeek | null = null
	let ok = false
	let lines = 0
	try {
		rendered = await weekFor(userId, window, deps, week)
		const to = rendered && (await deps.address(userId))
		if (rendered && to) rendered = await notePremieres(userId, week, rendered, window, deps)
		if (rendered) {
			lines = lineCount(rendered.content)
			const delivered = !!to && (await deliver(messageOf(to, rendered), deps, userId))
			// Keep the unresolved claim so pick history also treats this week as uncertain.
			if (delivered === null) return "failed"
			ok = delivered
			if (!ok) await forgetPremieres(userId, week, rendered, deps)
		}
	} catch (error) {
		await forgetPremieres(userId, week, rendered, deps)
		await deps.log.finish(userId, week, "failed", lines)
		throw error
	}
	if (!rendered) {
		await deps.log.finish(userId, week, "empty", 0)
		return "empty"
	}
	if (ok) {
		const c = rendered.content
		const kinds = new Set(
			[...c.arrivals, ...c.replies, ...c.reactions, ...c.badges].map((l) =>
				isPremiere(l) ? "premiere" : l.kind,
			),
		)
		if (c.memberLines > c.replies.length + c.reactions.length) kinds.add("follow")
		await deps
			.sent(userId, lines, [...kinds])
			.catch(() => console.warn("Weekly email event failed"))
	}
	// A history failure must never trigger another delivery. Keep the claim and
	// mark accepted mail sent even if persisting its picks fails.
	let state: DeliveryState = ok ? "sent" : "failed"
	try {
		if (ok && rendered.picks.length) {
			const keys = rendered.picks.map((p) => p.key)
			try {
				await deps.record(userId, week, keys)
			} catch {
				// Slots have stable primary keys, so a partially accepted batch is safe to retry.
				await deps.pause()
				await deps.record(userId, week, keys)
			}
		}
	} catch (error) {
		state = "sent-untracked"
		throw error
	} finally {
		await deps.log.finish(userId, week, state, lines)
	}
	return ok ? "sent" : "failed"
}

/**
 * The owner's test (spec, The owner's test first): the owner's last 7 days to the owner's own address, as often as
 * the owner asks, outside the sent log and with premieres whatever `PREMIERES_IN_WEEKLY_EMAIL` says. Anyone else is
 * refused.
 */
export async function sendTest(
	userId: string,
	deps: WeeklyDeps = appWeeklyDeps,
): Promise<{ sent: true; subject: string } | { sent: false; reason: "empty" | "failed" }> {
	if (!userId || userId !== ownerId(deps.env))
		throw new Error("Only the owner can send the Weekly email test")
	const rendered = await weekFor(userId, lastDays(deps.now()), deps)
	if (!rendered) return { sent: false, reason: "empty" }
	const to = await deps.address(userId)
	if (!to || !(await deliver(messageOf(to, rendered), deps)))
		return { sent: false, reason: "failed" }
	return { sent: true, subject: rendered.email.subject }
}

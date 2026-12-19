// Reports, spam holds and the staff's decisions (spec, section 6). A member's report hides the post for them and files
// one feedback_report per post (kind `talk`, dedupe_key `talk:<target>`), so more reports raise duplicate_count on one
// staff thread. Staff decide from that thread: Keep, Cover, Hide, Hide and block posting for 7 days, and Release for a
// post the check held as spam. Each decision is a line on the report with the fields it changed, so Undo puts exactly
// those back. Reports alone never hide anything for anyone (Q98). I/O comes in through the store's deps.
import { json } from "@remix-run/node"
import { createHash } from "node:crypto"
import {
	LIMITS,
	type MediaType,
	POSTING_BLOCK_DAYS,
	REPORTED_COPY,
	REPORT_NOTE_MAX,
	type ReportReason,
	STAFF_LABELS,
	type StaffAction,
	parseTarget,
	reportKey,
	talkAnchor,
} from "~/domain/talk"
import type { Duplicate, Receipt } from "~/server/feedback/discord.server"
import type { PostReport, TalkReportMeta } from "~/server/feedback/discord-post"
import type { Report, StoredReport } from "~/server/feedback/handler.server"
import type { FeedbackStatus } from "~/server/feedback/schema"
import { titlePath } from "~/utils/helpers"
import type { PostRow, ReviewRow, ReviewWithText } from "./repo.server"
import { type GuestPlace, type Member, type TalkDeps, guestPlaceOf } from "./store.server"

export const BLOCKED_KEY = "talk_blocked_until"
const DAY_MS = 86_400_000

export function fail(status: number, error: string, extra: Record<string, unknown> = {}): never {
	throw json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store" } })
}

/** One staff decision on a report, with the fields it changed as they were before, for Undo. */
export interface TalkDecision {
	seq: number
	action: StaffAction
	actor: string
	at: number
	before: Record<string, unknown>
	/** Block: when posting opens again. */
	until?: number
	undone_at?: number
	undone_by?: string
}

export interface TalkReportRow {
	id: string
	status: FeedbackStatus
	member_id: string | null
	discord_thread_id: string | null
	duplicate_count: number
	metadata: TalkReportMeta & { decisions?: TalkDecision[] }
	/** Crate's _version, so two staff presses can't overwrite each other's line. */
	version: number
}

/** feedback_report rows of kind `talk`: the feedback store's insert (dedupe, duplicate_count) plus decisions. */
export interface TalkReports {
	insert(report: Report): Promise<StoredReport>
	discordId(id: string, messageId: string, threadId: string | null): Promise<void>
	get(id: string): Promise<TalkReportRow | null>
	/** False when the row changed since `version` was read. */
	update(
		id: string,
		version: number,
		fields: {
			status: FeedbackStatus
			handled_by: string
			updated_at: number
			metadata: Record<string, unknown>
		},
	): Promise<boolean>
}

/** Posts a new staff thread, or a reply in an open one (postDiscord). Null when Discord isn't set up. */
export type StaffPost = (
	report: PostReport,
	duplicate?: Duplicate,
	extra?: { memberHandle?: string | null },
) => Promise<Receipt | null>

/** A member's handle and when their account was made, for the staff thread. */
export type MemberFacts = (
	userId: string,
) => Promise<{ handle: string | null; joinedAt: number | null }>

type Place =
	| { mediaType: "movie" | "show"; tmdbId: number; season: number | null; episode: number | null }
	| { listId: string }

/** The post or review a report is about, with what the thread shows. */
type Subject = {
	target: string
	author: string
	text: string
	post: TalkReportMeta["post"]
	postedAt: number
	place: Place
} & ({ kind: "post"; row: PostRow } | { kind: "review"; row: ReviewWithText })

const hash = (...parts: string[]) =>
	createHash("sha256").update(JSON.stringify(parts)).digest("hex")

export function createModeration(ctx: {
	deps: TalkDeps
	/** The live post a member may see: 404 when it's held, hidden, deleted or across a block. */
	liveTarget: (me: string, target: string) => Promise<{ author: string }>
	/** The Inbox lines for a post that just went live. */
	announce: (row: PostRow) => Promise<void>
	/** Drops the cached guest copy where a post shows; never fails. */
	clear: (place: GuestPlace | null) => Promise<void>
	/** A review went live for the first time: its first review chips (#826). */
	firstLiveReview: (
		review: { user_id: string; media_type: MediaType; tmdb_id: number },
		publishedAt: number,
		scored: boolean,
	) => Promise<unknown>
}) {
	const { deps } = ctx
	const { repo } = deps

	async function subject(target: string): Promise<Subject | null> {
		const parsed = parseTarget(target)
		if (!parsed) return null
		if (parsed.kind === "review") {
			const row = await repo.getReview(parsed.userId, parsed.mediaType, parsed.tmdbId)
			if (!row || row.deleted_at || row.state === "private" || row.state === "pending") return null
			return {
				target,
				kind: "review",
				row,
				author: row.user_id,
				text: row.review ?? "",
				post: "review",
				postedAt: row.published_at ?? row.created_at,
				place: { mediaType: row.media_type, tmdbId: row.tmdb_id, season: null, episode: null },
			}
		}
		const row = await repo.getPost(parsed.id)
		if (!row || row.deleted_at) return null
		return {
			target,
			kind: "post",
			row,
			author: row.user_id,
			text: row.body,
			post: row.parent ? "reply" : "comment",
			postedAt: row.created_at,
			place: row.list_id
				? { listId: row.list_id }
				: {
						mediaType: row.media_type!,
						tmdbId: row.tmdb_id!,
						season: row.season_number,
						episode: row.episode_number,
					},
		}
	}

	/** A staff change, and the cached guest copy where the post showed goes with it. */
	async function write(s: Subject, fields: Record<string, unknown>) {
		if (s.kind === "review") await repo.putReview({ ...s.row, ...fields } as ReviewRow)
		else await repo.updatePost(s.row.id, fields as Partial<PostRow>)
		await ctx.clear(
			s.kind === "review"
				? { mediaType: s.row.media_type, tmdbId: s.row.tmdb_id }
				: guestPlaceOf(s.row),
		)
	}

	/** Where the post is, in words and as a link with its anchor. */
	async function placeOf(s: Subject): Promise<{ where: string; url: string | null }> {
		const anchor = `#${talkAnchor(s.target)}`
		if ("listId" in s.place) {
			const list = await repo.getList(s.place.listId)
			const maker = list ? await deps.member(list.user_id) : null
			return {
				where: `${list?.title ?? "A share list"} · share list`,
				url: maker?.handle ? `/u/${maker.handle}/lists/${s.place.listId}${anchor}` : null,
			}
		}
		const { mediaType, tmdbId, season, episode } = s.place
		const name = (await repo.titleName(mediaType, tmdbId)) ?? `${mediaType} ${tmdbId}`
		return {
			where: [name, season != null && episode != null ? `S${season} E${episode}` : null]
				.filter(Boolean)
				.join(" · "),
			url: titlePath(mediaType, tmdbId, name) + anchor,
		}
	}

	async function metaOf(s: Subject, extra: Partial<TalkReportMeta>): Promise<TalkReportMeta> {
		const [{ where, url }, author] = await Promise.all([placeOf(s), deps.member(s.author)])
		return {
			target: s.target,
			url,
			where,
			post: s.post,
			author: { id: s.author, ...author },
			postedAt: s.postedAt,
			spoiler: s.row.spoiler,
			check: s.row.check_result as TalkReportMeta["check"],
			...extra,
		}
	}

	/**
	 * Store the report, or raise the count on the post's open one, then post its thread or a reply in it. A failure is
	 * logged and never fails the member's request: the hide already happened.
	 */
	async function file(
		id: string,
		reporter: string | null,
		s: Subject,
		extra: Partial<TalkReportMeta>,
	) {
		try {
			const report: Report = {
				id,
				kind: "talk",
				message: s.text || "(no text)",
				metadata: (await metaOf(s, extra)) as unknown as Record<string, unknown>,
				memberId: reporter,
				createdAt: deps.now(),
				updatedAt: null,
				handledBy: null,
				correctionId: null,
				status: "new",
				dedupeKey: reportKey(s.target),
				duplicateCount: 1,
				hasScreenshot: false,
			}
			const stored = await deps.reports.insert(report)
			// The same member reporting the same post again counts once.
			if (stored.kind === "retry" || (stored.kind === "duplicate" && stored.retry)) return
			const duplicate =
				stored.kind === "duplicate" ? { count: stored.count, threadId: stored.threadId } : undefined
			// The first report's thread isn't open yet; the raised count shows with the next reply.
			if (duplicate && !duplicate.threadId) return
			const memberHandle = reporter ? (await deps.member(reporter)).handle : null
			const receipt = await deps.staff(report, duplicate, { memberHandle })
			if (receipt && !duplicate)
				await deps.reports.discordId(id, receipt.id, receipt.channel_id ?? null)
		} catch (error) {
			console.error("[talk] filing a report failed", {
				reportId: id,
				error: error instanceof Error ? error.message : String(error),
			})
		}
	}

	async function load(reportId: string) {
		const report = await deps.reports.get(reportId)
		if (!report?.metadata?.target) fail(404, "This report is gone.")
		return { report, decisions: report.metadata.decisions ?? [] }
	}

	async function record(
		report: TalkReportRow,
		decisions: TalkDecision[],
		actor: string,
		status: FeedbackStatus,
	) {
		const saved = await deps.reports.update(report.id, report.version, {
			status,
			handled_by: actor,
			updated_at: deps.now(),
			metadata: { ...report.metadata, decisions },
		})
		if (!saved) fail(409, "This report changed. Refresh the thread and try again.")
	}

	return {
		/** Report a post: it's hidden for the reporter at once, and staff get it in the post's thread. Sign-in only. */
		async report(me: Member, input: { target: string; reason: ReportReason; note?: string }) {
			const live = await ctx.liveTarget(me.id, input.target)
			if (live.author === me.id) fail(400, "You can't report your own post.")
			await deps.enforce(
				"talk-report",
				me.id,
				LIMITS.report,
				"You've sent a lot of reports today. Try again tomorrow.",
			)
			await repo.setHidden(me.id, input.target, true)
			deps.capture(me.id, "talk reported", { reason: input.reason })
			const note =
				input.reason === "other"
					? input.note?.trim().slice(0, REPORT_NOTE_MAX) || undefined
					: undefined
			const s = await subject(input.target)
			if (s)
				await file(hash("talk", me.id, input.target), me.id, s, {
					reason: input.reason,
					...(note ? { note } : {}),
				})
			return { reported: true, hidden: true, message: REPORTED_COPY }
		},

		/** A post or review the check just held as spam: staff get a thread with Release and Hide. */
		async held(target: string) {
			const s = await subject(target).catch(() => null)
			if (!s || s.row.state !== "held" || s.row.hidden_by !== "spam") return
			await file(hash("talk-held", target, String(deps.now())), null, s, { held: true })
		},

		/** A staff press in the thread. Recorded on the report first, then applied, so Undo always has its line. */
		async decide(reportId: string, action: StaffAction, actor: string) {
			const { report, decisions } = await load(reportId)
			const s = await subject(report.metadata.target)
			if (!s) fail(404, "This post was deleted.")
			if (action === "release" && s.row.state !== "held")
				fail(409, "This post isn't held any more.")
			const now = deps.now()
			const change: Record<string, unknown> =
				action === "cover"
					? { spoiler: "staff" }
					: action === "hide" || action === "block"
						? { state: "hidden", hidden_by: "staff", hidden_at: now }
						: action === "release"
							? {
									state: "live",
									hidden_by: null,
									hidden_at: null,
									...(s.kind === "review" && !s.row.published_at ? { published_at: now } : {}),
								}
							: {}
			const before: Record<string, unknown> = Object.fromEntries(
				Object.keys(change).map((key) => [key, s.row[key as keyof typeof s.row] ?? null]),
			)
			const until = action === "block" ? now + POSTING_BLOCK_DAYS * DAY_MS : undefined
			if (until) before.blocked = await repo.setting(s.author, BLOCKED_KEY)
			const decision: TalkDecision = {
				seq: decisions.length + 1,
				action,
				actor,
				at: now,
				before,
				...(until ? { until } : {}),
			}
			await record(report, [...decisions, decision], actor, "done")
			if (Object.keys(change).length) await write(s, change)
			if (until) await repo.setSetting(s.author, BLOCKED_KEY, String(until))
			if (action === "release" && s.kind === "post")
				await ctx.announce({ ...s.row, state: "live", hidden_by: null, hidden_at: null })
			if (action === "release" && s.kind === "review" && !s.row.published_at)
				await ctx.firstLiveReview(s.row, now, s.row.score != null)
			return { action, seq: decision.seq, until: until ?? null }
		},

		/** Undo one decision from the thread: only the latest one still standing, so nothing is undone twice. */
		async undo(reportId: string, seq: number, actor: string) {
			const { report, decisions } = await load(reportId)
			const decision = decisions.find((d) => d.seq === seq)
			if (!decision) fail(404, "That decision isn't on this report.")
			if (decision.undone_at) fail(409, "That decision is already undone.")
			const later = decisions.find((d) => d.seq > seq && !d.undone_at)
			if (later) fail(409, `Undo “${STAFF_LABELS[later.action]}” first.`)
			const now = deps.now()
			const next = decisions.map((d) =>
				d.seq === seq ? { ...d, undone_at: now, undone_by: actor } : d,
			)
			await record(report, next, actor, next.some((d) => !d.undone_at) ? "done" : "new")
			const s = await subject(report.metadata.target)
			if (s) {
				const { blocked, ...fields } = decision.before
				if (Object.keys(fields).length) await write(s, fields)
				if ("blocked" in decision.before)
					await repo.setSetting(s.author, BLOCKED_KEY, (blocked as string | null) ?? null)
			}
			return { action: decision.action, seq }
		},
	}
}

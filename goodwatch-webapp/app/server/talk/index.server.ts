import { recordEvent } from "~/server/community/activity-store.server"
// The live Talk store: the real repo, gate, blocks, limits, Jev, PostHog, feedback_report and the staff Discord forum.
// Routes import `talk` from here.
import { schedule } from "~/server/badges/record.server"
import { blockedEitherWay } from "~/server/community/block.server"
import { followGate } from "~/server/community/gate.server"
import { enforce } from "~/server/community/limits.server"
import { discordConfigured, postDiscord } from "~/server/feedback/discord.server"
import { nativeFetch } from "~/server/native-fetch.server"
import { getCachedProfileByUserId } from "~/server/share-lists/view.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { execute } from "~/utils/crate"
import { jevReader } from "./check.server"
import { emitTalkActivity } from "./events.server"
import { talkTick } from "./jobs"
import { repo } from "./repo.server"
import { TALK_PREVIEW_CACHE } from "./stream.server"
import { type Sql, createTalkReports } from "./reports.server"
import { createTalkStore } from "./store.server"

/** A member's handle (from their profile) and when their account was made (from the auth user, read by id). */
async function memberFacts(userId: string) {
	const [profile, user] = await Promise.all([
		getCachedProfileByUserId(userId).catch(() => null),
		import("~/server/auth/runtime.server")
			.then(async ({ getBetterAuth }) =>
				(await (await getBetterAuth()).$context).internalAdapter.findUserById(userId),
			)
			.catch(() => null),
	])
	const joined = user?.createdAt ? new Date(user.createdAt).getTime() : Number.NaN
	return {
		handle: profile?.handle?.trim() || null,
		joinedAt: Number.isFinite(joined) ? joined : null,
	}
}

export const talk = createTalkStore({
	repo,
	gate: followGate,
	activityOwner: async (viewer, target, proof) =>
		(await import("~/server/community/activity.server")).activityOwner(viewer, target, proof),
	blockedEitherWay,
	enforce: (name, userId, windows, message) => enforce(name, userId, [...windows], message),
	read: jevReader,
	// Listeners, then the Inbox's lines (reply, reaction, list-comment); neither ever fails the write.
	emit: async (event) => {
		await emitTalkActivity(event)
		// The conversation badges of the people it concerns (#827); never fails the write.
		await import("~/server/badges/talk.server")
			.then(({ creditTalk }) => creditTalk(event as Parameters<typeof creditTalk>[0]))
			.catch(() => {})
		const [{ addLine, removeActor }, { toInbox }] = await Promise.all([
			import("~/server/inbox/lines.server"),
			import("./inbox.server"),
		])
		await toInbox(event, { addLine, removeActor }).catch((error: unknown) =>
			console.warn("[talk] inbox line failed", error instanceof Error ? error.message : error),
		)
	},
	capture: (userId, event, properties) =>
		captureProductEvent(userId, event as never, properties as never),
	now: Date.now,
	later: (fn, ms) => {
		setTimeout(fn, ms).unref?.()
	},
	// The shared helper types only scalar bindings; node-crate also takes null and object parameters.
	reports: createTalkReports(execute as unknown as Sql),
	staff: (report, duplicate, extra) =>
		discordConfigured(process.env)
			? postDiscord(report, process.env, nativeFetch, duplicate, extra)
			: Promise.resolve(null),
	member: memberFacts,
	// Counted after the minute closes, where this role counts badges; never in a local run (record.server.ts).
	credit: schedule,
	claimActivity: async (owner, reactor, target) =>
		(await import("~/server/badges/talk.server")).claimActivity(owner, reactor, target),
	published: ({ user_id, media_type, tmdb_id }, at) =>
		recordEvent(user_id, {
			id: `review:${media_type}:${tmdb_id}`,
			kind: "review",
			mediaType: media_type,
			tmdbId: tmdb_id,
			subject: null,
			occurredAt: at,
		}),
	// The 5-minute preview everywhere, and the stored title pages in every process (the correction-reset signal).
	invalidate: async (place) => {
		const { resetCache } = await import("~/utils/cache")
		await resetCache({
			name: TALK_PREVIEW_CACHE,
			params:
				"listId" in place
					? { listId: place.listId }
					: { mediaType: place.mediaType, tmdbId: place.tmdbId },
		})
		if ("listId" in place) return
		const { announceCorrectionReset } = await import("~/server/feedback/cache-revision.server")
		await announceCorrectionReset({ paths: [`/${place.mediaType}/${place.tmdbId}`] })
	},
})

/** When Talk launched: web reviews written before it go live after the check, later ones wait as imports. */
export const TALK_LAUNCHED_AT = Date.parse("2026-12-14T00:00:00Z")

/** The page role's jobs (jobs.ts): held posts get the check again each minute; reviews without a Talk row are adopted hourly. */
export function startTalkJobs() {
	if (
		process.env.NODE_ENV !== "production" ||
		!/^[a-f0-9]{40}$/.test(process.env.SOURCE_COMMIT ?? "")
	)
		return
	let running = false
	const claim = async (key: string, seconds: number) => {
		const { getRedisCluster, withRedisDeadline } = await import("~/utils/cache")
		const redis = getRedisCluster()
		// Without Valkey every process runs the slot: a duplicate check beats posts that stay held.
		if (!redis) return true
		return Boolean(
			await withRedisDeadline(redis.set(key, "1", "EX", seconds, "NX")).catch(() => "OK"),
		)
	}
	const tick = async () => {
		if (running) return
		running = true
		try {
			await talkTick({
				claim,
				now: Date.now,
				retryHeld: () => talk.retryHeld(),
				adopt: () => talk.adoptReviews(TALK_LAUNCHED_AT),
			})
		} catch (error) {
			console.warn("[talk] job failed, will retry", error instanceof Error ? error.message : error)
		} finally {
			running = false
		}
	}
	setInterval(() => void tick(), 60_000).unref()
}

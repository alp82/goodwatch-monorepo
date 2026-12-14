import { GUEST_RATING_LIMIT } from "~/domain/taste-rules"
import { readInvitation, invitationClaim } from "~/server/profile/invite-receipt.server"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"
import { ValkeyAuthStorage } from "~/server/auth/secondary-storage.server"
import { record as recordBadgeActivity } from "../server/badges/record.server.ts"
import {
	analyticsAction,
	withProductContext,
	captureProductEvent,
	eventUuid,
} from "~/telemetry/product-analytics.server"
import {
	readMediaPreferences,
	writeMediaPreferences,
} from "~/server/media-preferences-store.server"
import { json, type LoaderFunctionArgs, type ActionFunctionArgs } from "@remix-run/node"
import { z } from "zod"
import { getAuthFromRequest } from "~/utils/auth"
import { execute, query, upsert } from "~/utils/crate"
import { canonicalTitleId } from "~/utils/title-identity"
import { resetGuestImportCaches } from "~/server/guest-import.server"
import { updateNotInterested } from "~/server/not-interested.server"
import { readNotInterested, clearNotInterested } from "~/server/not-interested-store.server"
import { applyTrackingEvent } from "~/server/tracking.server"
import { getUserData } from "~/server/userData.server"

const changeSchema = z
	.object({
		id: z.string().min(1),
		kind: z.enum(["score", "plan", "skip", "not-interested", "country", "services"]),
		tmdb_id: z.number().int().positive().optional(),
		media_type: z.enum(["movie", "show"]).optional(),
		value: z.string(),
		before: z.string().nullable(),
	})
	.superRefine((c, ctx) => {
		const invalid =
			(["score", "plan", "skip", "not-interested"].includes(c.kind) &&
				(!c.tmdb_id || !c.media_type)) ||
			(c.kind === "score" &&
				(!/^(10|[1-9])$/.test(c.value) || (c.before !== null && !/^(10|[1-9])$/.test(c.before)))) ||
			(c.kind === "country" && !/^[A-Z]{2}$/.test(c.value)) ||
			(c.kind === "services" && !/^(\d+(,\d+)*)?$/.test(c.value))
		if (invalid) ctx.addIssue({ code: "custom", message: "Invalid selected change" })
	})
const requestSchema = z.object({
	id: z.string().uuid(),
	accountId: z.string().uuid(),
	changes: z
		.array(changeSchema)
		.refine((items) => items.filter((c) => c.kind === "score").length <= GUEST_RATING_LIMIT),
})
type Change = z.infer<typeof changeSchema>
type Journal = { changes: Change[]; completed: string[]; done: boolean }
const wait = () => new Promise((resolve) => setTimeout(resolve, 250))
async function visible<T>(read: () => Promise<T>, matches: (value: T) => boolean): Promise<T> {
	for (let attempt = 0; attempt < 24; attempt++) {
		const value = await read()
		if (matches(value)) return value
		await wait()
	}
	throw new Error(
		"Persistence could not be confirmed. Your selection is retained; retry to finish.",
	)
}
async function setting(userId: string, key: string) {
	if (key === "country_default") {
		const { record } = await readMediaPreferences(userId)
		if (record) return record.country
	}
	const rows = await query<{ value: string }>(
		"SELECT value FROM user_setting WHERE user_id = ? AND key = ?",
		[userId, key],
	)
	return rows[0]?.value ?? null
}
async function saveJournal(
	userId: string,
	key: string,
	journal: Journal,
	initial = false,
): Promise<Journal> {
	if (initial) {
		await upsert({
			table: "user_setting",
			data: [{ user_id: userId, key, value: JSON.stringify(journal) }],
			conflictColumns: ["user_id", "key"],
			ignoreUpdate: true,
		})
		return JSON.parse(
			(await visible(
				() => setting(userId, key),
				(v) => v !== null,
			))!,
		) as Journal
	}
	// Completion only advances, including overlapping retries in separate browser tabs/processes.
	for (let attempt = 0; attempt < 24; attempt++) {
		const prior = await setting(userId, key)
		if (!prior) {
			await wait()
			continue
		}
		const current = JSON.parse(prior) as Journal
		if (JSON.stringify(current.changes) !== JSON.stringify(journal.changes))
			throw new Error("The confirmed selection cannot change during retry.")
		const next = {
			changes: current.changes,
			completed: [...new Set([...current.completed, ...journal.completed])],
			done: current.done || journal.done,
		}
		if (JSON.stringify(next) === prior) return current
		const result = await execute(
			"UPDATE user_setting SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND key = ? AND value = ?",
			[JSON.stringify(next), userId, key, prior],
		)
		if (result.rowcount === 1) {
			const stored = await visible(
				() => setting(userId, key),
				(v) => {
					if (!v) return false
					const observed = JSON.parse(v) as Journal
					return (
						(!next.done || observed.done) &&
						next.completed.every((id) => observed.completed.includes(id))
					)
				},
			)
			return JSON.parse(stored!) as Journal
		}
		await wait()
	}
	throw new Error(
		"Persistence could not be confirmed. Your selection is retained; retry to finish.",
	)
}
async function persistChange(userId: string, c: Change, transferId: string) {
	return withProductContext({ origin: "guest_transfer", batch_id: transferId }, async () => {
		await persistChangeStored(userId, c, transferId)
		if (c.kind === "score" || c.kind === "plan")
			captureProductEvent(
				userId,
				c.kind === "score" ? "rating saved" : "want to see added",
				{
					tmdb_id: canonicalTitleId(c.media_type!, c.tmdb_id!),
					media_type: c.media_type,
					score: c.kind === "score" ? Number(c.value) : undefined,
					previous_score: c.kind === "score" && c.before !== null ? Number(c.before) : undefined,
				},
				{
					uuid: eventUuid(`guest-transfer-item:${userId}:${transferId}:${c.id}`),
				},
			)
	})
}
async function persistChangeStored(userId: string, c: Change, transferId: string) {
	if (c.kind === "country" || c.kind === "services") {
		const key = c.kind === "country" ? "country_default" : "streaming_providers_default"
		const current = await setting(userId, key)
		if (current !== c.value) {
			if (current !== c.before)
				throw new Error(
					"An account preference changed since this review. Your transfer is retained; restore that preference before retrying.",
				)
			const pair = c.kind === "country" ? (await readMediaPreferences(userId)).record : null
			if (pair)
				await writeMediaPreferences(
					userId,
					{ country: c.value, language: pair.language },
					{ expectedVersion: pair.version },
				)
			else if (current === null)
				await upsert({
					table: "user_setting",
					data: [{ user_id: userId, key, value: c.value }],
					conflictColumns: ["user_id", "key"],
					ignoreUpdate: true,
				})
			else
				await execute(
					"UPDATE user_setting SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND key = ? AND value = ?",
					[c.value, userId, key, current],
				)
		}
		await visible(
			() => setting(userId, key),
			(v) => v === c.value,
		)
		const completedKey =
			c.kind === "country" ? "onboarding_country_completed" : "onboarding_streaming_completed"
		await upsert({
			table: "user_setting",
			data: [{ user_id: userId, key: completedKey, value: "yes" }],
			conflictColumns: ["user_id", "key"],
		})
		await visible(
			() => setting(userId, completedKey),
			(v) => v === "yes",
		)
		return
	}
	const id = canonicalTitleId(c.media_type!, c.tmdb_id!)
	if (c.kind === "not-interested") {
		const result = await updateNotInterested({
			user_id: userId,
			tmdb_id: id,
			media_type: c.media_type!,
			action: "add",
		})
		if (result.status !== "success")
			throw new Error("Persistence could not be confirmed. Retry to finish.")
		await visible(
			() => readNotInterested(userId),
			(rows) => rows.some((row) => row.tmdb_id === id && row.media_type === c.media_type),
		)
		return
	}
	const table =
		c.kind === "score" ? "user_score" : c.kind === "skip" ? "user_skipped" : "user_wishlist"
	const read = () =>
		query<{ score?: number }>(
			`SELECT ${c.kind === "score" ? "score" : "tmdb_id"} FROM ${table} WHERE user_id = ? AND tmdb_id = ? AND media_type = ?`,
			[userId, id, c.media_type!],
		)
	const current = (await read())[0]
	if (c.kind === "score") {
		// A review can stay on a row whose score was cleared: that row holds no rating.
		const rated = current?.score != null
		if (rated && String(current.score) !== c.value) {
			if (String(current.score) !== c.before)
				throw new Error(
					"An account rating changed since this review. Your transfer is retained; restore that rating before retrying.",
				)
			// Only score changes: never overwrite an existing written review or independent library flags.
			await execute(
				"UPDATE user_score SET score = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND tmdb_id = ? AND media_type = ? AND score = ?",
				[Number(c.value), userId, id, c.media_type!, Number(c.before)],
			)
		} else if (!rated) {
			if (c.before !== null)
				throw new Error(
					"An account rating was removed since review. Your transfer remains pending.",
				)
			if (current)
				await execute(
					"UPDATE user_score SET score = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND tmdb_id = ? AND media_type = ? AND score IS NULL",
					[Number(c.value), userId, id, c.media_type!],
				)
			else
				await upsert({
					table,
					data: [
						{
							user_id: userId,
							tmdb_id: id,
							media_type: c.media_type,
							score: Number(c.value),
						},
					],
					conflictColumns: ["user_id", "tmdb_id", "media_type"],
					ignoreUpdate: true,
				})
		}
	} else if (!current)
		await upsert({
			table,
			data: [{ user_id: userId, tmdb_id: id, media_type: c.media_type }],
			conflictColumns: ["user_id", "tmdb_id", "media_type"],
			ignoreUpdate: true,
		})
	if (c.kind !== "skip") await clearNotInterested(userId, id, c.media_type!)
	await visible(
		read,
		(rows) => !!rows[0] && (c.kind !== "score" || String(rows[0].score) === c.value),
	)
	if (c.kind === "score" && c.media_type && c.before !== c.value)
		await recordBadgeActivity(userId, [
			{
				type: c.media_type,
				id,
				source: "guest",
				score: Number(c.value),
				previous: c.before === null ? null : Number(c.before),
				token: transferId + ":" + c.id,
				at: Date.now(),
			},
		])
	// A transferred score counts as any other: a rated movie is Seen through the watch its score owns, and leaves the
	// Wishlist. Not by hand, so a show's score asks no question. Sent again on a retry, it writes nothing twice.
	if (c.kind === "score" && c.media_type)
		await applyTrackingEvent(
			userId,
			{ mediaType: c.media_type, tmdbId: id },
			{ type: "rate", score: Number(c.value), byHand: false },
		)
}
const inviteSchema = z
	.object({
		accountId: z.string().uuid(),
		invite: z.string().max(1024),
		omit: z.array(z.string().max(32)).max(5).optional(),
	})
	.strict()
async function productAction({ request }: ActionFunctionArgs) {
	const { user, headers } = await getAuthFromRequest({ request, fresh: true })
	headers.set("Cache-Control", "private, no-store")
	if (!user)
		return json(
			{ error: "Sign in again to finish transferring your progress." },
			{ status: 401, headers },
		)
	const body = await readJsonLimited(request, 64 * 1024)
	if (!body.ok) return json({ error: "Invalid transfer selection." }, { status: 400, headers })
	let input = body.value
	const invite = !!input && typeof input === "object" && "invite" in input
	if (invite) {
		const payload = inviteSchema.safeParse(input)
		if (!payload.success) return json({ error: "Invalid invitation." }, { status: 400, headers })
		const receipt = readInvitation(process.env.BETTER_AUTH_SECRET ?? "", payload.data.invite)
		const reject = () =>
			json(
				{ error: "This invitation expired or belongs to another account." },
				{ status: 403, headers },
			)
		if (
			!receipt ||
			payload.data.accountId !== user.id ||
			request.method !== "POST" ||
			!request.headers.has("origin") ||
			!fromThisSite(request)
		)
			return reject()
		const { getRedisCluster } = await import("~/utils/cache")
		const storage = new ValkeyAuthStorage(getRedisCluster)
		if ((await storage.get(invitationClaim(receipt.id))) !== user.id) return reject()
		// Only the signed picks determine scores and journal identity. Later browser marks may omit picks.
		input = {
			accountId: user.id,
			id: receipt.id,
			changes: receipt.picks
				.filter((p) => !payload.data.omit?.includes(p.key))
				.map((p) => {
					const [media_type, id] = p.key.split("-")
					return {
						id: p.key,
						kind: "score",
						media_type,
						tmdb_id: Number(id),
						value: String(p.score),
						before: null,
					}
				}),
		}
	}
	const parsed = requestSchema.safeParse(input)
	if (!parsed.success)
		return json({ error: "Invalid transfer selection." }, { status: 400, headers })
	const { id, accountId, changes } = parsed.data
	if (accountId !== user.id)
		return json(
			{
				error:
					"This transfer belongs to another account. Sign into the original account to continue.",
			},
			{ status: 403, headers },
		)
	if (new Set(changes.map((c) => c.id)).size !== changes.length)
		return json({ error: "Duplicate selected changes." }, { status: 400, headers })
	const key = invite ? `browser_transfer:invite:${id}` : `browser_transfer:${id}`
	let completed: string[] = []
	try {
		const prior = await setting(user.id, key)
		const journal = prior
			? (JSON.parse(prior) as Journal)
			: await saveJournal(user.id, key, { changes, completed: [], done: false }, true)
		if (JSON.stringify(journal.changes) !== JSON.stringify(changes))
			return json(
				{ error: "The confirmed selection cannot change during retry." },
				{ status: 409, headers },
			)
		completed = journal.completed
		if (!journal.done) {
			for (const c of changes) {
				if (completed.includes(c.id)) continue
				// Never replace an account score, even if it appeared after signup. A racing
				// insert is also protected by ignoreUpdate and the null-only score update.
				const existing =
					invite &&
					(
						await query<{ score: number | null }>(
							"SELECT score FROM user_score WHERE user_id = ? AND tmdb_id = ? AND media_type = ?",
							[user.id, c.tmdb_id!, c.media_type!],
						)
					)[0]
				if (!existing || existing.score == null || String(existing.score) === c.value)
					await persistChange(user.id, c, key)
				completed = [...completed, c.id]
				await saveJournal(user.id, key, { changes, completed, done: false })
			}
			// The returning invite reads multiple scores together, unlike the primary-key checks above.
			if (changes.some((c) => c.kind === "score")) await execute("REFRESH TABLE user_score")
			await saveJournal(user.id, key, { changes, completed, done: true })
			captureProductEvent(
				user.id,
				"guest progress transferred",
				{
					item_count: completed.length,
					origin: "guest_transfer",
					batch_id: key,
				},
				{ uuid: eventUuid(`guest-transfer:${user.id}:${key}`) },
			)
		}
		headers.append(
			"Set-Cookie",
			"gw-invite-turns=; Path=/api/taste-invite; Max-Age=0; HttpOnly; SameSite=Lax",
		)
		return json({ success: true, completed }, { headers })
	} catch (error) {
		return json(
			{
				error:
					error instanceof Error && /^(An account|Persistence|The confirmed)/.test(error.message)
						? error.message
						: "Transfer interrupted. Retry to finish.",
				completed,
			},
			{ status: 503, headers },
		)
	} finally {
		await resetGuestImportCaches(user.id)
	}
}

export async function loader({ request }: LoaderFunctionArgs) {
	const { user, headers } = await getAuthFromRequest({ request })
	headers.set("Cache-Control", "private, no-store")
	if (!user) return json({ error: "Sign in to review your progress." }, { status: 401, headers })
	const [data, rows] = await Promise.all([
		getUserData({ user_id: user.id }),
		query<{ key: string; value: string }>("SELECT key, value FROM user_setting WHERE user_id = ?", [
			user.id,
		]),
	])
	return json(
		{
			accountId: user.id,
			data,
			settings: Object.fromEntries(
				rows.filter((r) => !r.key.startsWith("browser_transfer:")).map((r) => [r.key, r.value]),
			),
		},
		{ headers },
	)
}

export const action = analyticsAction(productAction)

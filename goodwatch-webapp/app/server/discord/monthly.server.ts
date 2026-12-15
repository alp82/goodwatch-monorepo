import {
	amount,
	CATEGORIES,
	everyoneBoard,
	rangeOf,
	type BoardMember,
	type Tally,
} from "../../domain/leaderboards.ts"
import { COMMUNITY_PATHS, SHOW_COMMUNITY_LEADERBOARDS } from "../../domain/member-paths.ts"
import type { query } from "../../utils/crate"
import { pastTallies } from "../leaderboards/history.server.ts"
import { inGuild, publicVisibility } from "./audience.server.ts"
import { AMBER } from "./cards.ts"
import { DiscordRestError, type discordRest } from "./rest.server.ts"
import { randomBytes } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"

export type Database = {
	query: typeof query
	execute: (sql: string, args: (string | Date)[]) => Promise<{ rowcount?: number }>
}
type Rest = ReturnType<typeof discordRest>
type Guild = { guild_id: string; digest_channel_id: string }
type Link = {
	user_id: string
	discord_user_id: string
	handle: string | null
	visibility: string | null
}
type Block = { blocker_id: string; blocked_id: string }

const MAX_CANDIDATES = 2000

/**
 * The linked members a server's board could involve: everyone with a saved value last month, plus the other end of
 * their blocks (who can hide them without ranking). Unranked, unblocked members never affect the board, so the bot
 * doesn't ask Discord about them. Server-independent: read once per run.
 */
async function candidates(tally: Tally, read: Database["query"]) {
	const ranked = [
		...new Set(
			CATEGORIES.flatMap((c) =>
				Object.entries(tally[c.key])
					.filter(([, value]) => value > 0)
					.map(([id]) => id),
			),
		),
	]
	const blocks: Block[] = []
	for (let i = 0; i < ranked.length; i += 500) {
		const batch = ranked.slice(i, i + 500)
		const marks = batch.map(() => "?")
		const rows = await read<Block>(
			`SELECT blocker_id,blocked_id FROM doc.user_block WHERE blocker_id IN (${marks}) OR blocked_id IN (${marks}) LIMIT 100000`,
			[...batch, ...batch],
		)
		if (rows.length >= 100000) throw new Error("Incomplete block list")
		blocks.push(...rows)
	}
	const users = [...new Set([...ranked, ...blocks.flatMap((b) => [b.blocker_id, b.blocked_id])])]
	const links = new Map<string, Link>()
	const seen = new Set<string>()
	for (let i = 0; i < users.length; i += 500) {
		const batch = users.slice(i, i + 500)
		const rows = await read<Link>(
			`SELECT l.user_id,l.discord_user_id,p.handle,s.value AS visibility
 FROM doc.user_discord_link l
 LEFT JOIN doc.user_profile p ON p.user_id=l.user_id AND p.deleted_at IS NULL
 LEFT JOIN doc.user_setting s ON s.user_id=l.user_id AND s.key='profile_visibility'
 WHERE l.deleted_at IS NULL AND l.user_id IN (${batch.map(() => "?")}) LIMIT 1000`,
			batch,
		)
		for (const row of rows) {
			if (!batch.includes(row.user_id)) continue
			if (links.has(row.user_id) || seen.has(row.discord_user_id))
				throw new Error("Ambiguous Discord link")
			seen.add(row.discord_user_id)
			links.set(row.user_id, row)
		}
	}
	if (links.size > MAX_CANDIDATES) throw new Error("Too many linked members to check")
	return { links, blocks }
}

// Membership is asked of Discord now, never inferred from past bot activity. A block in either direction between
// two members of this server hides both names, including on Lists.
async function audience(
	guild: string,
	{ links, blocks }: Awaited<ReturnType<typeof candidates>>,
	rest: Rest,
) {
	const present = await inGuild(
		guild,
		[...links.values()].map((l) => l.discord_user_id),
		rest,
	)
	const members = new Map<string, BoardMember>()
	for (const row of links.values())
		if (present.has(row.discord_user_id))
			members.set(row.user_id, {
				id: row.user_id,
				handle: row.handle,
				visibility: publicVisibility(row.visibility),
			})
	const hidden = new Set<string>()
	for (const { blocker_id, blocked_id } of blocks)
		if (members.has(blocker_id) && members.has(blocked_id)) {
			hidden.add(blocker_id)
			hidden.add(blocked_id)
		}
	return { members, hidden, viewer: { kind: "guest" as const, id: null } }
}

function podium(start: number, tally: Tally, rules: Awaited<ReturnType<typeof audience>>) {
	const month = new Date(start).toLocaleString("en-US", {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	})
	const fields = CATEGORIES.flatMap((category) => {
		const board = everyoneBoard({ ...rules, values: tally[category.key], part: category.part })
		if (board.state !== "ok") return []
		const lines = board.rows
			.slice(0, 3)
			.map(
				({ handle, value, rank }) =>
					`${["🥇", "🥈", "🥉"][rank - 1]} **@${handle}** · ${amount(category, value)}`,
			)
		return [{ name: category.tab, value: lines.join("\n"), inline: true }]
	})
	if (!fields.length) return null
	return {
		allowed_mentions: { parse: [] },
		embeds: [
			{
				color: AMBER,
				title: `${month} · GoodWatch podium`,
				url: SHOW_COMMUNITY_LEADERBOARDS
					? `https://goodwatch.app${COMMUNITY_PATHS.leaderboards}`
					: undefined,
				fields,
				footer: { text: "This server · Public results only · UTC" },
			},
		],
	}
}

/**
 * Sends a claimed podium. A lost response or a Discord 5xx may still have posted, so retries reuse one nonce that
 * Discord enforces for a few minutes: a retry returns the first copy instead of creating a second. A refusal (4xx)
 * means nothing was posted, so the claim is released for a later refresh (a fixed permission, for example). If every
 * attempt stays uncertain, the claim stays open (outcome NULL) and is never retried on its own.
 */
async function deliver(
	guild: string,
	start: Date,
	channel: string,
	body: object,
	db: Database,
	rest: Rest,
	wait: (ms: number) => Promise<unknown>,
) {
	const nonce = randomBytes(12).toString("hex")
	for (let attempt = 0; attempt < 3; attempt++) {
		if (attempt) await wait(attempt * 2000)
		let sent: { id?: unknown } | undefined
		try {
			sent = await rest.request(
				"POST",
				`/channels/${channel}/messages`,
				{ ...body, nonce, enforce_nonce: true },
				true,
				true,
			)
		} catch (error) {
			if (!(error instanceof DiscordRestError && error.status < 500)) continue
			await db.execute(
				"DELETE FROM doc.discord_leaderboard_month WHERE guild_id=? AND period_start=?",
				[guild, start],
			)
			throw error
		}
		// The post is out; failing to record it leaves an open claim, which still never posts twice.
		await db.execute(
			"UPDATE doc.discord_leaderboard_month SET outcome='posted',message_id=? WHERE guild_id=? AND period_start=?",
			[String(sent?.id ?? ""), guild, start],
		)
		return
	}
	console.warn(
		"Discord monthly leaderboard delivery uncertain; check the channel, then delete the open claim to post again",
		guild,
		start.toISOString(),
	)
}

// Called by the deployed hourly snapshot worker. Read only saved hand-counted results for the
// last complete month. The anti-join saves API calls; only the primary-key insert authorizes a send.
export async function monthly(
	now: number,
	db: Database,
	rest: Rest,
	wait: (ms: number) => Promise<unknown> = sleep,
) {
	const current = rangeOf("month", now).start
	const start = new Date(rangeOf("month", current - 1).start)
	const guilds = await db.query<Guild>(
		`SELECT g.guild_id,g.digest_channel_id FROM doc.discord_guild g
 LEFT JOIN doc.discord_leaderboard_month m ON m.guild_id=g.guild_id AND m.period_start=?
 WHERE g.digest_channel_id IS NOT NULL AND m.guild_id IS NULL LIMIT 1000`,
		[start],
	)
	if (!guilds.length) return
	const [saved] = (await pastTallies("month", current, 1, db.query)) ?? []
	if (!saved) return
	const pool = await candidates(saved.tally, db.query)
	for (const { guild_id: guild, digest_channel_id: channel } of guilds) {
		try {
			if (!/^\d+$/.test(guild) || !/^\d+$/.test(channel)) continue
			const target = await rest.request("GET", `/channels/${channel}`, undefined, true, true)
			if (target?.id !== channel || target.guild_id !== guild || ![0, 5].includes(target.type))
				continue
			const body = podium(saved.start, saved.tally, await audience(guild, pool, rest))
			const [live] = await db.query<Guild>(
				"SELECT guild_id,digest_channel_id FROM doc.discord_guild WHERE guild_id=?",
				[guild],
			)
			if (live?.digest_channel_id !== channel) continue
			// A small group is a completed decision too. Only a refusal from Discord releases a claim:
			// after a timeout the message may already be on Discord even if its response was lost.
			const claim = await db.execute(
				`INSERT INTO doc.discord_leaderboard_month (guild_id,period_start,claimed_at,outcome) VALUES (?,?,CURRENT_TIMESTAMP,${body ? "NULL" : "'quiet'"}) ON CONFLICT (guild_id,period_start) DO NOTHING`,
				[guild, start],
			)
			if (claim.rowcount === 1 && body) await deliver(guild, start, channel, body, db, rest, wait)
		} catch {
			console.warn("Discord monthly leaderboard unavailable for guild", guild)
		}
	}
}

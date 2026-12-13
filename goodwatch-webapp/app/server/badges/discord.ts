import { canonicalTitleId } from "../../utils/title-identity.ts"
import type { Change } from "./activity.ts"
import { distinct, type Counts } from "./rules.ts"
import { record } from "./record.server.ts"
import type { Session } from "../discord/together/store.server.ts"

export function participants(votes: Session["votes"]) {
	const ids = Object.keys(votes).filter((id) => votes[id].length)
	return ids.length >= 2 ? ids : []
}
export function setupCredit(inserted: number, guild: string, at: number): Change | undefined {
	if (inserted === 1) return setupRecord(guild, at)
}
export function setupRecord(guild: string, at: number): Change {
	return { kind: "feature", source: "discord-setup", type: "member", id: 0, token: guild, at }
}
export function discordPick(
	command: string,
	title: string,
	guild: string | undefined,
	interaction: string,
	at: number,
): Change | undefined {
	if (command !== "discover" && command !== "similar") return
	const [type, id] = title.split(":")
	return {
		kind: "open",
		type,
		id: canonicalTitleId(type, Number(id)),
		source: "discord-pick",
		at,
		token: interaction,
		selection: { source: "discord-pick", at, entity: guild, filters: [command] },
	}
}
export async function togetherCredit(
	session: Session,
	lookup: (discord: string) => Promise<string | null>,
) {
	const m = session.meta
	if (m.status !== "decided" || !m.decidedTitleId || !m.endedAt) return
	const [type, id] = m.decidedTitleId.split(":")
	await Promise.all(
		participants(session.votes).map(async (voter) => {
			const member = await lookup(voter)
			if (member)
				await record(member, [
					{
						kind: "feature",
						source: "discord-use",
						type: m.guildId,
						id: 0,
						token: m.id,
						at: m.endedAt!,
					},
					{
						kind: "feature",
						source: "discord-together",
						token: m.id,
						type,
						id: canonicalTitleId(type, Number(id)),
						at: m.endedAt!,
					},
				])
		}),
	)
}
export function discordCounts(rows: Change[], linked: Change[]): Counts {
	const key = (r: Change) => r.type + ":" + r.id
	const picks = linked.filter((r) => r.watch && r.selection?.source === "discord-pick")
	const servers = new Map<string, string[]>()
	for (const pick of picks) {
		const server = pick.selection?.entity
		if (server) servers.set(server, [...(servers.get(server) ?? []), key(pick)])
	}
	const count = (have: number) => ({ have, titles: [] })
	return {
		"apps-together-on-discord": count(
			new Set(rows.filter((r) => r.source === "discord-together").map(key)).size,
		),
		"apps-discord-picks": count(new Set(picks.map(key)).size),
		"apps-across-servers": count(distinct([...servers.values()])),
		"apps-discord-connected": count(
			Number(
				rows.some(
					(r) => (r.source === "discord" || r.surface === "discord") && (r.score || r.watch),
				),
			),
		),
	}
}

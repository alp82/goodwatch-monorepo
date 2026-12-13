import { createHash, randomUUID } from "node:crypto"
import type { Change } from "./activity.ts"
import type { Counts } from "./rules.ts"

// Registration IDs rotate. Prefer the registered callback host, ignoring paths and local callback ports.
export function appKey(client: {
	uri?: string | null
	name?: string | null
	redirectUris?: string[]
}) {
	const hosts = [
		...(Array.isArray(client.redirectUris) ? client.redirectUris : []),
		client.uri,
	].flatMap((uri) => {
		if (!uri) return []
		try {
			const u = new URL(uri)
			if (u.protocol === "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1")
				return [u.hostname.replace(/^www\./, "")]
			if (!["https:", "http:"].includes(u.protocol)) return [u.protocol]
		} catch {
			return []
		}
		return []
	})
	const identity = hosts[0] ?? client.name?.trim().toLowerCase().replace(/\s+/g, " ") ?? "unknown"
	return createHash("sha256").update(identity).digest("hex")
}
const key = (r: Change) => r.type + ":" + r.id
// The fragment holds only a random receipt. The app and delivered IDs stay in this member's journal.
export function deliver(
	tool: string,
	data: Record<string, unknown>,
	app: string,
	at: number,
): Change[] {
	const items =
		tool === "get_tonight"
			? [(data.pick as { title?: unknown } | null)?.title]
			: tool === "discover_titles" && Array.isArray(data.items)
				? data.items
				: []
	const token = randomUUID()
	const delivered: string[] = []
	for (const item of items) {
		const title = item as { id: string; url: string; link: string }
		if (!title || !/^(movie|show):[1-9]\d*$/.test(title.id) || typeof title.url !== "string")
			continue
		delivered.push(title.id)
		const url = title.url + "#pick=" + token
		if (typeof title.link === "string") title.link = title.link.replace(title.url, url)
		title.url = url
	}
	const result: Change[] = []
	if (delivered.length)
		result.push({
			kind: "open",
			source: "ai-answer",
			type: "member",
			id: 0,
			token,
			at,
			app,
			delivered,
		})
	if (
		delivered.length ||
		tool === "get_taste" ||
		(tool === "get_title" && data.title) ||
		(tool === "search_titles" && Array.isArray(data.items) && data.items.length)
	)
		result.push({ kind: "feature", source: "ai-connected", type: "member", id: 0, token: app, at })
	return result
}
export function aiSelections(rows: Change[]) {
	const answers = new Map<string, Change>()
	return rows.map((r): Change => {
		if (r.source === "ai-answer" && r.token) answers.set(r.token, r)
		if (r.source !== "ai-press" || !r.token) return r
		const answer = answers.get(r.token)
		if (!answer?.app || !answer.delivered?.includes(key(r)) || r.at - answer.at > 30 * 86400000)
			return r
		return {
			...r,
			source: "ai-pick",
			selection: { source: "ai-pick", filters: [], at: r.at, entity: answer.app },
		}
	})
}
export function aiCounts(
	rows: Change[],
	linked: Change[],
	localDay = (at: number) => Math.floor(at / 86400000),
): Counts {
	const picks = linked.filter((r) => r.selection?.source === "ai-pick")
	const watched = picks.filter((r) => r.watch)
	const scored = picks.filter((r) => r.score)
	const both = watched.filter((w) =>
		scored.some((s) => key(w) === key(s) && w.selection?.entity === s.selection?.entity),
	)
	const scores = rows.filter((r) => r.source === "mcp" && !r.part && r.score)
	const count = (have: number) => ({ have, titles: [] })
	return {
		"apps-one-goodwatch": count(
			Number(
				rows.some(
					(r) =>
						r.score &&
						!r.part &&
						[
							"title",
							"web",
							"discover",
							"rate",
							"quick-list",
							"u",
							"library",
							"taste_quiz",
						].includes(r.source),
				) &&
					rows.some(
						(r) =>
							r.source === "discord-use" ||
							r.source === "discord-together" ||
							r.surface === "discord",
					) &&
					rows.some((r) => r.surface === "mcp" && r.watch && r.source === "single") &&
					rows.some(
						(r) =>
							r.source === "yep-native" &&
							rows.some((d) => d.source === "yepwatch" && d.token === r.token),
					),
			),
		),
		"apps-ai-connected": count(Number(rows.some((r) => r.source === "ai-connected"))),
		"apps-in-conversation": count(new Set(scores.map(key)).size),
		"apps-ai-picked-it": count(new Set(watched.map(key)).size),
		"apps-across-ai-apps": count(new Set(both.map((r) => r.selection!.entity)).size),
		"milestone-across-the-room": count(
			Number(
				scored.some((s) =>
					rows.some(
						(r) =>
							r.room &&
							key(r) === key(s) &&
							s.selection!.at < r.at &&
							r.at < s.at &&
							localDay(s.selection!.at) === localDay(s.at),
					),
				),
			),
		),
	}
}

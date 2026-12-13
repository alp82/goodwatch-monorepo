// The browser side of Talk's API: the member's stream after paint, writes, and the reveal of a covered post.
import type { Sort } from "~/domain/talk"
import type { Card } from "~/domain/talk-stream"
import type { MemberStream } from "~/server/talk/stream.server"

export type { Card, MemberStream }

export type TalkPlaceRef =
	| {
			mediaType: "movie" | "show"
			tmdbId: number
			episode?: { tmdbId: number; season: number; number: number } | null
	  }
	| { listId: string }

export function streamUrl(
	place: TalkPlaceRef,
	opts: {
		sort: Sort
		offset?: number
		anyway?: boolean
		cover: string
		season?: number | null
		thread?: string
		/** Posts hidden in this visit, kept in the stream so their Undo line stays in place. */
		keep?: string[]
	},
) {
	const params = new URLSearchParams()
	if ("listId" in place) params.set("list", place.listId)
	else {
		params.set("type", place.mediaType)
		params.set("id", String(place.tmdbId))
		if (place.episode) params.set("episode", String(place.episode.tmdbId))
	}
	params.set("sort", opts.sort)
	if (opts.offset) params.set("offset", String(opts.offset))
	if (opts.anyway) params.set("anyway", "1")
	if (opts.season) params.set("season", String(opts.season))
	if (opts.thread) params.set("thread", opts.thread)
	if (opts.keep?.length) params.set("keep", opts.keep.join(","))
	params.set("cover", opts.cover)
	return `/api/talk?${params}`
}

export const talkKey = (place: TalkPlaceRef) =>
	[
		"talk",
		"listId" in place ? `list:${place.listId}` : `${place.mediaType}:${place.tmdbId}`,
	] as const

export async function fetchStream(url: string): Promise<MemberStream> {
	const response = await fetch(url, { credentials: "same-origin" })
	if (!response.ok) throw new Error(`Talk failed: ${response.status}`)
	return response.json()
}

export type TalkAnswer = { ok: boolean; status: number; data: Record<string, unknown> }

export async function sendTalk(body: Record<string, unknown>): Promise<TalkAnswer> {
	const response = await fetch("/api/talk", {
		method: "POST",
		credentials: "same-origin",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
	const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
	return { ok: response.ok && data.ok !== false, status: response.status, data }
}

export async function revealText(target: string, scope: "title" | "episode" | "list") {
	const response = await fetch(
		`/api/talk/reveal?target=${encodeURIComponent(target)}&scope=${scope}`,
		{
			credentials: "same-origin",
		},
	)
	if (!response.ok) return null
	return ((await response.json()) as { text: string }).text
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Dec 12", or "Dec 12, 2025" in another year; UTC, so the server's HTML and the browser agree. */
export function when(at: number, now = Date.now()) {
	const d = new Date(at)
	const day = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`
	return d.getUTCFullYear() === new Date(now).getUTCFullYear()
		? day
		: `${day}, ${d.getUTCFullYear()}`
}

export { talkAnchor } from "~/domain/talk"

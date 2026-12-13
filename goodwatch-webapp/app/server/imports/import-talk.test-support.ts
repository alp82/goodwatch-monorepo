// Test support: Talk's side of an import (#851) in memory, so import tests never reach the live Talk store. It keeps
// the rows the import asked for and records every call; `published` marks reviews that are out in Talk.
import type { ImportTalk } from "./apply.server.ts"

type Review = Parameters<ImportTalk["importReview"]>[1]
type Comment = Parameters<ImportTalk["importComment"]>[1]

export function memoryImportTalk() {
	const reviews = new Map<string, Review & { state: string }>()
	const comments = new Map<string, Comment & { state: string; deleted: boolean }>()
	const published = new Set<string>()
	const calls: string[] = []
	const key = (userId: string, mediaType: string, tmdbId: number) =>
		`${userId}|${mediaType}|${tmdbId}`
	let next = 0
	const talk: ImportTalk = {
		reviewPublished: async (userId, mediaType, tmdbId) =>
			published.has(key(userId, mediaType, tmdbId)),
		reviewRow: async () => null,
		importReview: async (userId, input) => {
			calls.push(`review ${input.mediaType}:${input.tmdbId}`)
			if (published.has(key(userId, input.mediaType, input.tmdbId))) return "published"
			reviews.set(key(userId, input.mediaType, input.tmdbId), { ...input, state: "pending" })
			return "pending"
		},
		importComment: async (_userId, input) => {
			calls.push(`comment ${input.place.mediaType}:${input.place.tmdbId}`)
			const same = [...comments.values()].some(
				(c) =>
					c.text === input.text &&
					c.place.tmdbId === input.place.tmdbId &&
					(c.place.episode?.tmdbId ?? null) === (input.place.episode?.tmdbId ?? null),
			)
			if (same) return { kept: true }
			const id = `POST${++next}`
			comments.set(id, { ...input, state: "pending", deleted: false })
			return { id }
		},
		undoImportedComment: async (_userId, id) => {
			calls.push(`undo comment ${id}`)
			const row = comments.get(id)
			if (!row || row.state === "live") return "left"
			row.deleted = true
			return "reverted"
		},
		undoImportedReview: async (userId, mediaType, tmdbId) => {
			calls.push(`undo review ${mediaType}:${tmdbId}`)
			reviews.delete(key(userId, mediaType, tmdbId))
			return "reverted"
		},
	}
	return { talk, reviews, comments, published, calls, key }
}

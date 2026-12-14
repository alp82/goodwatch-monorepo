// What Talk tells the Inbox (Inbox spec, section 1: reply, reaction and list-comment lines). Talk only produces: the
// Inbox registers one listener with `onTalkActivity` and turns each event into `addLine` / `removeActor`. Events fire
// after Talk's own write is stored, never for a member's own post, and a listener's failure never fails the write.

export type TalkActivity =
	| {
			kind: "reply"
			/** The member whose review or comment got the reply. */
			userId: string
			actorId: string
			/** The target replied to: review:<user>:<type>:<id> or post:<id>. */
			target: string
			/** post:<id> of the reply itself, the line's link. */
			reply: string
			/** Covered for the recipient until they watch this, if the reply or its discussion is covered. */
			scope: TalkScope
	  }
	| { kind: "reply-removed"; userId: string; actorId: string; target: string; reply: string }
	| {
			kind: "reaction"
			userId: string
			actorId: string
			target: string
			reaction: string
			scope: TalkScope | { activity: string }
	  }
	| { kind: "reaction-removed"; userId: string; actorId: string; target: string }
	| {
			kind: "list-comment"
			/** The list's maker. */
			userId: string
			actorId: string
			listId: string
			comment: string
	  }
	| {
			kind: "list-comment-removed"
			userId: string
			actorId: string
			listId: string
			comment: string
	  }

export type TalkScope =
	| {
			mediaType: "movie" | "show"
			tmdbId: number
			episodeTmdbId: number | null
			seasonNumber: number | null
			episodeNumber: number | null
	  }
	| { listId: string }

type Listener = (event: TalkActivity) => unknown | Promise<unknown>
const key = Symbol.for("goodwatch.talk.listeners")
const shared = globalThis as typeof globalThis & { [key]?: Set<Listener> }
const listeners = (shared[key] ??= new Set())

/** Subscribe to Talk activity; returns an unsubscribe. Survives Vite module reloads (one set per process). */
export function onTalkActivity(listener: Listener) {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

export async function emitTalkActivity(event: TalkActivity) {
	if (event.userId === event.actorId) return
	for (const listener of listeners) {
		try {
			await listener(event)
		} catch (error) {
			console.warn(
				"[talk] inbox listener failed",
				event.kind,
				error instanceof Error ? error.message : error,
			)
		}
	}
}

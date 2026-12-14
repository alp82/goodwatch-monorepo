// What Talk posts look like in the reader's Inbox. Talk produces reply, reaction and share-list comment lines through
// `addLine` (lines.server.ts) with an object key of its own choosing, and resolves those keys here at read time: the
// post's own address (scrolled into view), the title or share list, the first line of a reply when the reader may read
// it, or the cover when it's covered for them. A key Talk doesn't return (a deleted, hidden or blocked post) drops the
// line. Talk's own keys and their reads are in server/talk/inbox.server.ts.
import type { InboxObjectView } from "~/domain/inbox"

export async function viewObjects(
	viewerId: string,
	objects: readonly string[],
): Promise<Map<string, InboxObjectView>> {
	const activity = objects.filter((key) => key.startsWith("activity:"))
	const posts = objects.filter((key) => !key.startsWith("activity:"))
	const [talk, rows] = await Promise.all([
		posts.length
			? import("~/server/talk/inbox-view.server").then(({ viewTalkLines }) =>
					viewTalkLines(viewerId, posts),
				)
			: [],
		activity.length
			? import("~/server/community/activity.server").then(({ viewActivityLines }) =>
					viewActivityLines(viewerId, activity).catch(() => {
						console.warn("[inbox] activity lines unavailable")
						return new Map<string, InboxObjectView>()
					}),
				)
			: [],
	])
	return new Map([...talk, ...rows])
}

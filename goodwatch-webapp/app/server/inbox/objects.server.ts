// What Talk posts look like in the reader's Inbox. Talk produces reply, reaction and share-list comment lines through
// `addLine` (lines.server.ts) with an object key of its own choosing, and resolves those keys here at read time: the
// post's own address (scrolled into view), the title or share list, the first line of a reply when the reader may read
// it, or the cover when it's covered for them. A key Talk doesn't return (a deleted, hidden or blocked post) drops the
// line. Talk doesn't exist yet, so nothing resolves and no Talk line shows.
import type { InboxObjectView } from "~/domain/inbox"

export async function viewObjects(
	_viewerId: string,
	_objects: readonly string[],
): Promise<Map<string, InboxObjectView>> {
	return new Map()
}

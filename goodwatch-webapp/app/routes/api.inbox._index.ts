// The Inbox's lines (docs/implementation/community-inbox/README.md, section 3).
//   GET  /api/inbox?limit=15            the bell's short list
//   GET  /api/inbox?before=<ms>&id=<id>&group=  a page of the Inbox page after the previous page's `next`, optionally
//                                               one kind group
//   POST /api/inbox { action: "viewed", ids } | { action: "read-all" }   answers { count, fresh }
// Members only; the member is the session's. Reading never marks anything.
// json() from Remix, not Response.json(): production's global Response is the web-fetch polyfill, which has none.
import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from "@remix-run/node"
import { INBOX_BELL_LINES, INBOX_PAGE_LINES, isKindGroup } from "~/domain/inbox"
import { readInbox } from "~/server/inbox/read.server"
import { markAllRead, markViewed, viewedIds } from "~/server/inbox/state.server"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await getUserIdFromRequest({ request })
	if (!userId) return json({ error: "Sign in" }, { status: 401, headers })
	const params = new URL(request.url).searchParams
	const limit =
		Number(params.get("limit")) === INBOX_BELL_LINES ? INBOX_BELL_LINES : INBOX_PAGE_LINES
	const at = Number(params.get("before"))
	const id = params.get("id")
	const group = params.get("group")
	const page = await readInbox(request, userId, {
		limit,
		before:
			Number.isFinite(at) && at > 0 && id !== null && id.length <= 400 ? { at, id } : undefined,
		group: isKindGroup(group) ? group : undefined,
	})
	return json(page, { headers })
}

export async function action({ request }: ActionFunctionArgs) {
	if (request.method !== "POST") return json({ error: "Use POST" }, { status: 405, headers })
	if (!fromThisSite(request)) return json({ error: "Origin mismatch" }, { status: 403, headers })
	const userId = await getUserIdFromRequest({ request })
	if (!userId) return json({ error: "Sign in" }, { status: 401, headers })
	const read = await readJsonLimited(request, 32 * 1024)
	const body = (read.ok ? read.value : null) as { action?: unknown; ids?: unknown } | null
	if (body?.action === "viewed")
		return json(await markViewed(userId, viewedIds(body.ids)), { headers })
	if (body?.action === "read-all") {
		const { before, ...now } = await markAllRead(userId)
		captureProductEvent(userId, "inbox all read", { count: before })
		return json(now, { headers })
	}
	return json({ error: "Invalid request" }, { status: 400, headers })
}

// The bell's number: GET /api/inbox/count answers { count, fresh } (fresh: new lines per kind group). Members only.
// Every signed-in page load asks, so the answer is cached for a minute and reset by Inbox writes.
// json() from Remix, not Response.json(): production's global Response is the web-fetch polyfill, which has none.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { cachedInboxCount } from "~/server/inbox/read.server"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await getUserIdFromRequest({ request })
	if (!userId) return json({ error: "Sign in" }, { status: 401, headers })
	return json(await cachedInboxCount(userId), { headers })
}

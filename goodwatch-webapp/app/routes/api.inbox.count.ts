// The bell's number: GET /api/inbox/count answers { count, fresh } (fresh: new lines per kind group). Members only.
import type { LoaderFunctionArgs } from "@remix-run/node"
import { inboxCount } from "~/server/inbox/read.server"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await getUserIdFromRequest({ request })
	if (!userId) return Response.json({ error: "Sign in" }, { status: 401, headers })
	return Response.json(await inboxCount(userId), { headers })
}

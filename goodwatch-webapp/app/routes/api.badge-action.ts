import type { ActionFunctionArgs } from "@remix-run/node"
import { getUserIdFromRequest } from "~/utils/auth"
import { canonicalTitleId } from "~/utils/title-identity"
import { record } from "~/server/badges/record.server"

export async function action({ request }: ActionFunctionArgs) {
	if (request.method !== "POST" || request.headers.get("X-GoodWatch-Action") !== "1")
		return new Response(null, { status: 400 })
	const user = await getUserIdFromRequest({ request })
	if (!user) return new Response(null, { status: 401 })
	const body = await request.json().catch(() => null)
	const { type, id, source } = body ?? {}
	if (
		(type !== "show" && type !== "movie") ||
		!Number.isSafeInteger(id) ||
		id < 1 ||
		source !== "not_now"
	)
		return new Response(null, { status: 400 })
	await record(user, [
		{ type, id: canonicalTitleId(type, id), at: Date.now(), source, kind: "mark", added: true },
	])
	return new Response(null, { status: 204 })
}

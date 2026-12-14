import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { ACTIVITY_KINDS } from "~/domain/activity"
import { readActivity, readStartActivity } from "~/server/community/activity.server"
import { getUserIdFromRequest } from "~/utils/auth"
export async function loader({ request }: LoaderFunctionArgs) {
	const viewer = await getUserIdFromRequest({ request })
	const params = new URL(request.url).searchParams
	if (params.get("place") === "start") {
		const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" }
		if (!viewer) return json(null, { status: 401, headers })
		return json(await readStartActivity(viewer), { headers })
	}
	const requested = params.get("kinds")?.split(",")
	const kinds = ACTIVITY_KINDS.filter((k) => requested?.includes(k))
	const data = await readActivity(viewer ?? null, {
		scope: params.get("scope"),
		kinds,
		before: params.get("before"),
	})
	return json(data, {
		headers: {
			"Cache-Control": viewer ? "private, no-store" : "public, max-age=60",
			Vary: "Cookie",
		},
	})
}

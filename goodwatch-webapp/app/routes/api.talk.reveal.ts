// A covered Talk post's words, on a tap (spec, section 4): never in the HTML or the first JSON, so crawlers and link
// previews don't read spoilers.
import { json } from "@remix-run/node"
import type { LoaderFunctionArgs } from "@remix-run/node"
import { reveal } from "~/server/talk/stream.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { getUserIdFromRequest } from "~/utils/auth"

const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const readerId = (await getUserIdFromRequest({ request })) ?? null
	const text = await reveal(readerId, params.get("target") ?? "")
	if (text === null) return json({ error: "Not found" }, { status: 404, headers: PRIVATE })
	if (readerId)
		captureProductEvent(readerId, "talk uncovered", {
			scope:
				params.get("scope") === "episode"
					? "episode"
					: params.get("scope") === "list"
						? "list"
						: "title",
			how: "tap",
		})
	return json({ text }, { headers: PRIVATE })
}

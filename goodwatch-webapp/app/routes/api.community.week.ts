import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { weekStats } from "~/server/community/week.server"
import { getUserIdFromRequest } from "~/utils/auth"
export async function loader({ request }: LoaderFunctionArgs) {
	const viewer = await getUserIdFromRequest({ request })
	return json(await weekStats(), {
		headers: {
			"Cache-Control": viewer ? "private, no-store" : "public, max-age=60",
			Vary: "Cookie",
		},
	})
}

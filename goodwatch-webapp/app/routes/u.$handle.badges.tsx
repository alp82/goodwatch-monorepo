import { useEffect } from "react"
import {
	json,
	type ActionFunctionArgs,
	type LoaderFunctionArgs,
	type MetaFunction,
} from "@remix-run/node"
import { useLoaderData, useFetcher } from "@remix-run/react"
import { loadBadges, seen } from "~/server/badges/page.server"
import { fromThisSite } from "~/server/profile/request.server"
import { Badges } from "~/ui/badges/Badges"
import { profileMeta } from "~/ui/profile/meta"
export { pageHeaders as headers } from "~/utils/headers"
const privatePage = { "Cache-Control": "private, no-store" }
export async function loader({ request, params }: LoaderFunctionArgs) {
	return json(await loadBadges(request, params.handle ?? ""), { headers: privatePage })
}
export async function action({ request, params }: ActionFunctionArgs) {
	if (request.method !== "POST" || !fromThisSite(request)) throw new Response(null, { status: 403 })
	const data = await request.formData()
	await seen(request, params.handle ?? "", String(data.get("badge")), Number(data.get("step")))
	return json({ ok: true }, { headers: privatePage })
}
export const meta: MetaFunction<typeof loader> = ({ data }) => profileMeta(data?.shell, "badges")
export default function BadgePage() {
	const { owner, cards, inbox } = useLoaderData<typeof loader>()
	const fetcher = useFetcher()
	const { submit } = useFetcher()
	useEffect(() => {
		if (inbox) submit({ badge: "launch" }, { method: "post" })
	}, [inbox, submit])
	return (
		<Badges
			cards={cards}
			owner={owner}
			onOpen={(badge, step) => fetcher.submit({ badge, step: String(step) }, { method: "post" })}
		/>
	)
}

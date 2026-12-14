// The Badges tab (/u/:handle/badges) and a badge's own page (/u/:handle/badges/:badge): the same tab with that badge
// open. A badge's page is what Share copies and See badge opens; its link preview is the badge, big
// (routes/og.badges.$handle.$file.tsx). Opening a New step marks it seen.
import { useEffect } from "react"
import {
	json,
	type ActionFunctionArgs,
	type LoaderFunctionArgs,
	type MetaFunction,
} from "@remix-run/node"
import { useLoaderData, useFetcher } from "@remix-run/react"
import { badgeCardPath, stepLabel, stepWords } from "~/domain/badge-moment"
import { loadBadges, seen } from "~/server/badges/page.server"
import { fromThisSite } from "~/server/profile/request.server"
import { Badges } from "~/ui/badges/Badges"
import { BadgeNoticeCard } from "~/ui/badges/BadgeNotice"
import { profileMeta } from "~/ui/profile/meta"
export { pageHeaders as headers } from "~/utils/headers"
const privatePage = { "Cache-Control": "private, no-store" }
export async function loader({ request, params }: LoaderFunctionArgs) {
	const loaded = await loadBadges(request, params.handle ?? "")
	if (!params.badge) return json({ ...loaded, open: null }, { headers: privatePage })
	// A badge's page: only an earned badge on the tab (a secret one shows its name once earned).
	const card = loaded.cards.find((c) => c.id === params.badge && c.step > 0)
	if (!card) throw new Response(null, { status: 404 })
	const goal = card.steps[card.step - 1]?.goal ?? 0
	return json(
		{ ...loaded, open: { id: card.id, name: card.name, words: stepWords(card, goal) } },
		{ headers: privatePage },
	)
}
export async function action({ request, params }: ActionFunctionArgs) {
	if (request.method !== "POST" || !fromThisSite(request)) throw new Response(null, { status: 403 })
	const data = await request.formData()
	await seen(request, params.handle ?? "", String(data.get("badge")), Number(data.get("step")))
	return json({ ok: true }, { headers: privatePage })
}
export const meta: MetaFunction<typeof loader> = ({ data }) => {
	const tags = profileMeta(data?.shell, "badges")
	const open = data?.open
	if (!data?.shell || !open) return tags
	const handle = data.shell.handle
	const title = `${stepLabel(open.name, open.words)} · @${handle} · GoodWatch`
	const line = `@${handle} reached ${stepLabel(open.name, open.words, ", ")} on GoodWatch.`
	const image = `https://goodwatch.app${badgeCardPath(handle, open.id)}`
	const alt = `${open.name}, a badge on @${handle}'s GoodWatch profile`
	const swap: Record<string, string> = {
		"og:title": title,
		"twitter:title": title,
		"og:description": line,
		"twitter:description": line,
		description: line,
		"og:image": image,
		"twitter:image": image,
		"og:image:alt": alt,
		"twitter:image:alt": alt,
	}
	return tags.map((tag) => {
		if ("title" in tag) return { title }
		const key = "property" in tag ? tag.property : "name" in tag ? tag.name : undefined
		return typeof key === "string" && key in swap ? { ...tag, content: swap[key] } : tag
	})
}
export default function BadgePage() {
	const { owner, cards, inbox, open } = useLoaderData<typeof loader>()
	const fetcher = useFetcher()
	const { submit } = useFetcher()
	useEffect(() => {
		if (inbox) submit({ badge: "launch" }, { method: "post" })
	}, [inbox, submit])
	return (
		<Badges
			// A new badge page opens fresh, so its New step plays again.
			key={open?.id ?? ""}
			cards={cards}
			owner={owner}
			initial={open?.id}
			intro={<BadgeNoticeCard />}
			onOpen={(badge, step) => fetcher.submit({ badge, step: String(step) }, { method: "post" })}
		/>
	)
}

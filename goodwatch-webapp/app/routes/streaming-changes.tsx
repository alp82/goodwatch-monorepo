// /streaming-changes: what arrived on and left each big US streaming service this month, counted from GoodWatch's own
// daily availability history (domain/streaming-changes.ts, server/streaming-changes.server.ts). The loader reads a
// cached copy; before the first one exists the page says the counts are coming, and that answer is never cached.
import { type MetaFunction, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { CHANGES_URL, changesDataset } from "~/domain/streaming-changes"
import { INCOMPLETE_PAGE_HEADERS } from "~/server/incomplete-page"
import { streamingChanges } from "~/server/streaming-changes.server"
import { StreamingChangesPage } from "~/ui/streaming-changes/StreamingChangesPage"
import { buildMeta, ogImageUrl } from "~/utils/meta"

export { pageHeaders as headers } from "~/utils/headers"

export const loader = async () => {
	const data = await streamingChanges()
	return data ? json({ data }) : json({ data }, { headers: INCOMPLETE_PAGE_HEADERS })
}

export const meta: MetaFunction<typeof loader> = ({ data: loaded }) => {
	const data = loaded?.data
	return buildMeta({
		pageMeta: {
			title: data?.copy.title ?? "Streaming changes in the US | GoodWatch",
			description:
				data?.copy.description ??
				"What arrived on and left Netflix, Prime Video, Disney+ and the other big US streaming services this month, counted daily by GoodWatch.",
			url: CHANGES_URL,
			image: ogImageUrl(CHANGES_URL),
			alt: data?.copy.heading ?? "Streaming changes in the US",
		},
		breadcrumbs: [
			{ label: "Home", path: "/" },
			{ label: "Streaming changes", path: "/streaming-changes" },
		],
		structuredData: data ? [changesDataset(data)] : undefined,
	})
}

export default function StreamingChanges() {
	const { data } = useLoaderData<typeof loader>()
	return <StreamingChangesPage data={data} />
}

// A member's year on GoodWatch as story cards (#821). Opens on January 1 for the year before; the first open freezes it.
import { type LoaderFunctionArgs, type MetaFunction, json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { loadRecap } from "~/server/recap/recap.server"
import { RecapStory } from "~/ui/recap/RecapStory"
import { buildMeta } from "~/utils/meta"
export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request, params }: LoaderFunctionArgs) {
	const data = await loadRecap(request, params.handle ?? "", params.year ?? "")
	return json(data, { headers: { "Cache-Control": "private, no-store" } })
}

export const meta: MetaFunction<typeof loader> = ({ data }) =>
	data
		? (buildMeta({
				pageMeta: {
					title: `@${data.handle}'s ${data.year} on GoodWatch`,
					description: `@${data.handle}'s year on GoodWatch in ${data.cards.length} cards: titles, a top 5 and more.`,
					url: `https://goodwatch.app/u/${data.handle}/recap/${data.year}`,
					image: "",
					alt: `@${data.handle}'s top 5 of ${data.year}`,
				},
				robots: "noindex, follow",
			}) as ReturnType<MetaFunction>)
		: [{ title: "Recap not found · GoodWatch" }, { name: "robots", content: "noindex, nofollow" }]

export default function RecapPage() {
	const data = useLoaderData<typeof loader>()
	if (!data.cards.length)
		return (
			<div className="mx-auto max-w-xl px-4 py-24 text-center text-gray-300">
				<p className="text-2xl font-bold text-white">Nothing to tell for {data.year}</p>
				<p className="mt-2">
					{data.owner ? "You" : `@${data.handle}`} scored no titles that year on GoodWatch.
				</p>
			</div>
		)
	return (
		<div className="pb-10">
			<RecapStory {...data} />
			{data.preview && (
				<p className="mt-4 text-center text-sm text-gray-400 max-sm:hidden">
					Local preview: counted up to today and not stored. The recap opens on January 1.
				</p>
			)}
		</div>
	)
}

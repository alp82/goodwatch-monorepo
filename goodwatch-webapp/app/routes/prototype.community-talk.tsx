// PROTOTYPE - throwaway. How members talk about titles and episodes: reviews (the words on a rating), comments on
// a show, its episodes and share lists, reactions, spoiler covers, owner controls, the write-time check, reporting.
//   /prototype/community-talk?variant=apart|stream|quiet&people=0|1|3|30&seen=0|1
// Titles, posters and episode names are real and read only. Every member is invented, and nothing anyone writes
// here leaves the page: no follow, comment, reaction or report tables exist.
import { json } from "@remix-run/node"
import { type ShouldRevalidateFunction, useLoaderData, useSearchParams } from "@remix-run/react"
import { getEpisodeGrid } from "~/server/episode-grid.server"
import { getDisplayFields } from "~/server/title-cards.server"
import type { CardTitle } from "~/ui/share-card/model"
import { CROWDS, type Crowd, LIST_IDS, SHOW_ID } from "~/ui/prototype-community-talk/data"
import type { EpisodeLite, ProtoData } from "~/ui/prototype-community-talk/scenes"
import { TalkProvider } from "~/ui/prototype-community-talk/store"
import { Switcher } from "~/ui/prototype-community-talk/Switcher"
import { Apart, Quiet, Stream } from "~/ui/prototype-community-talk/variants"
import { titleKey } from "~/utils/title-key"

export async function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	const [displays, grid] = await Promise.all([
		getDisplayFields(LIST_IDS.map((id) => titleKey("show", id))),
		getEpisodeGrid({ showId: String(SHOW_ID) }).catch(() => null),
	])
	const show = displays.get(titleKey("show", SHOW_ID))
	if (!show) throw new Response("Severance is missing from the catalog read", { status: 503 })
	const list: CardTitle[] = LIST_IDS.flatMap((id) => {
		const d = displays.get(titleKey("show", id))
		if (!d) return []
		return [
			{
				key: `show:${id}`,
				type: d.media_type,
				title: d.title,
				year: d.release_year,
				poster: d.poster_path,
				backdrop: d.backdrop_path,
				genre: null,
				score: d.goodwatch_overall_score_normalized_percent,
			},
		]
	})
	const season = grid?.seasons.find((s) => s.number === 2) ?? grid?.seasons.at(-1)
	const episodes: EpisodeLite[] =
		season?.episodes
			.filter((e) => e.number > 0)
			.map((e) => ({ number: e.number, name: e.name, score: e.unrated ? null : e.score })) ?? []
	const data: ProtoData = {
		show,
		list,
		season: season?.number ?? 2,
		episodes: episodes.length
			? episodes
			: Array.from({ length: 10 }, (_, i) => ({
					number: i + 1,
					name: `Episode ${i + 1}`,
					score: null,
				})),
		talkEpisode: episodes.some((e) => e.number === 4) ? 4 : (episodes[0]?.number ?? 1),
	}
	return json({ data }, { headers: { "Cache-Control": "private, max-age=60" } })
}

export const meta = () => [
	{ title: "Comments and reviews prototype · GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]
export const shouldRevalidate: ShouldRevalidateFunction = () => false

const VARIANTS = {
	apart: "Reviews and comments apart",
	stream: "One conversation",
	quiet: "Folded into the page",
} as const
type VariantKey = keyof typeof VARIANTS

const MOTION = `
@keyframes ct-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
@keyframes ct-pop { from { opacity: 0; transform: scale(.8) } to { opacity: 1; transform: none } }
.ct-in { animation: ct-in .28s ease-out backwards }
.ct-pop { animation: ct-pop .18s ease-out backwards }
@media (prefers-reduced-motion: reduce) { .ct-in, .ct-pop { animation: none } }
`

export default function CommunityTalkPrototype() {
	const { data } = useLoaderData<typeof loader>() as unknown as { data: ProtoData }
	const [params] = useSearchParams()
	const v = params.get("variant") ?? "apart"
	const variant: VariantKey = v in VARIANTS ? (v as VariantKey) : "apart"
	const p = Number(params.get("people") ?? 3)
	const crowd: Crowd = (CROWDS as number[]).includes(p) ? (p as Crowd) : 3
	const seen = params.get("seen") === "1"
	const Layout = variant === "apart" ? Apart : variant === "stream" ? Stream : Quiet
	return (
		<div className="text-white">
			<style>{MOTION}</style>
			<TalkProvider key={crowd} crowd={crowd} seen={seen}>
				<Layout data={data} />
			</TalkProvider>
			<p className="mx-auto -mt-24 max-w-[88rem] px-4 pb-32 text-center text-xs text-gray-500 lg:px-8">
				Prototype. The members are invented and nothing you write here is saved.
			</p>
			<Switcher variants={VARIANTS} variant={variant} crowd={crowd} seen={seen} />
		</div>
	)
}

// Run by taste-render.test.ts through vite-node: renders the taste section and the dock the way the server does (a
// guest with nothing loved), and as they stand with one and with three loved titles, and prints the HTML.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToString } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import type { RollTitle } from "~/domain/start-roll/roll"
import { NO_TASTE, type TasteRead } from "~/domain/taste-read"
import { TasteDock } from "./TasteDock"
import { TasteSection } from "./TasteSection"
import type { Ranked } from "./ranked"
import type { RankedRecommendations } from "./useRecommendations"
import type { Taste } from "./useTaste"

const title = (id: number): RollTitle => ({
	media_type: id % 2 ? "movie" : "show",
	tmdb_id: id,
	title: `Title ${id}`,
	release_year: 2000 + id,
	poster_path: `/poster${id}.jpg`,
	score: 60 + id,
	href: `/${id % 2 ? "movie" : "show"}/${id}-title-${id}`,
})

const read: TasteRead = {
	traits: [
		{
			key: "dark",
			word: "dark",
			label: "Dark",
			hue: "hsl(230 60% 70%)",
			family: "tone",
			reach: 3,
			of: 3,
			titles: [],
			said: "all",
		},
		{
			key: "wit",
			word: "witty",
			label: "Witty",
			hue: "hsl(50 92% 66%)",
			family: "humour",
			reach: 2,
			of: 3,
			titles: [],
			said: "mostly",
		},
	],
	sentence: {
		text: "You go for dark stories, mostly witty.",
		parts: [
			{ text: "You go for " },
			{ text: "dark", trait: "dark" },
			{ text: " stories, mostly " },
			{ text: "witty", trait: "wit" },
			{ text: "." },
		],
	},
	state: "ready",
}

const ranked: Ranked = [11, 12, 13].map((id) => ({
	title: title(id),
	from: "movie:1",
	shared: [],
}))

const noop = () => {}
const recsOf = (list: Ranked): RankedRecommendations => ({
	ranked: list,
	loading: false,
	failed: false,
	retry: noop,
})

const render = (loved: RollTitle[], taste: Taste, recs: RankedRecommendations) =>
	renderToString(
		// The poster cards read the viewer's marks through React Query, which the root provides on the page.
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter>
				<TasteSection loved={loved} taste={taste} recs={recs} onRemove={noop} />
				<TasteDock loved={loved} taste={taste} recs={recs} onRemove={noop} />
			</MemoryRouter>
		</QueryClientProvider>,
	)

const said: Taste = { read, reading: false, failed: false }

console.log(
	`__TASTE_RENDER__${JSON.stringify({
		empty: render([], { read: NO_TASTE, reading: false, failed: false }, recsOf([])),
		one: render([title(1)], said, recsOf(ranked)),
		three: render([title(1), title(2), title(3)], said, recsOf(ranked)),
		failed: render([title(1)], said, { ...recsOf([]), failed: true }),
	})}`,
)

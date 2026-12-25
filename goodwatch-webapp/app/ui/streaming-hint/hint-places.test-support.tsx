// Run by hint-places.test.ts through vite-node: draws a streaming hint in the lists, the quick view and the row above
// Want to See, for a member with HBO Max, one with Netflix and a guest, and prints the HTML.
import { UNSAFE_RemixContext } from "@remix-run/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { type ReactNode, useContext } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createMemoryRouter, RouterProvider } from "react-router-dom"
import type { StreamingHint } from "~/domain/streaming-hint"
import { getQueryKeyUserSettings } from "~/routes/api.user-settings.get"
import type { MyShows, MyShowsStart } from "~/server/my-shows.server"
import type { TitleCard } from "~/server/title-cards.server"
import { RowLogos } from "~/ui/list-row/RowScores"
import { MyShowsPage } from "~/ui/my-shows/MyShowsPage"
import { YourServiceLogos } from "~/ui/poster-card/services"
import { FrameContext } from "~/ui/quick-view/QuickView"
import { QuickViewCard } from "~/ui/quick-view/QuickViewCard"
import { YourServices } from "~/ui/share-lists/YourServices"
import { PremiereRow } from "~/ui/want-to-see/PremiereRow"
import { AuthContext } from "~/utils/auth"

const OUT = Date.UTC(2026, 11, 1)
const LATER = Date.UTC(2099, 11, 25)
const NETFLIX = { id: 8, name: "Netflix", logo_path: "/n" }
const hint = (from: number): StreamingHint => ({
	service: {
		id: 1899,
		ids: [384, 1899],
		name: "HBO Max",
		logo: "/h",
		site: "https://www.hbomax.com",
	},
	type: "flatrate",
	from,
})

const user = { id: "fixture", aud: "", app_metadata: {}, user_metadata: {}, created_at: "" }
function Viewer({ client, children }: { client: QueryClient | null; children: ReactNode }) {
	const auth = useContext(AuthContext)
	return (
		<AuthContext.Provider
			value={{ ...auth, user: client ? (user as never) : null, loading: false }}
		>
			<QueryClientProvider client={client ?? guest}>{children}</QueryClientProvider>
		</AuthContext.Provider>
	)
}
const guest = new QueryClient()
function memberWith(services: string) {
	const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
	client.setQueryData(getQueryKeyUserSettings(user.id), { streaming_providers_default: services })
	return client
}
const remix = {
	manifest: { routes: {}, entry: { imports: [], module: "" }, url: "", version: "" },
	routeModules: {},
	future: {},
} as never
const draw = (node: ReactNode, services: string | null = "8,1899") =>
	renderToStaticMarkup(
		<UNSAFE_RemixContext.Provider value={remix}>
			<Viewer client={services === null ? null : memberWith(services)}>
				<RouterProvider
					router={createMemoryRouter([{ id: "root", path: "*", element: node }], {
						initialEntries: ["/watch"],
					})}
				/>
			</Viewer>
		</UNSAFE_RemixContext.Provider>,
	)

const poster = (offers: (typeof NETFLIX)[], from = OUT) => (
	<YourServiceLogos offers={offers} hint={hint(from)} />
)
const own = (from: number) => ({ id: 1899, name: "HBO Max", logoPath: "/h", hint: hint(from) })
const card = (tmdb_id: number, title: string, from: number) =>
	({
		key: tmdb_id,
		media_type: "show",
		tmdb_id,
		title,
		streaming_hint: hint(from),
	}) as TitleCard
const quick = (services: (typeof NETFLIX)[] | null, from = OUT) => (
	<FrameContext.Provider value={{ form: "card", steps: null, close: () => {} }}>
		<QuickViewCard
			title={
				{
					media: { mediaType: "show", details: { tmdb_id: 1, title: "Harry Potter" } },
					href: "/show/1",
					meta: "2026",
					poster: null,
					goodwatch: null,
					match: null,
					services,
					hint: hint(from),
				} as never
			}
		/>
	</FrameContext.Provider>
)
const start = (from: number): MyShowsStart => ({
	id: 1,
	title: "Harry Potter",
	poster_path: null,
	backdrop_path: null,
	goodwatch: null,
	match: 91,
	seasons: 1,
	episodes: 8,
	episodeMinutes: 55,
	running: true,
	service: null,
	hint: hint(from),
})
const upNext = (from: number) => (
	<MyShowsPage
		data={
			{
				continue: [],
				start: [start(from)],
				pickUp: [],
				waiting: [],
				onHold: [],
				dropped: [],
				total: 1,
			} as unknown as MyShows
		}
		now={Date.UTC(2026, 11, 26)}
		services={{ "show-1": [own(from)] }}
	/>
)

console.log(
	`__HINT_PLACES__${JSON.stringify({
		poster: {
			out: draw(poster([])),
			before: draw(poster([], LATER)),
			anotherService: draw(poster([{ ...NETFLIX, id: 337 }])),
			ownOffer: draw(poster([NETFLIX])),
			notTheirs: draw(poster([]), "8"),
			guest: draw(poster([]), null),
		},
		row: draw(<RowLogos services={[own(OUT)]} />),
		shareList: {
			out: draw(<YourServices services={[own(OUT)]} />),
			before: draw(<YourServices services={[own(LATER)]} />),
			offer: draw(<YourServices services={[{ ...own(OUT), hint: undefined }]} />),
			none: draw(<YourServices services={[]} />),
		},
		quick: {
			out: draw(quick([])),
			before: draw(quick([], LATER)),
			ownOffer: draw(quick([NETFLIX])),
			notTheirs: draw(quick([]), "8"),
			loading: draw(quick(null)),
		},
		upNext: { out: draw(upNext(OUT)), before: draw(upNext(LATER)) },
		want: {
			none: draw(<PremiereRow cards={[]} />),
			one: draw(<PremiereRow cards={[card(1, "Harry Potter", OUT)]} />),
			before: draw(<PremiereRow cards={[card(1, "Harry Potter", LATER)]} />),
			three: draw(
				<PremiereRow
					cards={[
						card(1, "Harry Potter", OUT),
						card(2, "Lanterns", OUT),
						card(3, "Dune: Prophecy", LATER),
					]}
				/>,
			),
		},
	})}`,
)

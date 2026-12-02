// The start page (docs/implementation/start-page-redesign.md): a search-first page over a painted room, the search
// over the room's window and a ledge on its floor that grows into the card. A guest's ledge offers Surprise me; a
// member's opens "this or that" from their own lists. The old TV
// living room's code stays in app/ui/living-room/ and app/server/living-room/ for a later easter egg; this page
// doesn't load it, and `?tv=` is ignored.
//
// The page is complete in the server's HTML (the H1, the room's painting) and its scripts start after it has painted
// (utils/start-after-paint.ts). Searches run in the browser only, never from the loader.
import type { LinksFunction, MetaFunction } from "@remix-run/node"
import {
	type ShouldRevalidateFunction,
	useLoaderData,
	useSearchParams,
} from "@remix-run/react"
import { type ComponentProps, useMemo } from "react"
// PROTOTYPE (start page, round 1) - throwaway, never merge: the variants and their switcher (prototype/start/).
import { PrototypeSwitcher } from "~/prototype/start/kit/PrototypeSwitcher"
import { ProtoStateProvider } from "~/prototype/start/kit/proto-state"
import { LIVE, resolveVariant } from "~/prototype/start/kit/registry"
import type { startPageLoader } from "~/server/start-page/loader.server"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { StartLedge, useCardOpen, useLamp } from "~/ui/start/ledge/StartLedge"
import { guestLedge } from "~/ui/start/ledge/ledge-models"
import { RoomGrade } from "~/ui/start/lighting/RoomGrade"
import { roomGrade } from "~/ui/start/lighting/grades"
import { MemberStart } from "~/ui/start/member/MemberStart"
import { StartMoodPicker } from "~/ui/start/moods/StartMoodPicker"
import { OpeningBoot, OpeningCover } from "~/ui/start/opening/OpeningBoot"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { startRoomPreloads } from "~/ui/start/room/room-pictures"
import { StartSearchBar } from "~/ui/start/search/StartSearchBar"
import { useStartSearch } from "~/ui/start/search/useStartSearch"
import { SpotlightCard, surpriseMood } from "~/ui/start/spotlight/SpotlightCard"
import { useLovedThree } from "~/ui/start/spotlight/useLovedThree"
import { StartStage } from "~/ui/start/stage/StartStage"
import { guestNight } from "~/ui/start/stage/room-steps"
import { hasQuery, startView } from "~/ui/start/stage/start-query"
import { QUERY_PARAMS } from "~/ui/start/stage/start-query-url"
import { useStartQuery } from "~/ui/start/stage/useStartQuery"
import { START_SHEETS } from "~/ui/start/start-sheets"
import { assetBase, assetUrl } from "~/utils/asset-url"
import { buildMeta, ogImageUrl } from "~/utils/meta"
import { START_AFTER_PAINT } from "~/utils/start-after-paint"

export { startPageLoader as loader } from "~/server/start-page/loader.server"
export { pageHeaders as headers } from "~/utils/headers"
// The page paints from the server's HTML alone; its scripts start after that (utils/start-after-paint.ts).
export const handle = START_AFTER_PAINT

export const links: LinksFunction = () => [
	...startRoomPreloads(),
	// Without credentials on the static hostname, like the site's style sheet in root.tsx: the 103 Early Hints response
	// preloads them in that mode (server/early-hints.ts), and Chrome preloads a file of another host in no other.
	...START_SHEETS.map((sheet) => ({
		rel: "stylesheet",
		href: assetUrl(sheet),
		...(assetBase() ? { crossOrigin: "anonymous" as const } : {}),
	})),
	{ rel: "preconnect", href: "https://image.tmdb.org" },
]

const HOME_URL = "https://goodwatch.app/"
const HOME_TITLE = "GoodWatch - Find movies and TV shows to watch"
const HOME_DESCRIPTION =
	"Find your next movie or TV show by mood and taste. Compare IMDb, Letterboxd, Rotten Tomatoes and Metacritic scores, explore titles, and check where they stream."

// Campaign parameters (and the old TV's `?tv=`) are views of the same page, not separate search results.
// This metadata is shared by guests and members, on every device.
export const meta: MetaFunction = () => [
	...buildMeta({
		pageMeta: {
			title: HOME_TITLE,
			description: HOME_DESCRIPTION,
			url: HOME_URL,
			image: ogImageUrl(HOME_URL),
			alt: "GoodWatch - find your next movie or TV show",
		},
	}).filter((tag) => !("script:ld+json" in tag)),
	{
		"script:ld+json": {
			"@context": "https://schema.org",
			"@graph": [
				{
					"@type": "Organization",
					"@id": `${HOME_URL}#organization`,
					name: "GoodWatch",
					url: HOME_URL,
					logo: `${HOME_URL}android-chrome-512x512.png`,
				},
				{
					"@type": "WebSite",
					"@id": `${HOME_URL}#website`,
					name: "GoodWatch",
					url: HOME_URL,
					description: HOME_DESCRIPTION,
					inLanguage: "en",
					publisher: { "@id": `${HOME_URL}#organization` },
				},
				{
					"@type": "WebPage",
					"@id": `${HOME_URL}#webpage`,
					name: HOME_TITLE,
					url: HOME_URL,
					description: HOME_DESCRIPTION,
					inLanguage: "en",
					isPartOf: { "@id": `${HOME_URL}#website` },
					about: { "@id": `${HOME_URL}#organization` },
				},
			],
		},
	},
]

/** The query's parameters: only the page's own state reads them, so changing them doesn't read the page again. */
const STATE_PARAMS = new Set<string>(QUERY_PARAMS)

const withoutState = (url: URL) => {
	const params = new URLSearchParams(url.search)
	for (const name of STATE_PARAMS) params.delete(name)
	params.sort()
	return `${url.pathname}?${params}`
}

export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentUrl,
	nextUrl,
	formMethod,
	defaultShouldRevalidate,
}) =>
	!formMethod &&
	currentUrl.search !== nextUrl.search &&
	withoutState(currentUrl) === withoutState(nextUrl)
		? false
		: defaultShouldRevalidate

/**
 * PROTOTYPE: `/?variant=a…e` (or z, the kit's check) renders that variant with the loader's sparks; `?variant=live`
 * is today's page; no `variant` is the first registered variant. The switcher floats over all of them.
 */
export default function Index() {
	const data = useLoaderData<typeof startPageLoader>()
	const [params] = useSearchParams()
	const chosen = resolveVariant(params.get("variant"))
	const later = useMemo(
		() => ({
			forYou: "forYouLater" in data ? data.forYouLater : undefined,
			hot: "hotLater" in data ? data.hotLater : undefined,
		}),
		[data],
	)
	// Until the loader's data for a variant is there (coming from today's page), today's page stays.
	const sparks = chosen === LIVE ? undefined : data.sparks
	const seed = data.seed ?? ""
	let page = <LiveStart />
	if (chosen !== LIVE && sparks) {
		const shared = { sparks, seed, titles: data.titles, browse: data.browse }
		page = data.member ? (
			<chosen.Member key={chosen.key} {...shared} start={data.start} later={later} />
		) : (
			<chosen.Guest key={chosen.key} {...shared} />
		)
	}
	return (
		<ProtoStateProvider>
			{page}
			<PrototypeSwitcher
				current={chosen === LIVE ? LIVE : chosen.key}
				member={data.member}
				seed={chosen === LIVE ? undefined : seed}
			/>
		</ProtoStateProvider>
	)
}

/** Today's page, as on main. */
function LiveStart() {
	const data = useLoaderData<typeof startPageLoader>()
	if (!data.member)
		return <GuestStart titles={data.titles} browse={data.browse} />
	// A member's own rows come first, then Where to start and How it works.
	return (
		<>
			<MemberStart
				shelf={data.titles}
				data={data.start}
				later={{
					forYou: "forYouLater" in data ? data.forYouLater : undefined,
					hot: "hotLater" in data ? data.hotLater : undefined,
				}}
			/>
			<StartBrowse data={data.browse} />
			<HowItWorksCorner />
		</>
	)
}

/**
 * A guest's start: the search waits over the room's window, the ledge on its floor offers Surprise me. Asking (Enter,
 * Search, a preset, a mood pick's Done, leaving the field with a search on, or the ledge) lifts the search and grows
 * the card up from the ledge. The room loads dim, its lamp comes on, and it lights up as the guest goes along
 * (stage/room-steps.ts). While titles are on show, the shelf shows them.
 */
function GuestStart({
	titles,
	browse,
}: {
	titles: StartTitle[]
	browse: ComponentProps<typeof StartBrowse>["data"]
}) {
	const loved = useLovedThree()
	const start = useStartQuery({ onChoice: loved.onChoice })
	const results = useStartSearch(start.query)
	// A link with a query opens as asked.
	const card = useCardOpen(hasQuery(start.query))
	const lamp = useLamp()
	const view = startView(
		start.query,
		results,
		loved.done ? loved.loved.length : Math.min(loved.loved.length, 2),
	)
	const picks = loved.picks?.status === "ready" ? loved.picks.pick : null
	const shown = view === "results" ? results.cards : null
	const shelf = useMemo<readonly ShelfTitle[]>(() => {
		if (picks?.top) return [picks.top, ...picks.more]
		return shown?.length ? shown : titles
	}, [picks, shown, titles])
	const surprise = () => {
		start.clearSearch()
		start.setPicks([surpriseMood(start.query.picks)])
		card.show()
	}
	return (
		<>
			<StartStage
				shelf={shelf}
				night={guestNight({
					lamp,
					open: card.open,
					picksShown: !!picks,
					loved: loved.loved.length,
					moods: start.query.picks.length > 0,
				})}
				open={card.open}
				search={
					<StartSearchBar
						query={start.query}
						results={results}
						searchRevision={start.searchRevision}
						search={start.search}
						clearSearch={start.clearSearch}
						onAsk={card.show}
					/>
				}
				moods={
					<StartMoodPicker
						query={start.query}
						results={results}
						scope={results.scope}
						setPicks={start.setPicks}
						clearPicks={start.clearPicks}
						member={false}
						onDone={card.show}
					/>
				}
				card={
					<StartLedge
						open={card.open}
						ledge={guestLedge({
							query: start.query,
							results,
							view,
							loved: loved.loved,
							pick: picks ? { top: picks.top, more: picks.more } : null,
							fan: titles,
						})}
						onOpen={card.show}
						onSurprise={surprise}
					>
						<SpotlightCard
							start={start}
							results={results}
							view={view}
							loved={loved}
							fan={titles}
						/>
					</StartLedge>
				}
				grade={<RoomGrade grade={roomGrade(start.query, results)} />}
				// A guest's opening plays once a session; a member's page has none of it.
				opening={<OpeningBoot />}
			/>
			<OpeningCover />
			<HowItWorksCorner />
			<StartBrowse data={browse} />
		</>
	)
}

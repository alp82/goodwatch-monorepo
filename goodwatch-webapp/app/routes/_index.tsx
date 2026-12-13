// The start page (docs/implementation/start-page-redesign.md): one roll in a painted room. The roll's two or three
// tags are the headline, the dice rolls another, and its titles stand right under it. A guest taps the titles they
// loved and the page reads their taste and recommends from it; a member has their own lists as tabs, and the dice
// shuffles the one that is open. There is no search field here: the site header's is the only one.
//
// The page is complete in the server's HTML (the H1, the room's painting, the first roll with its posters as real
// links) and its scripts start after it has painted (utils/start-after-paint.ts). A guest's HTML is stored and shared
// (server/start-page/loader.server.ts): it holds the same first roll for everyone of a cache period, and the browser
// rolls on from there (ui/start/roll/useRoll.ts).
import type { LinksFunction, MetaFunction } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useMemo } from "react"
import type { startPageLoader } from "~/server/start-page/loader.server"
import { DISCORD_URL, GITHUB_URL } from "~/ui/footer/links"
import { GuestStart } from "~/ui/start/guest/GuestStart"
import { MemberStart } from "~/ui/start/member/MemberStart"
import { startRoomPreloads } from "~/ui/start/room/room-pictures"
import { START_SHEETS } from "~/ui/start/start-sheets"
import { organizationContact } from "~/ui/support/public-contact"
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
const HOME_TITLE = "GoodWatch | Personalized movie and TV discovery"
const HOME_DESCRIPTION =
	"Find your next movie or TV show by mood and taste. Compare IMDb, Letterboxd, Rotten Tomatoes and Metacritic scores, explore titles, and check where they stream."

const PRODUCT_TERMS = ["movie recommendations", "streaming availability", "TV show ratings"]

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
					description: "GoodWatch is a movie and TV discovery platform.",
					sameAs: [
						GITHUB_URL,
						DISCORD_URL,
						"https://registry.modelcontextprotocol.io/v0.1/servers?search=app.goodwatch/mcp",
					],
					knowsAbout: PRODUCT_TERMS,
					...organizationContact,
				},
				{
					"@type": "WebSite",
					"@id": `${HOME_URL}#website`,
					name: "GoodWatch",
					url: HOME_URL,
					description: HOME_DESCRIPTION,
					inLanguage: "en",
					keywords: PRODUCT_TERMS,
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

/** A page whose data came without a deal (the loader of a build before this one): the browser asks for one. */
const NO_ROLLS: never[] = []

export default function Index() {
	const data = useLoaderData<typeof startPageLoader>()
	const later = useMemo(
		() => ({
			forYou: "forYouLater" in data ? data.forYouLater : undefined,
			popular: "popularLater" in data ? data.popularLater : undefined,
		}),
		[data],
	)
	if (!data.member)
		return <GuestStart rolls={data.rolls ?? NO_ROLLS} titles={data.titles} browse={data.browse} />
	return (
		<MemberStart
			rolls={data.rolls ?? NO_ROLLS}
			titles={data.titles}
			data={data.start}
			later={later}
			browse={data.browse}
		/>
	)
}

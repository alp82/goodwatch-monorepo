// Run by start-render.test.ts through vite-node: renders a guest's and a member's start page the way the server does,
// and prints the HTML.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToString } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import type { Roll, RollTitle } from "~/domain/start-roll/roll"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import { EMPTY_BROWSE } from "./browse/browse-data"
import { GuestStart } from "./guest/GuestStart"
import { MembersThisWeek } from "./member/MembersThisWeek"
import { MemberStart } from "./member/MemberStart"
import type { MemberStartData, MemberStartLater } from "./member/member-data"
import { FULL, MEMBERS } from "./member/member-fixtures.test-support"

const popular: StartTitle[] = Array.from({ length: 16 }, (_, i) => ({
	media_type: i % 2 ? "show" : "movie",
	tmdb_id: 900 + i,
	title: `Popular ${i + 1}`,
	release_year: 2000 + i,
	poster_path: `/popular${i}.jpg`,
	goodwatch_overall_score_normalized_percent: 70 + i,
}))

const titles = (from: number): RollTitle[] =>
	Array.from({ length: 18 }, (_, i) => ({
		media_type: "movie",
		tmdb_id: from + i,
		title: `Roll title ${from + i}`,
		release_year: 1990 + i,
		poster_path: `/roll${from + i}.jpg`,
		score: 60 + i,
		href: `/movie/${from + i}-roll-title-${from + i}`,
	}))

const DARK_COMEDY: Roll = {
	id: "movies.mood-dark.genre-comedy",
	media: "movie",
	label: "Dark comedies",
	tags: [
		{
			kind: "mood",
			key: "dark",
			name: "Dark",
			hue: "#6d5bd0",
			description: "Bleak, and proud of it.",
		},
		{ kind: "genre", key: "comedy", name: "Comedy", hue: null, description: null },
	],
	hue: "#6d5bd0",
	href: "/movies/moods/dark/comedy",
	titles: titles(1000),
}
const NEXT: Roll = {
	id: "shows.mood-cozy.trope-found-family.country-japan",
	media: "show",
	label: "Cozy Japanese shows with a found family",
	tags: [
		{ kind: "mood", key: "cozy", name: "Cozy", hue: "#fb923c", description: null },
		{ kind: "trope", key: "found-family", name: "Found Family", hue: "#38bdf8", description: null },
		{ kind: "place", key: "japan", name: "Japan", hue: null, description: null },
	],
	hue: "#fb923c",
	href: "/shows/moods/cozy?with=trope%3Afound-family",
	titles: [],
}
const OWN: Roll = {
	...NEXT,
	id: "movies.mood-cozy.theme-family.style-animated",
	label: "Warm, hopeful stories",
	titles: titles(2000),
	personal: true,
	because: "Because you love warm, hopeful stories",
}

const page = (node: React.ReactNode) =>
	renderToString(
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter>{node}</MemoryRouter>
		</QueryClientProvider>,
	)

const member = (
	data: MemberStartData,
	later?: MemberStartLater,
	rolls: Roll[] = [OWN, DARK_COMEDY, NEXT],
) =>
	page(
		<MemberStart rolls={rolls} titles={popular} data={data} later={later} browse={EMPTY_BROWSE} />,
	)

console.log(
	`__START_RENDER__${JSON.stringify({
		emptyActivity: page(<MembersThisWeek data={{ now: 0, rows: [] }} />),
		activity: page(
			<MembersThisWeek
				data={{
					now: 60000,
					rows: [
						{
							handle: "ana",
							avatar: null,
							at: 0,
							kind: "rated",
							title: "Dune",
							score: 8,
							color: undefined,
							scope: "following",
							href: "/movie/1-dune",
						},
					],
				}}
			/>,
		),
		guest: page(<GuestStart rolls={[DARK_COMEDY, NEXT]} titles={popular} browse={EMPTY_BROWSE} />),
		// The server's pool is still warming: no roll yet.
		warming: page(<GuestStart rolls={[]} titles={popular} browse={EMPTY_BROWSE} />),
		members: Object.fromEntries(
			Object.entries(MEMBERS).map(([name, data]) => [name, member(data)]),
		),
		// For you and Popular now still on their way, as the server sends a full member's page.
		later: (() => {
			const { forYou: _f, popular: _p, ...data } = FULL
			const never = new Promise<never>(() => {})
			return member(data, { forYou: never, popular: never })
		})(),
		plain: member(FULL, undefined, [DARK_COMEDY, NEXT]),
	})}`,
)

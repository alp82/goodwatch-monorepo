import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

async function fixture() {
	const stubs: Record<string, string> = {
		"@remix-run/react": "export const Link=({children,to})=><a href={to}>{children}</a>",
		"~/ui/community/FollowButton": "export const FollowButton=()=>null,FollowsYouTag=()=>null",
		"~/ui/profile/MatchBasis": "export const MatchBasis=()=> <span>Basis</span>",
		"~/ui/MovieTvCard": "export const MovieTvCard=()=>null",
		"~/ui/poster-card/OwnerScore": "export const OwnerScore=()=>null",
		"~/ui/poster-card/marks": "export const scores={},usePosterScores=()=>scores",
		"~/ui/profile/parts":
			'export const ProfilePoster=({title})=><a href={title.href}>{title.title} {title.year}</a>,TILE=""',
		"~/ui/profile/taste/parts": "export const Pills=()=>null",
		"~/ui/profile/match": "export const matchColor=()=>null",
		"~/telemetry/product-analytics": "export const captureProductEvent=()=>{}",
		"~/ui/TmdbImage": "export const TmdbImage=()=>null",
	}
	const result = await build({
		stdin: {
			contents:
				'export {scores} from "~/ui/poster-card/marks"; export {TasteMatches} from "./app/ui/taste/portrait/TasteMatches"; export {SimilarTasteCard} from "./app/ui/taste/portrait/SimilarTaste"',
			resolveDir: process.cwd(),
		},
		alias: { "~": path.resolve("app") },
		bundle: true,
		platform: "node",
		format: "esm",
		jsx: "automatic",
		write: false,
		plugins: [
			{
				name: "fixture",
				setup(b) {
					b.onResolve({ filter: /^react(\/jsx-runtime)?$/ }, ({ path }) => ({
						path: import.meta.resolve(path),
						external: true,
					}))
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "test" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({
						contents: stubs[path],
						loader: "tsx",
					}))
				},
			},
		],
	})
	return import(
		"data:text/javascript;base64," +
			Buffer.from(result.outputFiles[0].text).toString("base64") +
			"#" +
			Math.random()
	)
}
const match = {
	handle: "sam",
	avatar: { color: "amber", url: null },
	tier: "Taste twins",
	shared: 34,
	percent: 98,
	gap: 0.89,
	both: [],
	picks: [
		{
			mediaType: "movie",
			tmdbId: 42,
			title: "Arrival",
			year: 2016,
			href: "/movie/42-arrival",
			score: 10,
		},
	],
}
test("a poster score updates unrated picks on Taste and Find without confusing movie and show IDs", async () => {
	const { TasteMatches, SimilarTasteCard, scores } = await fixture()
	const render = (tier: string) =>
		renderToStaticMarkup(createElement(TasteMatches, { matches: [{ ...match, tier }] }))
	const find = () => renderToStaticMarkup(createElement(SimilarTasteCard, { match }))
	scores["show-42"] = { score: 8 }
	const tiers = ["Taste twins", "Like-minded", "Common ground"]
	for (const tier of tiers) assert.match(render(tier), /Unrated by you/)
	assert.match(find(), /haven’t rated/)
	scores["movie-42"] = { score: 9 }
	for (const tier of tiers) assert.doesNotMatch(render(tier), /Unrated by you/)
	assert.doesNotMatch(find(), /haven’t rated/)
})

test("previews show the match basis and a linked handle even without twins", async () => {
	const { TasteMatches } = await fixture()
	const html = renderToStaticMarkup(
		createElement(TasteMatches, { matches: [{ ...match, tier: "Like-minded" }] }),
	)
	assert.match(html, /Basis/)
	assert.match(html, /<a href="\/u\/sam">@sam<\/a>/)
	assert.match(html, /aria-label="Preview @sam, 34 in common"/)
	assert.doesNotMatch(html, /Taste twins have/)
})

test("every twin has a whole-row selection button separate from profile and title links", async () => {
	const { TasteMatches } = await fixture()
	const html = renderToStaticMarkup(
		createElement(TasteMatches, { matches: [match, { ...match, handle: "alex" }] }),
	)
	for (const handle of ["sam", "alex"]) {
		assert.match(html, new RegExp('<button[^>]*aria-label="Select @' + handle + '"[^>]*></button>'))
		assert.ok(html.includes('href="/u/' + handle + '"'))
	}
	assert.match(html, /href="\/movie\/42-arrival"/)
})

test("the linked hero poster alone supplies the title and year", async () => {
	const { TasteMatches } = await fixture()
	const html = renderToStaticMarkup(createElement(TasteMatches, { matches: [match] }))
	assert.match(html, /<a href="\/movie\/42-arrival">Arrival 2016<\/a>/)
	assert.equal(html.match(/Arrival/g)?.length, 1)
	assert.equal(html.match(/2016/g)?.length, 1)
	assert.match(html, /Their pick · Unrated by you/)
})

test("Find uses the unrated pick for the poster only when there are no shared favorites", async () => {
	const { SimilarTasteCard, scores } = await fixture()
	const render = (both: typeof match.picks) =>
		renderToStaticMarkup(createElement(SimilarTasteCard, { match: { ...match, both } }))
	assert.match(render([]), /Arrival 2016/)
	const shared = { ...match.picks[0], title: "Dune", tmdbId: 7, href: "/movie/7-dune", year: 2021 }
	assert.match(render([shared]), /Dune 2021/)
	assert.doesNotMatch(render([shared]), /Arrival 2016/)
	scores["movie-42"] = { score: 9 }
	assert.doesNotMatch(render([]), /Arrival/)
})

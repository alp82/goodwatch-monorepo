import assert from "node:assert/strict"
import { test } from "node:test"
import { stubModules } from "./rating-onboarding.test-support.ts"

stubModules({
	"@tanstack/react-query": "export const useQuery = options => options",
	"~/utils/locale": 'export default () => ({locale: {language: "en"}})',
	"~/server/discover-results.server": `export class SnapshotNotLoaded extends Error {};
		export const forYouFromParams = () => false;
		export const discoverFilterDefaults = () => ({onMyServices: false, notSeenYet: false});
		export const getDiscoverResults = async (ctx, input) => ({input, guest: ctx.guest});`,
	"~/server/media-payload.server": "export const presentCatalogLoader = load => load",
	"~/server/want-to-see-list.server": `export const isWantList = params => params.get("list") === "want";
		export const wantToSeeList = async (ctx, params, sort) => ({ranked: [40, 20], sort: sort === "waiting" ? "relevance" : sort});`,
	"~/server/viewer.server":
		"export const getViewerContext = async (request, guest) => ({guest: guest ?? null})",
})
const { loader, action, useDiscoverResults } = await import("../routes/api.discover_.results.ts")
const args = (request: Request) => ({ request, params: {}, context: {} })

test("GET and guest POST opt into exact comma-list count groups, including combinations", async () => {
	for (const counts of [
		null,
		"taste",
		"scores",
		"budget",
		"shows",
		"released",
		"length",
		"origin",
		"taste,budget,shows,popularity,released,length,origin,scores",
		"tastes,budgets,show,unreleased,lengthy,origins,score",
	]) {
		for (const method of ["GET", "POST"]) {
			const url = new URL("https://goodwatch.test/api/discover/results")
			if (counts !== null) url.searchParams.set("counts", counts)
			const request = new Request(
				url,
				method === "POST" ? { method, body: JSON.stringify({ guest: { interactions: [] } }) } : {},
			)
			const response = await (method === "POST" ? action : loader)(args(request))
			assert.equal(response.status, 200)
			const { input } = JSON.parse(await response.text())
			for (const [group, flag] of [
				["popularity", "popularityCounts"],
				["taste", "tasteCounts"],
				["budget", "budgetCounts"],
				["shows", "showsCounts"],
				["released", "releasedCounts"],
				["length", "lengthCounts"],
				["origin", "originCounts"],
				["scores", "scoresCounts"],
			])
				assert.equal(Boolean(input[flag]), counts?.split(",").includes(group) ?? false)
		}
	}
})

test("list=want ranks the member's own list, in its own order unless a sort is asked for", async () => {
	const inputOf = async (query: string) => {
		const response = await loader(
			args(new Request(`https://goodwatch.test/api/discover/results?${query}`)),
		)
		return JSON.parse(await response.text()).input
	}
	for (const [query, sort] of [
		["list=want", "relevance"],
		["list=want&sort=waiting", "relevance"],
		["list=want&sort=top", "top"],
	]) {
		const input = await inputOf(query)
		assert.deepEqual([input.list, input.ranked, input.sort], [true, [40, 20], sort], query)
	}
	const plain = await inputOf("sort=waiting&from=38")
	assert.deepEqual([plain.list, plain.ranked, plain.sort], [false, undefined, "popular"])
	assert.equal(plain.from, undefined)
	assert.equal((await inputOf("list=want&page=2&from=38")).from, 38)
	assert.equal((await inputOf("list=want&page=2&from=-4")).from, 0)
	assert.equal((await inputOf("list=want")).from, undefined)
})

test("member and guest results fetches consume the query abort signal", async () => {
	const original = globalThis.fetch
	try {
		for (const guest of [null, { interactions: [] }]) {
			const controller = new AbortController()
			globalThis.fetch = async (_url, init) => {
				assert.equal(init?.signal, controller.signal)
				assert.equal(init?.method ?? "GET", guest ? "POST" : "GET")
				if (guest) assert.deepEqual(JSON.parse(String(init?.body)), { guest })
				return new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => reject(controller.signal.reason), {
						once: true,
					})
				})
			}
			// The query stub exposes options without mounting React or accessing services.
			const options = useDiscoverResults({ query: "", guest }) as unknown as {
				queryFn: (ctx: { signal: AbortSignal }) => Promise<unknown>
			}
			const pending = options.queryFn({ signal: controller.signal })
			controller.abort()
			await assert.rejects(pending, { name: "AbortError" })
		}
	} finally {
		globalThis.fetch = original
	}
})

test("a search's read preferences and scope reach the results; junk preferences and a browse scope don't", async () => {
	const url = new URL("https://goodwatch.test/api/discover/results")
	url.searchParams.set("ranked", "1000000000001,1000000000002")
	url.searchParams.set("prefer", "moods:funny,themes:history,type:movie")
	url.searchParams.set("scope", "1")
	const response = await loader(args(new Request(url)))
	const { input } = JSON.parse(await response.text())
	assert.deepEqual(input.preferences, {
		list: [
			{ group: "moods", value: "funny" },
			{ group: "themes", value: "history" },
		],
		identities: [],
	})
	assert.equal(input.scope, true)

	const browse = new URL("https://goodwatch.test/api/discover/results?prefer=moods:funny&scope=1")
	const plain = JSON.parse(await (await loader(args(new Request(browse)))).text()).input
	assert.equal(plain.scope, false)
})

test("showing Not interested is opt-in for search results", async () => {
	for (const value of ["", "0", "1"]) {
		const url = new URL("https://goodwatch.test/api/discover/results")
		if (value) url.searchParams.set("showNotInterested", value)
		const response = await loader(args(new Request(url)))
		const { input } = JSON.parse(await response.text())
		assert.equal(input.showNotInterested, value === "1")
	}
})

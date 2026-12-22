// The Want to See page's list: the member's own order, its two extra sorts and its search by name.
import assert from "node:assert/strict"
import { test } from "node:test"
import { titleKey } from "../utils/title-key.ts"
import { stubModules } from "./rating-onboarding.test-support.ts"

stubModules({
	"~/server/my-library.server": `
		const names = new Map([["movie-1", "The Matrix"], ["movie-2", "Amélie"], ["show-3", "Zoo"]]);
		export const titlesOf = async (keys) => new Map(keys.filter(k => names.has(k)).map(k => [k, names.get(k)]));`,
})
const { isWantList, wantToSeeList } = await import("./want-to-see-list.server.ts")

const MATRIX = titleKey("movie", 1)
const AMELIE = titleKey("movie", 2)
const ZOO = titleKey("show", 3)
const ctx = {
	wishlist: new Map([
		[AMELIE, new Date("2026-02-01")],
		[ZOO, new Date("2026-03-01")],
		[MATRIX, new Date("2026-01-01")],
	]),
} as never
const list = (query: string, sort: Parameters<typeof wantToSeeList>[2]) =>
	wantToSeeList(ctx, new URLSearchParams(query), sort)

test("movies and shows together, last added first; the filter's own sorts pass through", async () => {
	assert.deepEqual(await list("", "relevance"), {
		ranked: [ZOO, AMELIE, MATRIX],
		sort: "relevance",
	})
	assert.deepEqual(await list("", "top"), { ranked: [ZOO, AMELIE, MATRIX], sort: "top" })
})

test("Waiting longest and A to Z are the list's order, so the filter keeps it", async () => {
	assert.deepEqual(await list("", "waiting"), { ranked: [MATRIX, AMELIE, ZOO], sort: "relevance" })
	// "The" doesn't count.
	assert.deepEqual(await list("", "title"), { ranked: [AMELIE, MATRIX, ZOO], sort: "relevance" })
})

test("find matches part of the name, without accents or case", async () => {
	assert.deepEqual((await list("find=AMEL", "relevance")).ranked, [AMELIE])
	assert.deepEqual((await list("find=o", "waiting")).ranked, [ZOO])
	assert.deepEqual((await list("find=nothing", "relevance")).ranked, [])
})

test("only list=want asks for the list", () => {
	assert.equal(isWantList(new URLSearchParams("list=want")), true)
	assert.equal(isWantList(new URLSearchParams("q=want")), false)
})

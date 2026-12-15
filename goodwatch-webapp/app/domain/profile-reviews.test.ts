import assert from "node:assert/strict"
import { test } from "node:test"
import { reviewPage, reviewFilters } from "./profile-reviews.ts"

const filters = (query: string) => reviewFilters(new URLSearchParams(query))
const entries = Array.from({ length: 1001 }, (_, i) => ({
	title: `Title ${i}`,
	mediaType: i % 2 ? "show" : "movie",
	score: i === 0 ? 10 : null,
	at: i,
}))

test("Reviews search and sort the whole profile before paging, including unscored titles", () => {
	assert.equal(reviewPage(entries, filters("")).items[0].at, 1000)
	assert.equal(reviewPage(entries, filters("sort=oldest")).items[0].at, 0)
	assert.equal(reviewPage(entries, filters("sort=highest")).items[0].at, 0)
	assert.equal(reviewPage(entries, filters("sort=title&type=show")).items[0].title, "Title 1")
	const last = reviewPage(entries, filters("page=41"))
	assert.equal(last.pages, 41)
	assert.deepEqual(last.items, [entries[0]])
	const result = reviewPage(entries, filters("q=+TITLE+100+&type=movie&page=8"))
	assert.equal(result.page, 1)
	assert.equal(result.total, 1001)
	assert.deepEqual(result.items, [entries[1000], entries[100]])
	assert.equal(reviewPage(entries, filters("type=show&q=Title+100")).count, 0)
})

test("Reviews fall back to newest and the first page for unknown options", () => {
	assert.deepEqual(filters("type=unknown&sort=constructor&page=-1"), filters(""))
	assert.deepEqual(reviewPage([], filters("page=2")), {
		page: 1,
		pages: 1,
		total: 0,
		count: 0,
		items: [],
	})
})

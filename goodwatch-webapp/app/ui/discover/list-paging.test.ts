import assert from "node:assert/strict"
import { test } from "node:test"
import { nextListStart } from "./list-paging.ts"

/** The server's side: a page of `size` from the list as it is now. */
const pageOf = (list: number[], from: number, size = 4) => ({
	keys: list.slice(from, from + size),
	total: list.length,
})
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

test("pages follow each other and end with the list", () => {
	const list = range(10)
	const all = () => true
	const pages = [pageOf(list, 0)]
	assert.equal(nextListStart(pages, 0, all), 4)
	pages.push(pageOf(list, 4))
	assert.equal(nextListStart(pages, 4, all), 8)
	pages.push(pageOf(list, 8))
	assert.equal(nextListStart(pages, 8, all), undefined)
	assert.equal(nextListStart([pageOf([], 0)], 0, all), undefined)
})

test("titles taken off a loaded page don't make the next page skip any", () => {
	const list = range(12)
	const pages = [pageOf(list, 0)]
	const left = list.filter((key) => key !== 2 && key !== 3)
	const start = nextListStart(pages, 0, (key) => left.includes(key))
	assert.equal(start, 2)
	assert.deepEqual(pageOf(left, start as number).keys, [5, 6, 7, 8])
})

test("a whole page taken off starts over at the list's new top", () => {
	const left = range(12).slice(4)
	const start = nextListStart([pageOf(range(12), 0)], 0, (key) => left.includes(key))
	assert.equal(start, 0)
	assert.deepEqual(pageOf(left, 0).keys, [5, 6, 7, 8])
})

test("a tab that doesn't know the newest titles still reaches the end", () => {
	const list = range(12)
	const pages: ReturnType<typeof pageOf>[] = []
	const seen = new Set<number>()
	let start: number | undefined = 0
	for (let step = 0; start !== undefined; step++) {
		assert.ok(step < 20, "ends")
		pages.push(pageOf(list, start))
		for (const key of pages[pages.length - 1].keys) seen.add(key)
		start = nextListStart(pages, start, () => false)
	}
	assert.equal(seen.size, 12)
})

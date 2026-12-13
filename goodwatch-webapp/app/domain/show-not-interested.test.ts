import assert from "node:assert/strict"
import { test } from "node:test"
import {
	discoveryVisibility,
	showsNotInterested,
	withNotInterested,
	visibleTitles,
} from "./show-not-interested.ts"

test("inclusion is scoped to an explicit query", () => {
	for (const value of [
		"",
		"gw_show_not_interested=1",
		"showNotInterested=0",
		"showNotInterested=true",
	])
		assert.equal(showsNotInterested(new URLSearchParams(value)), false)
	assert.equal(showsNotInterested(new URLSearchParams(withNotInterested("type=movie", true))), true)
})
test("browse and ranked search hide dismissals while dropped shows remain searchable", () => {
	const viewer = { notInterested: new Set([1]), hidden: new Set([1, 2]) }
	const list = (search: boolean, show = false) => {
		const { keep, includeNotInterested } = discoveryVisibility(viewer, search, show)
		return [1, 2, 3].filter(
			(key) => (includeNotInterested || !viewer.hidden.has(key)) && (!keep || keep(key)),
		)
	}
	assert.deepEqual(list(false), [3])
	assert.deepEqual(list(false, true), [1, 3])
	assert.deepEqual(list(true), [2, 3])
	assert.deepEqual(list(true, true), [1, 2, 3])
})
test("filtering before pagination refills slots without changing the shared pool", () => {
	const pool = [1, 2, 3]
	assert.deepEqual(visibleTitles(pool, new Set([1]), (key) => key).slice(0, 2), [2, 3])
	assert.deepEqual(pool, [1, 2, 3])
})

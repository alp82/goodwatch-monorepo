import assert from "node:assert/strict"
import { test } from "node:test"
import { showsNotInterested } from "./show-not-interested.ts"

test("only an explicit browser preference shows Not interested", () => {
	assert.equal(showsNotInterested(null), false)
	assert.equal(showsNotInterested("gw_show_not_interested=0"), false)
	assert.equal(showsNotInterested("other_gw_show_not_interested=1"), false)
	assert.equal(showsNotInterested("a=b; gw_show_not_interested=1; c=d"), true)
})

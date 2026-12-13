import test from "node:test"
import assert from "node:assert/strict"
import { linkSelections, discoveryCounts, chosenFilters } from "./opens.ts"
import type { Change } from "./activity.ts"
const day = 86400000
const open: Change = {
	type: "movie",
	id: 2,
	source: "discover",
	kind: "open",
	at: day,
	selection: { source: "discover", at: day, filters: ["themes", "moods"], position: 3 },
}
const score: Change = { type: "movie", id: 2, at: 31 * day, source: "web", score: 7 }
test("only deliberate selections, latest per title, inclusive 30 days, survives raw expiry", () => {
	const pick = {
		...open,
		at: 2 * day,
		selection: { ...open.selection!, at: 2 * day, filters: ["styles"] },
	}
	const rows = linkSelections([open, pick, score])
	assert.deepEqual(rows[0].selection, pick.selection)
	assert.equal(linkSelections([open, score]).length, 1)
	assert.equal(linkSelections([open, { ...score, at: score.at + 1 }]).length, 0)
	for (const other of [{ kind: undefined }, { source: "mcp" }, { source: "impression" }])
		assert.equal(linkSelections([{ ...open, ...other }, score]).length, 0)
	assert.equal(discoveryCounts(rows)["feature-your-style"].have, 1)
	assert.ok(!discoveryCounts(rows)["feature-in-the-mood"])
	assert.equal(linkSelections([open, { ...score, imported: true }]).length, 0)
})
test("defaults are not choices, watches and scores use different evidence", () => {
	assert.deepEqual(chosenFilters(new URLSearchParams(), []), [])
	assert.deepEqual(chosenFilters(new URLSearchParams("styles=fast&unseen=1"), ["styles"]), [
		"styles",
	])
	const changes = linkSelections([
		open,
		score,
		{ ...score, score: null, watch: "w", source: "single" },
	])
	assert.equal(discoveryCounts(changes)["feature-common-threads"].have, 1)
	assert.equal(discoveryCounts(changes)["feature-in-the-mood"].have, 1)
})
test("taste and top lists need distinct choices and both media types", () => {
	const picked = (id: number, type: string, source: string, entity: string) => ({
		...score,
		type,
		id,
		selection: { source, entity, filters: [], at: day },
	})
	const list = [picked(1, "show", "best", ""), picked(2, "show", "best", "")]
	assert.equal(discoveryCounts(list)["feature-best-of-both"].have, 0)
	assert.equal(
		discoveryCounts([...list, picked(1, "movie", "best", "")])["feature-best-of-both"].have,
		3,
	)
	const taste = [picked(1, "movie", "taste", "side-1"), picked(2, "movie", "taste", "side-1")]
	assert.equal(discoveryCounts(taste)["taste-many-sides"].have, 1)
	assert.equal(discoveryCounts(taste)["feature-recipe-book"].have, 1)
})

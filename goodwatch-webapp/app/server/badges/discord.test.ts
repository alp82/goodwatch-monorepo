import test from "node:test"
import assert from "node:assert/strict"
import { discordCounts, discordPick, participants, setupCredit } from "./discord.ts"
import { linkSelections } from "./opens.ts"
test("only deliberate discovery and similar selections lead to distinct server picks", () => {
	const pick = discordPick("discover", "movie:2", "g", "i", 2)!
	const watch = { type: "movie", id: 2, watch: "w", source: "single", at: 3 }
	assert.equal(discordPick("search", "movie:2", "g", "i", 2), undefined)
	assert.equal(discordCounts([pick], [])["apps-discord-picks"].have, 0)
	const evidence = linkSelections([pick, watch])
	const linked = [
		...evidence,
		...linkSelections([discordPick("similar", "movie:2", "h", "j", 2)!, watch]),
	]
	assert.equal(discordCounts([], linked)["apps-across-servers"].have, 1)
	assert.equal(discordCounts([], linked)["apps-discord-picks"].have, 1)
})
test("group credit needs two actual voters and repeated delivery counts once", () => {
	const vote = [{ titleId: "movie:2", vote: "yep" as const }]
	assert.deepEqual(participants({ a: vote, b: [] }), [])
	assert.deepEqual(participants({ a: vote, b: vote, c: [] }), ["a", "b"])
	const row = { source: "discord-together", id: 2, type: "movie", at: 10 }
	assert.equal(discordCounts([row, row], [])["apps-together-on-discord"].have, 1)
})
test("only a new setup retains the first owner", () => {
	assert.ok(setupCredit(1, "guild", 10))
	assert.equal(setupCredit(0, "guild", 15), undefined)
})

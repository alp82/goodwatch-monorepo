import test from "node:test"
import assert from "node:assert/strict"
import { appKey, deliver, aiSelections, aiCounts } from "./ai.ts"
import { linkSelections } from "./opens.ts"
test("duplicate registrations, paths and callback ports do not multiply apps", () => {
	assert.equal(
		appKey({ redirectUris: ["https://APP.example/oauth/1"] }),
		appKey({ redirectUris: ["https://app.example/callback/2"] }),
	)
	assert.equal(
		appKey({ name: " Assistant ", redirectUris: ["http://localhost:9000"] }),
		appKey({ name: "assistant", redirectUris: ["http://127.0.0.1:8080"] }),
	)
	assert.notEqual(
		appKey({ uri: "https://first.example" }),
		appKey({ uri: "https://second.example" }),
	)
})
test("both recommendation tools require a matching intentional link open before a watch", () => {
	for (const tool of ["get_tonight", "discover_titles"]) {
		const title = {
			id: "movie:5",
			url: "https://goodwatch.app/movie/5-example",
			link: "[Example](https://goodwatch.app/movie/5-example)",
		}
		const [shown] = deliver(
			tool,
			tool === "get_tonight" ? { pick: { title } } : { items: [title] },
			"private",
			1,
		)
		assert.ok(!title.url.includes("private") && title.link.includes(title.url))
		const press = {
			source: "ai-press",
			token: shown.token,
			kind: "open" as const,
			id: 5,
			type: "movie",
			at: 2,
		}
		const watch = { type: "movie", id: 5, source: "single", watch: "a", at: 2 + 30 * 86400000 }
		const linked = (rows: (typeof press)[], at = watch.at) =>
			linkSelections(aiSelections([shown, ...rows, { ...watch, at }]))
		assert.equal(linked([]).length, 0)
		assert.equal(linked([{ ...press, token: "other" }]).length, 0)
		assert.equal(linked([{ ...press, id: 6 }]).length, 0)
		assert.equal(linked([press], watch.at + 1).length, 0)
		const evidence = linked([press])
		assert.equal(aiCounts([], evidence)["apps-ai-picked-it"].have, 1)
		assert.equal(aiCounts([], evidence)["apps-across-ai-apps"].have, 0)
		assert.equal(
			aiCounts([], [...evidence, { ...evidence[0], watch: undefined, score: 8 }])[
				"apps-across-ai-apps"
			].have,
			1,
		)
	}
})
test("GoodWatch everywhere needs proof of this decision on native and a real MCP watch", () => {
	const rows = [
		{ source: "title", score: 7 },
		{ source: "discord-use" },
		{ source: "single", surface: "mcp", watch: "watch" },
		{ source: "yepwatch", token: "round" },
		{ source: "yep-native", token: "round" },
	].map((r) => ({ ...r, at: 1, id: 1, type: "movie" }))
	const count = (actions: typeof rows) => aiCounts(actions, [])["apps-one-goodwatch"].have
	assert.equal(count(rows), 1)
	for (const row of rows) assert.equal(count(rows.filter((r) => r !== row)), 0)
})

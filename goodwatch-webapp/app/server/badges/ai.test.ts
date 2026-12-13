import test from "node:test"
import assert from "node:assert/strict"
import { appKey, deliver, aiSelections, aiCounts } from "./ai.ts"
import { linkSelections } from "./opens.ts"
import type { Change } from "./activity.ts"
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
		appKey({ redirectUris: ["https://first.example/cb"] }),
		appKey({ redirectUris: ["https://second.example/cb"] }),
	)
})
test("only a real https callback host tells apps apart; local and custom-scheme apps are one app", () => {
	const local = appKey({ name: "Assistant", redirectUris: ["http://localhost:9000"] })
	for (const client of [
		{ name: "Another name", redirectUris: ["http://127.0.0.1:1234/cb"] },
		{ name: "Editor", redirectUris: ["cursor://anysphere.cursor-retrieval/oauth"] },
		{ name: "Other editor", redirectUris: ["vscode://callback"] },
		{ name: "Homepage only", uri: "https://claims-to-be.example" },
		{ name: "Plain http", redirectUris: ["http://intranet.example/cb"] },
		{},
	])
		assert.equal(appKey(client), local, JSON.stringify(client))
	assert.notEqual(appKey({ redirectUris: ["https://chat.example/cb"] }), local)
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
test("Unlikely coincidence uses the member's local day", () => {
	const hour = 3600000
	const day = 86400000
	const found = 10 * day + 21 * hour
	const scored = 10 * day + 23 * hour
	const pick = {
		type: "movie",
		id: 1,
		source: "single",
		score: 8,
		at: scored,
		selection: { source: "ai-pick", filters: [], at: found, entity: "app" },
	}
	const room = {
		type: "movie",
		id: 1,
		source: "yepwatch",
		kind: "feature" as const,
		at: 10 * day + 22 * hour,
		room: { host: "a", self: "a", dice: false, seats: [] },
	}
	const coincidence = (localDay?: (at: number) => number) =>
		aiCounts([room, pick], [pick], localDay)["milestone-across-the-room"].have
	assert.equal(coincidence(), 1)
	// UTC+2: found at 23:00 on day 10, scored at 01:00 on day 11.
	assert.equal(
		coincidence((at) => Math.floor((at + 2 * hour) / day)),
		0,
	)
})
test("a short batch counts like a single write: In conversation and GoodWatch everywhere", () => {
	const base = (r: Partial<Change> & { source: string }): Change => ({
		at: 1,
		id: 1,
		type: "movie",
		...r,
	})
	const batchScores = [1, 2].map((id) => base({ id, source: "mcp_batch", score: 7 }))
	assert.equal(aiCounts(batchScores, [])["apps-in-conversation"].have, 2)
	const everywhere = [
		base({ source: "library_batch", score: 7 }),
		base({ source: "discord-use" }),
		base({ source: "single", surface: "mcp_batch", watch: "watch" }),
		base({ source: "yepwatch", token: "round" }),
		base({ source: "yep-native", token: "round" }),
	]
	assert.equal(aiCounts(everywhere, [])["apps-one-goodwatch"].have, 1)
})

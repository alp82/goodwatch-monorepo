// Helpful (#827): "any reaction from a minute in which that member left 20 or more" never counts. The minute is told
// from every reaction they left, not only the ones on reviews still live. Bundled against a scripted Crate.
import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"
import { tally } from "../../domain/leaderboards.ts"

const MINUTE = Date.parse("2026-12-10T12:00:00Z")
type Reaction = {
	target: string
	user_id: string
	target_user_id: string
	reaction: string
	created_at: number
}
const reactions: Reaction[] = [
	// A member taps through 20 in one minute: 18 on Ana's live reviews, one on a review since deleted, one on a comment.
	...Array.from({ length: 18 }, (_, i) => ({
		target: `review:ana:movie:${i + 1}`,
		user_id: "tap",
		target_user_id: "ana",
		reaction: "👍",
		created_at: MINUTE + i * 1000,
	})),
	{
		target: "review:ana:movie:99",
		user_id: "tap",
		target_user_id: "ana",
		reaction: "👍",
		created_at: MINUTE + 30_000,
	},
	{
		target: "post:c1",
		user_id: "tap",
		target_user_id: "bo",
		reaction: "👍",
		created_at: MINUTE + 40_000,
	},
	// A reader's one helpful reaction counts.
	{
		target: "review:ana:movie:1",
		user_id: "kim",
		target_user_id: "ana",
		reaction: "❤️",
		created_at: MINUTE + 5_000,
	},
]

const crate = `const reactions = ${JSON.stringify(reactions)}
export const query = async (sql, params = []) => {
	if (sql.includes("FROM doc.talk_reaction"))
		return reactions.filter((r) => !sql.includes("LIKE 'review:%'") || r.target.startsWith("review:"))
	if (sql.includes("FROM doc.talk_review") && sql.includes("tmdb_id IN")) {
		const [user, ...ids] = params
		return user === "ana" ? ids.filter((id) => id !== 99).map((id) => ({ media_type: "movie", tmdb_id: id, source: "web" })) : []
	}
	return []
}
export const execute = async () => ({ rowcount: 0 })`

async function loadFacts() {
	const stubs: Record<string, string> = {
		"~/utils/crate": crate,
		"~/utils/cache": "export const getRedisCluster = () => null",
		"~/server/deployed.server": "export const isDeployed = () => false",
		"~/server/badges/journal.server": "export const voteColumns = []",
		"../discord/monthly.server": "export const monthly = async () => {}",
		"../discord/rest.server": "export const discordRest = async () => null",
		"./history.server":
			"export const pastTallies = async () => ({}); export const saveValues = async () => {}",
	}
	const result = await build({
		stdin: {
			contents: `export { loadFacts } from "./app/server/leaderboards/snapshot.server"`,
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [
			{
				name: "isolated",
				setup(builder) {
					builder.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
						contents: stubs[path],
					}))
				},
			},
		],
	})
	return (
		(await import(
			`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
		)) as typeof import("./snapshot.server.ts")
	).loadFacts
}

test("a minute of 20 reactions is bulk even when some were on a deleted review or a comment", async () => {
	const facts = await (await loadFacts())(MINUTE - 86_400_000)
	const t = tally(facts, MINUTE - 86_400_000, MINUTE + 86_400_000)
	assert.deepEqual(t.helpful, { ana: 1 })
})

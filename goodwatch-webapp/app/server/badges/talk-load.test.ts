// The Talk rows behind Coming for you and the conversation badges (#826, #827) are read where every badge is counted:
// a missing table or a Crate hiccup there leaves those badges for the next count, and never fails the rest.
// Bundled against a Crate that answers only badge_generation; never touches a database.
import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

async function loader() {
	const stubs: Record<string, string> = {
		"~/utils/crate": `export const query = async (sql) => {
	if (sql.includes("FROM doc.badge_generation")) return [{ launched_at: 1000 }]
	throw new Error("TableUnknownException: doc.talk_first_review")
}`,
		"~/server/community/block.server": "export const hiddenFrom = async () => new Set()",
		"./record.server": "export const schedule = () => {}",
	}
	const result = await build({
		stdin: {
			contents: `export { comingForYou, loadTalkFacts } from "./app/server/badges/talk.server"`,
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
	return (await import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
	)) as typeof import("./talk.server.ts")
}

test("unreadable Talk rows leave Coming for you and the conversation badges uncounted, without failing", async () => {
	const { comingForYou, loadTalkFacts } = await loader()
	const warn = console.warn
	console.warn = () => {}
	try {
		assert.equal(await comingForYou("me"), null)
		assert.equal(await loadTalkFacts("me", new Map(), () => false), null)
	} finally {
		console.warn = warn
	}
})

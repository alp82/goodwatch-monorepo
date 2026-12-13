// The Inbox's resource routes answer under the globals production runs with: remix-serve installs @remix-run/web-fetch
// as the global Response, which has no static Response.json(). Bundled against stubs; never touches a database.
import assert from "node:assert/strict"
import { test } from "node:test"
import { installGlobals } from "@remix-run/node"
import { build } from "esbuild"

installGlobals()

const stubs: Record<string, string> = {
	"~/utils/auth":
		"export const getUserIdFromRequest = async ({ request }) => request.headers.get('x-user')",
	"~/server/inbox/read.server":
		"export const cachedInboxCount = async () => ({ count: 2, fresh: {} }); export const readInbox = async () => ({ lines: [], more: false, next: null, count: 2, fresh: {}, groups: [] })",
	"~/server/inbox/state.server":
		"export const markViewed = async () => ({ count: 1, fresh: {} }); export const markAllRead = async () => ({ before: 2, count: 0, fresh: {} }); export const viewedIds = (ids) => ids",
	"~/server/profile/request.server":
		"export const fromThisSite = () => true; export const readJsonLimited = async (request) => ({ ok: true, value: await request.json() })",
	"~/telemetry/product-analytics.server": "export const captureProductEvent = () => {}",
}

async function routes() {
	const result = await build({
		stdin: {
			contents: `export { loader as countLoader } from "./app/routes/api.inbox.count"; export { loader as linesLoader, action as linesAction } from "./app/routes/api.inbox._index"`,
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		external: ["@remix-run/node"],
		plugins: [
			{
				name: "isolated",
				setup(builder) {
					builder.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
						contents: stubs[path],
						resolveDir: process.cwd(),
					}))
				},
			},
		],
	})
	const file = new URL(`./.api-inbox-${process.pid}.mjs`, import.meta.url)
	const { writeFile, rm } = await import("node:fs/promises")
	await writeFile(file, result.outputFiles[0].text)
	try {
		return await import(file.href)
	} finally {
		await rm(file)
	}
}

const ask = (path: string, init: RequestInit & { user?: string } = {}) =>
	new Request(`https://goodwatch.app${path}`, {
		...init,
		headers: { ...(init.user ? { "x-user": init.user } : {}), "Content-Type": "application/json" },
	})

test("the Inbox routes answer without the native Response.json", async () => {
	assert.equal(typeof (Response as { json?: unknown }).json, "undefined", "production's Response")
	const { countLoader, linesLoader, linesAction } = await routes()
	const guest = await countLoader({ request: ask("/api/inbox/count"), params: {}, context: {} })
	assert.equal(guest.status, 401)
	assert.deepEqual(await guest.json(), { error: "Sign in" })
	const count = await countLoader({
		request: ask("/api/inbox/count", { user: "me" }),
		params: {},
		context: {},
	})
	assert.equal(count.status, 200)
	assert.equal(count.headers.get("Cache-Control"), "private, no-store")
	assert.deepEqual(await count.json(), { count: 2, fresh: {} })
	const lines = await linesLoader({
		request: ask("/api/inbox?limit=15", { user: "me" }),
		params: {},
		context: {},
	})
	assert.equal((await lines.json()).count, 2)
	const viewed = await linesAction({
		request: ask("/api/inbox", {
			method: "POST",
			user: "me",
			body: JSON.stringify({ action: "viewed", ids: ["a"] }),
		}),
		params: {},
		context: {},
	})
	assert.deepEqual(await viewed.json(), { count: 1, fresh: {} })
})

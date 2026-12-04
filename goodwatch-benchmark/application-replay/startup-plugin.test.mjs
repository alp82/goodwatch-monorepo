import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import replayStartup from "./startup-plugin.mjs"

test("isolated build retains the real renderer and request gates and never replaces route loaders", async () => {
	const entry = new URL("../../goodwatch-webapp/app/entry.server.tsx", import.meta.url)
	const source = await readFile(entry, "utf8")
	const result = replayStartup().transform(source, entry.pathname)
	for (const name of [
		"startOverloadShedder",
		"startPageCache",
		"startBrowserGate",
		"startTitleSnapshot",
		"startLifecycle",
		"renderToPipeableStream",
	])
		assert.ok(result.code.includes(name + "("), name)
	assert.ok(!result.code.includes("startTmdbConnectionCleanup()"))
	const route = new URL("../../goodwatch-webapp/app/routes/$type.top.tsx", import.meta.url)
	assert.equal(replayStartup().transform(await readFile(route, "utf8"), route.pathname), null)
})

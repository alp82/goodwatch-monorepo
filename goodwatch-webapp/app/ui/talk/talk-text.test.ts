import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

test("Talk spoilers start covered and support local reveal, server retry and re-hiding", () => {
	const output = execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/talk/talk-text.test-support.tsx",
		],
		{ encoding: "utf8", timeout: 30000, env: { ...process.env, CHOKIDAR_USEPOLLING: "true" } },
	)
	assert.match(output, /__TALK_SPOILERS_OK__/)
})

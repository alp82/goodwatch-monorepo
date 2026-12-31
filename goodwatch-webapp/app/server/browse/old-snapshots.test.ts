import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

test("browsing on a new title snapshot lets go of the one it replaced", () => {
	const output = execFileSync(
		process.execPath,
		[
			"--expose-gc",
			"node_modules/vite-node/vite-node.mjs",
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/server/browse/old-snapshots.test-support.ts",
		],
		{
			encoding: "utf8",
			timeout: 30000,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				...process.env,
				CRATE_HOSTS: "127.0.0.1",
				CRATE_PORT: "1",
				AVAILABILITY_PRELOAD_COUNTRIES: "",
			},
		},
	)
	assert.match(output, /old snapshots released/)
})

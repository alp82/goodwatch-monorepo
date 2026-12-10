import { execFileSync } from "node:child_process"
import { test } from "node:test"

test("posters share a subscription and follow guest, sign-in and member score updates", () => {
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/poster-card/marks-provider.test-support.tsx",
		],
		{ timeout: 30000 },
	)
})

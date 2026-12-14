import { execFileSync } from "node:child_process"
import { test } from "node:test"

test("YepWatch links, step selection and screenshot wraparound", () => {
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/routes/yepwatch.test.ui.tsx",
		],
		{ timeout: 30000 },
	)
})

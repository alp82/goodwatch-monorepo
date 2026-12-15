import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const charts: string[] = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/details/hero/member-score-chart.test-support.tsx",
		],
		{ encoding: "utf8" },
	),
)

test("both charts describe votes, including gaps, and only the dialog displays bin numbers", () => {
	for (const chart of charts) {
		assert.doesNotMatch(chart, /aria-hidden="true"/)
		assert.match(
			chart,
			/1 out of 10, 1 vote\. 2 out of 10, 2 votes\. 3 out of 10, 0 votes\..*10 out of 10, 10 votes/,
		)
	}
	assert.match(charts[0], /class="sr-only">Score distribution/)
	assert.match(charts[1], /role="img" aria-label="1 out/)
	assert.doesNotMatch(charts[0], />\d+</)
	assert.match(charts[1], />10</)
})

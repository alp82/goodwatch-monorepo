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

function luminance(hex: string, fraction = 1) {
	const channels = [1, 3, 5].map((i) => {
		const c = (Number.parseInt(hex.slice(i, i + 2), 16) / 255) * fraction + (1 - fraction)
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

test("score bars have at least 3:1 contrast on gray-900", () => {
	const background = luminance("#101828")
	for (const chart of charts) {
		const bars = [
			...chart.matchAll(
				/background-color:(?:color-mix\(in srgb, )?(#[\da-f]{6})(?: (\d+)%, white\))?/gi,
			),
		]
		assert.equal(bars.length, 9)
		for (const [, hex, percent] of bars) {
			const ratio = (luminance(hex, Number(percent ?? 100) / 100) + 0.05) / (background + 0.05)
			assert.ok(ratio >= 3, hex + " contrast " + ratio)
		}
	}
})

import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const ui = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/scoring/score-dialog.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	)
		.split("__SCORE_DIALOG__")
		.at(-1)!,
) as {
	initialFocusIsDialog: boolean
	afterDigit8: string[]
	afterDelete: string[]
	afterArrowRight: { focusedGive: string | null; events: string[] }
	afterHome: string | null
	afterEnd: string | null
	stepTriggered: number
	activeAfterClear: { inDialog: boolean; isBody: boolean }
	tabTrappedFromBody: { prevented: boolean; inDialog: boolean }
	tabSkipsInert: { prevented: boolean; onClose: boolean }
}

test("ScoreDialog takes digits, Delete and arrow focus right on open, without tabbing first", () => {
	assert.equal(ui.initialFocusIsDialog, true)
	assert.deepEqual(ui.afterDigit8, ["rate:8"])
	assert.deepEqual(ui.afterDelete, ["rate:8", "clear"])
	assert.deepEqual(ui.afterArrowRight, { focusedGive: "8", events: ["rate:8", "clear"] })
	assert.equal(ui.afterHome, "1")
	assert.equal(ui.afterEnd, "10")
	assert.equal(ui.stepTriggered, 0)
})

test("clearing via the Clear button while the dialog stays open keeps focus trapped inside the dialog", () => {
	assert.deepEqual(ui.activeAfterClear, { inDialog: true, isBody: false })
	assert.deepEqual(ui.tabTrappedFromBody, { prevented: true, inDialog: true })
})

test("Tab skips the buttons of a folded (inert) part: they are no stops of the focus trap", () => {
	assert.deepEqual(ui.tabSkipsInert, { prevented: true, onClose: true })
})

import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const rendered = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/scoring/score-control.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	)
		.split("__SCORE_CONTROL__")
		.at(-1)!,
) as {
	library: string
	clearNone: string
	clearPill: string
	clearOnly: string
	noClear: string
	faces: string[]
	status: string
	empty: string
	scored: string[]
	busy: string
}
const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>/g)].map((match) => match[0])

test("every score, including no score, offers the ten numbers and no words over them", () => {
	for (const html of [rendered.empty, ...rendered.scored]) {
		assert.equal(buttons(html).filter((b) => /data-give=/.test(b)).length, 10)
		for (const word of ["Bad", "Mediocre", "Good", "Excellent"])
			assert.doesNotMatch(html, new RegExp(`>${word}<`))
	}
})

test("only the chosen key is marked: full color, white ring, the only rounded key; the rest stay square", () => {
	for (const [i, html] of rendered.scored.entries()) {
		const keys = buttons(html)
		const marked = keys.filter((b) => b.includes('aria-pressed="true"'))
		assert.equal(marked.length, 1)
		assert.match(marked[0], new RegExp(`data-give="${i + 1}"`))
		assert.match(marked[0], /rounded-\[5px\]/)
		assert.match(marked[0], /ring-white/)
		assert.match(marked[0], /color:#fff/)
		for (const rest of keys.filter((b) => !b.includes('aria-pressed="true"'))) {
			assert.match(rest, /rounded-none/)
			assert.match(rest, /box-shadow:inset 0 -3px 0/)
		}
	}
	for (const key of buttons(rendered.empty)) assert.doesNotMatch(key, /aria-pressed/)
})

test("where a score can be cleared, the chosen key says a press clears it; elsewhere it names the score", () => {
	const chosen = (html: string) =>
		buttons(html).find((b) => b.includes('aria-pressed="true"')) ?? ""
	assert.match(chosen(rendered.scored[6]), /aria-label="Clear score \(7, [^"]+\)"/)
	assert.match(chosen(rendered.noClear), /aria-label="7, [^"]+"/)
})

test("Clear adds nothing without a score; with one, the score pill and a hairline stand before it only when asked", () => {
	assert.equal(rendered.clearNone, "")
	assert.match(rendered.clearPill, /data-clear-score/)
	assert.match(rendered.clearPill, /you/)
	assert.match(rendered.clearPill, /w-px/)
	assert.match(rendered.clearOnly, /data-clear-score/)
	assert.doesNotMatch(rendered.clearOnly, /you/)
	assert.doesNotMatch(rendered.clearOnly, /w-px/)
})

test("the you chip centres its label on the number, the label three quarters of the number's size", () => {
	const chip = rendered.clearPill.match(
		/<span[^>]*class="([^"]*)"[^>]*style="color:[^"]*"><span[^>]*class="([^"]*)"[^>]*>you/,
	)
	assert.ok(chip, "the you chip")
	assert.match(chip[1], /\bitems-center\b/)
	assert.match(chip[1], /\bleading-none\b/)
	assert.doesNotMatch(chip[1], /items-baseline/)
	assert.match(chip[2], /text-\[0\.75em\]/)
	assert.match(chip[2], /\bleading-none\b/)
})

test("pending submission disables every score key for keyboard as well as pointer", () => {
	assert.equal(buttons(rendered.busy).length, 10)
	assert.match(rendered.busy, /<fieldset disabled=""/)
})

test("saved-score faces render every number in white on the shared selected fill", () => {
	assert.equal(rendered.faces.length, 10)
	for (const html of rendered.faces) {
		assert.match(html, /color:#fff/)
		assert.match(html, /42%, #181b20/)
	}
})

test("a score face always shows its eyebrow and word: a narrow place stacks the control instead of hiding them", () => {
	for (const html of [...rendered.faces, rendered.status]) {
		assert.doesNotMatch(html, /sr-only/)
		assert.match(html, /Your score/)
	}
	assert.match(rendered.faces[0], />Unwatchable</)
	assert.match(rendered.faces[9], />Masterpiece</)
})

test("a tracked show's frame can stack its status over its score; a Seen frame has no status face to stack", () => {
	assert.match(rendered.status, /data-status-face/)
	assert.match(rendered.status, /stacked:flex-col/)
	assert.match(rendered.status, />12 new episodes</)
	// Stacked, how far wraps under a long status and the row grows, rather than running out of the frame.
	assert.match(rendered.status, /stacked:min-h-11/)
	assert.match(rendered.status, /stacked:flex-wrap/)
	assert.doesNotMatch(rendered.status, /stacked:h-11\b/)
	for (const html of rendered.faces) assert.doesNotMatch(html, /data-status-face/)
})

test("a compact list row offers ten exact scores and the comparison dot", () => {
	const keys = buttons(rendered.library)
	assert.equal(keys.length, 10)
	assert.match(rendered.library, /<legend[^>]*>Your score for Dune<\/legend>/)
	const picked = keys.find((button) => button.includes('data-give="7"'))
	assert.ok(picked)
	assert.match(picked, /aria-label="7, [^"]+"/)
	assert.match(picked, /aria-pressed="true"/)
	assert.match(picked, /h-8/)
	assert.match(
		rendered.library,
		/data-give="8"[^>]*>8<span[^>]*class="pointer-events-none absolute bottom-1 h-1 w-1/,
	)
})

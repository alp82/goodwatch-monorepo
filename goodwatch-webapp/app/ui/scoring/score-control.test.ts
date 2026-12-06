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
	faces: string[]
	status: string
	empty: string
	scored: string[]
	busy: string
}
const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>/g)].map((match) => match[0])

test("every score, including no score, offers four words and all ten numbers", () => {
	for (const html of [rendered.empty, ...rendered.scored]) {
		for (const [word, range, n] of [
			["Bad", "1–4", 3],
			["Mediocre", "5–6", 5],
			["Good", "7–8", 7],
			["Excellent", "9–10", 9],
		])
			assert.ok(html.includes(`aria-label="${word} ${range}. Give ${n}"`))
		assert.equal(buttons(html).filter((b) => /data-give=/.test(b)).length, 10)
	}
})

test("each saved exact score and its coarse group are independently marked; numerals remain white", () => {
	for (const [i, html] of rendered.scored.entries()) {
		const marked = buttons(html).filter((b) => b.includes('aria-pressed="true"'))
		assert.equal(marked.length, 2)
		const exact = marked.find((b) => b.includes(`data-give="${i + 1}"`))
		assert.ok(exact)
		assert.match(exact, /color:#fff/)
		assert.match(exact, /box-shadow:inset/)
	}
})

test("pending submission disables every score button and Clear for keyboard as well as pointer", () => {
	assert.equal(buttons(rendered.busy).length, 15)
	for (const button of buttons(rendered.busy)) assert.match(button, /disabled=""/)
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

test("library row and bulk picker offer ten exact scores and the comparison dot", () => {
	const keys = buttons(rendered.library)
	assert.equal(keys.length, 10)
	assert.match(rendered.library, /<legend[^>]*>Your score for Dune<\/legend>/)
	const picked = keys.find((button) => button.includes('data-give="7"'))
	assert.ok(picked)
	assert.match(picked, /aria-label="7, [^"]+"/)
	assert.match(picked, /aria-pressed="true"/)
	assert.match(picked, /text-gray-950/)
	assert.match(rendered.library, /data-give="8"[^>]*>8<span[^>]*class="absolute -bottom-1 h-1 w-1/)
})

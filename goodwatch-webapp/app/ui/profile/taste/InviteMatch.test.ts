import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"
import { Window } from "happy-dom"

const output = execFileSync(
	"node_modules/.bin/vite-node",
	[
		"--config",
		"app/ui/imports/source-import-test-vite.config.ts",
		"app/ui/profile/taste/InviteMatch.test-support.tsx",
	],
	{ encoding: "utf8" },
)
const document = new Window().document
document.body.innerHTML = output.split("__INVITE__").at(-1) ?? ""

test("confidence announces each count once and keeps the next milestone until 50", () => {
	const panels = document.querySelectorAll('[aria-live="polite"]')
	assert.equal(panels.length, 3)
	for (const panel of panels) {
		for (const hidden of panel.querySelectorAll('[aria-hidden="true"]')) hidden.remove()
	}
	assert.match(panels[0].textContent, /4 of 5 scored/)
	assert.match(panels[1].textContent, /49 titles in common, 3 of 4 steps/)
	assert.match(panels[1].textContent, /1 more for a firmer match/)
	assert.match(panels[2].textContent, /50 titles in common, 4 of 4 steps/)
	assert.equal(panels[2].textContent.match(/50 titles in common/g)?.length, 1)
})

test("score chips use light numerals only on the three darkest fills", () => {
	const chips = document.querySelectorAll('[title^="Scored "]')
	assert.equal(chips.length, 10)
	for (const chip of chips) {
		const ink = Number(chip.textContent) <= 3 ? "text-white" : "text-gray-950"
		assert.ok(chip.classList.contains(ink), chip.outerHTML)
	}
})

test("the match header pairs the percentage with a colored tier and keeps instructions before five scores", () => {
	const [start, match] = document.querySelectorAll('[aria-live="polite"]')
	assert.match(start.textContent, /Score five titles for a first look/)
	assert.doesNotMatch(match.textContent, /Score agreement|within one point/)
	const tier = match.querySelector("h1 span")
	assert.ok(tier?.textContent)
	const color = tier.getAttribute("style")?.match(/color:(#[0-9a-f]{6})/i)?.[1]
	assert.ok(
		color &&
			match.querySelector('[style*="conic-gradient"]')?.getAttribute("style")?.includes(color),
	)
})

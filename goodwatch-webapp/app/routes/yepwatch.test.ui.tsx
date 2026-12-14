import assert from "node:assert/strict"
import { Window } from "happy-dom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import YepWatch from "./yepwatch"

const browser = new Window({ url: "http://localhost/yepwatch" })
Object.assign(globalThis, {
	window: browser,
	document: browser.document,
	IS_REACT_ACT_ENVIRONMENT: true,
})
const host = document.createElement("div")
document.body.append(host)
const root = createRoot(host)
try {
	await act(async () => root.render(<YepWatch />))
	assert.deepEqual(
		Array.from(host.querySelectorAll("a"), (a) => a.href),
		[
			"https://yepwatch.com/",
			"https://yepwatch.com/android-test.html",
			"https://testflight.apple.com/join/V2gzwSFA",
		],
	)
	const screenshots = Array.from(host.querySelectorAll("button img"))
	assert.equal(screenshots.length, 3)
	for (const image of screenshots) {
		const current = image.closest("button")?.getAttribute("aria-label") === "Next screenshot"
		assert.equal(image.getAttribute("loading"), current ? "eager" : "lazy")
		assert.ok(image.getAttribute("alt"))
	}
	const click = async (selector: string) => {
		const button = host.querySelector<HTMLButtonElement>(selector)
		assert.ok(button, selector)
		await act(async () => button.click())
	}
	const check = (name: string) => {
		assert.equal(
			host.querySelector('[aria-label="Next screenshot"] img')?.getAttribute("alt"),
			name,
		)
		assert.ok(host.querySelector("button[aria-pressed=true]")?.textContent?.includes(name))
	}
	check("Find a match")
	await click('[aria-label="Show Pick one together"]')
	check("Pick one together")
	await click('[aria-label="Next screenshot"]')
	check("Invite friends")
	await click('[aria-label="Show Pick one together"]')
	check("Pick one together")
	await click("button[aria-pressed]:nth-child(2)")
	check("Vote in private")
} finally {
	await act(async () => root.unmount())
	await browser.happyDOM.close()
}

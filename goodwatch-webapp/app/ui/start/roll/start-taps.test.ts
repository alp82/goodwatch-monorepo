import assert from "node:assert/strict"
import { test } from "node:test"
import "../test-dom.ts"
import { START_TAPS, replayStartTaps } from "./start-taps.ts"

test("the first tap waits through hydration and reaches the live button once", () => {
	document.body.innerHTML =
		"<button data-start-dice><span>Roll</span></button><button data-account-key>Menu</button><button>Other</button>"
	const [dice, menu, other] = document.querySelectorAll("button")
	const seen: EventTarget[] = []
	const observe = (e: Event) => {
		if (e.target) seen.push(e.target)
	}
	document.addEventListener("pointerdown", observe, true)
	document.addEventListener("click", observe, true)
	new Function("window", START_TAPS)(window)
	try {
		const down = new window.Event("pointerdown", { bubbles: true, cancelable: true })
		assert.ok(dice.dispatchEvent(down))
		assert.deepEqual(seen, [])
		menu.click()
		assert.equal(menu.getAttribute("aria-busy"), "true")
		menu.click()
		assert.equal(menu.hasAttribute("aria-busy"), false)
		other.click()
		dice.querySelector("span")?.click()
		assert.ok(dice.hasAttribute("data-busy"))
		assert.deepEqual(seen, [other])
		replayStartTaps()
		replayStartTaps()
		assert.equal(dice.hasAttribute("data-busy"), false)
		assert.deepEqual(seen, [other, dice])
		menu.click()
		assert.deepEqual(seen, [other, dice, menu])
	} finally {
		document.removeEventListener("pointerdown", observe, true)
		document.removeEventListener("click", observe, true)
		document.body.replaceChildren()
	}
})

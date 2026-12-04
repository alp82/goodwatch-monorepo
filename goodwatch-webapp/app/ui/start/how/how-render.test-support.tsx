// Run by how-render.test.ts through vite-node: How it works in the server's HTML, and Try it's hand-off to the dice
// in happy-dom.
import assert from "node:assert/strict"
import { Window } from "happy-dom"
import { renderToString } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { HowItWorksCorner } from "./HowItWorksCorner"
import { bringToDice } from "./hand-off"

const html = renderToString(
	<MemoryRouter>
		<HowItWorksCorner />
	</MemoryRouter>,
)

// Try it: back to the page's top, the dice takes the focus.
const browser = new Window({
	url: "https://goodwatch.app/",
	width: 390,
	height: 844,
})
const doc = browser.document as unknown as Document
const scrolled: unknown[] = []
browser.scrollTo = ((options: unknown) => {
	scrolled.push(options)
}) as typeof browser.scrollTo
doc.body.innerHTML = `
	<section class="start-stage roll-stage">
		<button id="dice" data-start-dice="">Roll again</button>
	</section>`
bringToDice(doc)
assert.equal(doc.activeElement?.id, "dice")
assert.deepEqual(scrolled.at(-1), { top: 0, behavior: "smooth" })
// A page without the dice: nothing happens.
doc.body.innerHTML = "<main></main>"
bringToDice(doc)
assert.equal(scrolled.length, 1)
await browser.happyDOM.close()

console.log(`__HOW_RENDER__${JSON.stringify({ html })}`)

import assert from "node:assert/strict"
import { Window } from "happy-dom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { TalkText } from "./TalkText"

const browser = new Window()
const container = browser.document.createElement("div")
browser.document.body.append(container)
let requests = 0
Object.assign(globalThis, {
	window: browser,
	document: browser.document,
	IS_REACT_ACT_ENVIRONMENT: true,
	fetch: async (url: string) => {
		assert.equal(url, "/api/talk/reveal?target=post%3A2&scope=episode")
		return ++requests === 1
			? new Response(null, { status: 503 })
			: Response.json({ text: "The ending" })
	},
})
const root = createRoot(container as unknown as HTMLElement)
await act(async () =>
	root.render(
		<>
			<TalkText scope="title" target="post:1" spoiler text={"An author's\nreview"} />
			<TalkText scope="episode" target="post:2" spoiler={false} cover="Watch first" text={null} />
			<TalkText scope="title" target="post:3" spoiler={false} text="No surprises" />
		</>,
	),
)
const covers = container.querySelectorAll<import("happy-dom").HTMLElement>("[data-spoil]")
assert.equal(covers.length, 2)
const [local, remote] = covers
assert.equal(local.getAttribute("aria-label"), "Spoiler. Press to show it.")
assert.equal(local.firstElementChild?.getAttribute("aria-hidden"), "true")
assert.equal(remote.textContent, "")
assert.equal(container.lastElementChild?.textContent, "No surprises")
await act(async () => local.click())
assert.equal(local.getAttribute("aria-pressed"), "true")
assert.equal(local.firstElementChild?.getAttribute("aria-hidden"), "false")
assert.equal(local.textContent, "An author's\nreview")
await act(async () => {
	local.dispatchEvent(new browser.KeyboardEvent("keydown", { key: " ", bubbles: true }))
})
assert.equal(local.hasAttribute("data-shown"), false)
assert.equal(requests, 0)
await act(async () => remote.click())
assert.match(container.textContent, /try again/)
assert.equal(remote.hasAttribute("data-shown"), false)
await act(async () => remote.click())
assert.equal(remote.textContent, "The ending")
assert.ok(remote.hasAttribute("data-shown"))
await act(async () => remote.click())
assert.equal(remote.hasAttribute("data-shown"), false)
await act(async () => remote.click())
assert.equal(requests, 2)
await act(async () => root.unmount())
console.log("__TALK_SPOILERS_OK__")

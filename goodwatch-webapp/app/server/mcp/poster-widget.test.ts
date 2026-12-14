import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { Window } from "happy-dom"
import { posterGridHtml } from "./poster-grid.server.ts"

const origin = "https://goodwatch.app"
const title = { id: "movie:603", name: "The Matrix", url: origin + "/movie/603" }
const person = { person_id: 1, name: "Actor", url: origin + "/person/1" }

// Exercise the shipped script. Happy DOM has no layout engine, so stand in for the
// measured article height and flush animation frames explicitly.
function widget(globals = false) {
	const window = new Window()
	const { document } = window
	document.write(posterGridHtml(origin))
	const root = document.getElementById("gw")!
	document.documentElement.getBoundingClientRect = () =>
		new window.DOMRect(0, 0, window.innerWidth, root.hasChildNodes() ? 120 : 0)
	const heights: number[] = []
	const intrinsic: number[] = []
	const frames: (() => void)[] = []
	window.postMessage = (message) => {
		const data = message as { method: string; params: { height: number } }
		if (data.method === "ui/notifications/size-changed") heights.push(data.params.height)
	}
	if (globals)
		Object.assign(window, {
			openai: {
				toolOutput: { items: [] },
				notifyIntrinsicHeight: (height: number) => intrinsic.push(height),
			},
		})
	runInNewContext(document.querySelector("script")!.textContent, {
		window,
		document,
		URL,
		ResizeObserver: window.ResizeObserver,
		setTimeout: () => {},
		requestAnimationFrame: (fn: () => void) => frames.push(fn),
	})
	function send(message: object) {
		window.dispatchEvent(
			new window.MessageEvent("message", {
				source: window,
				data: { jsonrpc: "2.0", ...message },
			}),
		)
	}
	function result(toolOutput: object) {
		if (globals)
			window.dispatchEvent(
				new window.CustomEvent("openai:set_globals", {
					detail: { globals: { toolOutput } },
				}),
			)
		else send({ method: "ui/notifications/tool-result", params: { structuredContent: toolOutput } })
	}
	return {
		root,
		heights,
		intrinsic,
		send,
		result,
		flush: () => frames.splice(0).forEach((fn) => fn()),
	}
}

test("MCP size follows rendered cards, empty results and explicit messages", async () => {
	const host = widget()
	host.send({ id: 1, result: {} })
	await new Promise<void>((resolve) => setImmediate(resolve))
	for (const [layout, output] of [
		["grid", { items: [title] }],
		["pick", { pick: { title } }],
		["people", { items: [person] }],
		["grid", { person, items: [] }],
		["message", { status: "quota_exceeded", items: [], message: "Used up." }],
		["message", { items: [], message: "No neighbors available." }],
	] as const) {
		host.result(output)
		host.flush()
		assert.equal(host.root.getAttribute("data-layout"), layout)
		if ("message" in output) assert.ok(host.root.textContent.includes(output.message))
		assert.equal(host.heights.at(-1), 120)
		host.result({ items: [] })
		host.flush()
		assert.equal(host.root.childNodes.length, 0)
		assert.equal(host.heights.at(-1), 0)
	}
})

test("ChatGPT globals resize immediately before ui/initialize resolves", async () => {
	const host = widget(true)
	host.flush()
	host.result({ items: [title] })
	host.flush()
	host.result({ items: [] })
	host.flush()
	assert.equal(host.root.childNodes.length, 0)
	assert.deepEqual(host.intrinsic, [0, 120, 0])
	host.send({ id: 1, result: {} })
	await new Promise<void>((resolve) => setImmediate(resolve))
	host.flush()
	assert.deepEqual(host.heights, [0])
})

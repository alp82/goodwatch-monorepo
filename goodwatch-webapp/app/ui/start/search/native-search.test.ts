import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { NATIVE_SEARCH_KEY, NATIVE_SEARCH_SCRIPT } from "./native-search.ts"

function browser() {
	const listeners = new Map<string, (event: unknown) => void>()
	const frames: (() => void)[] = []
	const tasks = new Map<number, { run: () => void; delay: number }>()
	let next = 0
	const window: Record<string, unknown> = {
		location: { pathname: "/" },
		requestAnimationFrame: (run: () => void) => frames.push(run),
		addEventListener: (type: string, handler: (event: unknown) => void, capture: boolean) => {
			assert.equal(capture, true)
			listeners.set(type, handler)
		},
		removeEventListener: (type: string) => listeners.delete(type),
	}
	const context = {
		window,
		setTimeout: (run: () => void, delay: number) => {
			tasks.set(++next, { run, delay })
			return next
		},
		clearTimeout: (id: number) => tasks.delete(id),
	}
	runInNewContext(NATIVE_SEARCH_SCRIPT, context)
	const finish = () => (window[NATIVE_SEARCH_KEY] as { finish(): boolean }).finish()
	const send = (
		type: string,
		id = "start-search-input",
		inside = true,
		submitButton = false,
		nav: unknown = null,
	) => {
		let stopped = false
		let prevented = false
		listeners.get(type)?.({
			type,
			target: {
				id,
				closest: (selector: string) =>
					selector === "form.start-bar"
						? inside
							? {}
							: null
						: selector === ".start-pill-go"
							? submitButton
								? {}
								: null
							: nav,
			},
			stopPropagation: () => {
				stopped = true
			},
			preventDefault: () => {
				prevented = true
			},
		})
		return { stopped, prevented }
	}
	return {
		listeners,
		window,
		context,
		finish,
		send,
		paint: () => {
			for (const fn of frames.splice(0)) fn()
			for (const [id, task] of tasks)
				if (!task.delay) {
					tasks.delete(id)
					task.run()
				}
		},
	}
}

test("native field events paint without synchronously hydrating; unrelated controls are untouched", () => {
	const b = browser()
	for (const type of [
		"pointerdown",
		"pointerup",
		"touchstart",
		"touchend",
		"click",
		"focusin",
		"keydown",
		"input",
		"textInput",
		"compositionstart",
		"compositionupdate",
		"compositionend",
		"paste",
		"cut",
		"copy",
		"change",
	])
		assert.deepEqual(b.send(type), { stopped: true, prevented: false })
	assert.deepEqual(b.send("click", "other", false), { stopped: false, prevented: false })
	assert.deepEqual(b.send("click", "preset"), { stopped: false, prevented: false })
	assert.deepEqual(b.send("click", "submit", true, true), { stopped: true, prevented: false })
	assert.equal(b.finish(), false)
	assert.equal(b.listeners.size, 0)
	assert.equal(b.window[NATIVE_SEARCH_KEY], undefined)
})

test("a native submit is held once for the real handler, including Enter before hydration", () => {
	const b = browser()
	assert.deepEqual(b.send("submit", "form"), { stopped: true, prevented: true })
	assert.deepEqual(b.send("submit", "form"), { stopped: true, prevented: true })
	assert.equal(b.finish(), true)
	assert.equal(b.listeners.size, 0)
})

test("executing the inline bootstrap twice preserves the original handoff", () => {
	const b = browser()
	const store = b.window[NATIVE_SEARCH_KEY]
	b.send("submit", "form")
	runInNewContext(NATIVE_SEARCH_SCRIPT, b.context)
	assert.equal(b.window[NATIVE_SEARCH_KEY], store)
	assert.equal(b.finish(), true)
})

function menu() {
	const attributes = new Map<string, string>([["aria-expanded", "false"]])
	let clicks = 0
	return {
		isConnected: true,
		getAttribute: (key: string) => attributes.get(key) ?? null,
		hasAttribute: (key: string) => attributes.has(key),
		closest: () => null,
		setAttribute: (key: string, value: string) => attributes.set(key, value),
		removeAttribute: (key: string) => attributes.delete(key),
		click: () => {
			clicks++
		},
		attributes,
		clicks: () => clicks,
	}
}

test("an early navigation press gives feedback and runs once after hydration has painted", () => {
	const b = browser()
	const nav = menu()
	assert.deepEqual(b.send("pointerdown", "menu", false, false, nav), {
		stopped: true,
		prevented: false,
	})
	assert.ok(nav.attributes.has("data-replay-pending"))
	assert.deepEqual(b.send("click", "menu", false, false, nav), { stopped: true, prevented: true })
	b.finish()
	assert.equal(nav.clicks(), 0)
	assert.equal(nav.attributes.has("data-replay-pending"), false)
	b.paint()
	assert.equal(nav.clicks(), 1)
	b.paint()
	assert.equal(nav.clicks(), 1)
})

test("a second waiting toggle cancels the first, and navigation away forgets a waiting press", () => {
	const b = browser()
	const nav = menu()
	b.send("click", "menu", false, false, nav)
	b.send("click", "menu", false, false, nav)
	b.finish()
	b.paint()
	assert.equal(nav.clicks(), 0)
	const c = browser()
	c.send("click", "menu", false, false, nav)
	c.finish()
	;(c.window.location as { pathname: string }).pathname = "/discover"
	c.paint()
	assert.equal(nav.clicks(), 0)
})

test("a field press cancels an older waiting navigation action", () => {
	const b = browser()
	const nav = menu()
	b.send("click", "menu", false, false, nav)
	b.send("pointerdown")
	b.finish()
	b.paint()
	assert.equal(nav.clicks(), 0)
})

test("the native search button retains its search-button attribution", () => {
	const b = browser()
	b.send("click", "submit", true, true)
	assert.equal((b.window[NATIVE_SEARCH_KEY] as { trigger: string }).trigger, "search_button")
	b.send("submit", "form")
	assert.equal(b.finish(), true)
})

test("the caller can replay updates inside a hydration-safe transition", () => {
	const b = browser()
	const nav = menu()
	let wrapped = false
	b.send("click", "menu", false, false, nav)
	const store = b.window[NATIVE_SEARCH_KEY] as {
		finish(replay: (run: () => void) => void): boolean
	}
	store.finish((run) => {
		wrapped = true
		run()
	})
	assert.equal(wrapped, false)
	b.paint()
	assert.equal(wrapped, true)
	assert.equal(nav.clicks(), 1)
})

test("document selection changes stay native while the search owns focus", () => {
	const b = browser()
	b.window.document = {
		activeElement: {
			id: "start-search-input",
			closest: (selector: string) => (selector === "form.start-bar" ? {} : null),
		},
	}
	assert.deepEqual(b.send("selectionchange", "document", false), {
		stopped: true,
		prevented: false,
	})
	b.finish()
})

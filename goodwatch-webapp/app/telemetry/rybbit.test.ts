import assert from "node:assert/strict"
import { test } from "node:test"
import { PRODUCT_EVENTS } from "./product-events.ts"
import { captureRybbit, identifyRybbit, fitProperties } from "./rybbit.ts"
import { mcpProperties, rybbitRequests } from "./rybbit.server.ts"

test("all custom events preserve names and member references across transports", () => {
	const calls: unknown[] = []
	const browser = {
		location: { hostname: "goodwatch.app" },
		localStorage: { getItem: (): string | null => null },
		rybbit: {
			identify: (...args: unknown[]) => calls.push(args),
			clearUserId: () => calls.push("clear"),
			event: (...args: unknown[]) => calls.push(args),
		},
	}
	Object.defineProperty(globalThis, "window", { value: browser, configurable: true })
	try {
		identifyRybbit("member", { name: "Alice" })
		assert.deepEqual(calls.shift(), ["member", { name: "Alice" }])
		for (const name of PRODUCT_EVENTS) {
			const props = { user_id: "member", is_guest: false, is_internal: false, score: 9 }
			captureRybbit(name, props)
			assert.deepEqual(calls.shift(), [name, props])
			const [request] = rybbitRequests("member", name, {
				...props,
				$session_id: "private",
				distinct_id: "member",
			})
			assert.equal(request.path, "track")
			assert.equal(request.body.user_id, "member")
			assert.equal(request.body.anonymous_id, "server:member")
			assert.ok("event_name" in request.body)
			assert.equal(request.body.event_name, name)
			assert.deepEqual(JSON.parse(request.body.properties), props)
		}
		identifyRybbit(null)
		assert.equal(calls.shift(), "clear")
		browser.localStorage.getItem = () => "true"
		captureRybbit("title opened", {})
		browser.localStorage.getItem = () => null
		browser.location.hostname = "localhost"
		captureRybbit("title opened", {})
		assert.equal(calls.length, 0)
	} finally {
		Reflect.deleteProperty(globalThis, "window")
	}
})
test("profile updates do not manufacture actions or alias the server IP", () => {
	const requests = rybbitRequests("member", "$set", { $set: { name: "Alice" } })
	assert.equal(requests.length, 1)
	assert.equal(requests[0].path, "identify")
	assert.ok("traits" in requests[0].body)
	assert.deepEqual(requests[0].body.traits, { name: "Alice" })
	assert.equal(requests[0].body.is_new_identify, false)
})
test("oversized values and raw tool data stay out of tracking requests", () => {
	assert.deepEqual(fitProperties({ id: "a", extra: "🎬".repeat(900), count: 2 }), {
		id: "a",
		count: 2,
	})
	assert.deepEqual(
		mcpProperties({
			$mcp_tool_name: "lookup",
			$mcp_parameters: "private",
			$mcp_response: "private",
			$mcp_error_message: "private",
			is_internal: false,
		}),
		{ source: "mcp", tool_name: "lookup", is_internal: false },
	)
})

import assert from "node:assert/strict"
import { test } from "node:test"

const { loadHydrationCode } = await import("./hydration-code.ts")

test("loads the code each matched route's handle names for its own loader data", async () => {
	const asked: unknown[] = []
	const loads = loadHydrationCode({
		__remixRouteModules: {
			root: { handle: { scripts: "after-paint" } },
			"routes/$type.$": {
				handle: {
					hydrationCode: (data: unknown) => {
						asked.push(data)
						return Promise.resolve("code")
					},
				},
			},
		},
		__remixContext: {
			state: { loaderData: { root: {}, "routes/$type.$": { page: "tropes-hub" } } },
		},
	})
	assert.deepEqual(asked, [{ page: "tropes-hub" }])
	assert.deepEqual(await Promise.all(loads), ["code"])
})

test("a page without lazy parts waits for nothing", () => {
	const loads = loadHydrationCode({
		__remixRouteModules: { "routes/$type.$": { handle: { hydrationCode: () => null } } },
		__remixContext: { state: { loaderData: { "routes/$type.$": { page: "place" } } } },
	})
	assert.equal(loads.length, 0)
	assert.equal(loadHydrationCode({}).length, 0)
})

test("a failed load doesn't fail the wait: lazy asks again when it renders", async () => {
	const loads = loadHydrationCode({
		__remixRouteModules: {
			"routes/$type.$": {
				handle: { hydrationCode: () => Promise.reject(new Error("stale chunk")) },
			},
		},
	})
	assert.deepEqual(await Promise.all(loads), [undefined])
})

import { test } from "node:test"
import assert from "node:assert/strict"
import { boundedFilterLoader } from "./filter-loader.server.ts"

test("canonical and data-only requests retain capacity; anonymous result identity includes locale, transport collapses", async () => {
	let calls = 0
	const loader = boundedFilterLoader(async () => ({ call: ++calls }))
	const request = (path: string, headers?: Record<string, string>) => ({
		request: new Request("http://localhost" + path, { headers }),
	})
	const a = await loader(request("/movies/top?year=2020", { "accept-language": "en-US" }))
	const b = await loader(
		request("/movies/top?year=2020&_data=routes%2Fx", { "accept-language": "en-US" }),
	)
	assert.deepEqual(a, b)
	const de = await loader(request("/movies/top?year=2020", { "accept-language": "de-DE" }))
	assert.notDeepEqual(de, a)
	for (let n = 0; n < 20; n++) await loader(request("/movies/top?_data=routes%2Fx"))
	assert.equal(calls, 22)
	const member = await loader(
		request("/movies/top?year=2020", { cookie: "gw.session_token=forged" }),
	)
	assert.notDeepEqual(member, a)
})

test("coalesced errors have independent Remix response bodies", async () => {
	const loader = boundedFilterLoader(async () => {
		throw new Response("fixture failure", { status: 404 })
	})
	const requests = Array.from({ length: 3 }, () =>
		loader({ request: new Request("http://localhost/movies/top?year=2021") }),
	)
	const results = await Promise.allSettled(requests)
	for (const result of results) {
		assert.equal(result.status, "rejected")
		if (result.status === "rejected")
			assert.equal(await (result.reason as Response).text(), "fixture failure")
	}
})

test("loader wiring detaches aborted callers while the shared computation retains its slot", async () => {
	await new Promise((resolve) => setTimeout(resolve, 1100))
	let finish!: (value: { ok: boolean }) => void
	const loader = boundedFilterLoader(
		async () =>
			new Promise<{ ok: boolean }>((resolve) => {
				finish = resolve
			}),
	)
	const controller = new AbortController()
	const pending = loader({
		request: new Request("http://localhost/movies/top?year=2022", { signal: controller.signal }),
	})
	await new Promise(setImmediate)
	controller.abort()
	await assert.rejects(pending)
	finish({ ok: true })
	await new Promise(setImmediate)
})

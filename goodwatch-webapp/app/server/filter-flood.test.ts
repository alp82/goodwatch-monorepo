import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { test } from "node:test"
import { createShedder, putShedderFirst } from "./overload-shed.server.ts"
import { putGateFirst } from "./browser-gate.server.ts"
import { createFilterFloodPolicy } from "./filter-flood.server.ts"

const chrome = "Mozilla/5.0 Chrome/154.0.0.0 Safari/537.36"
const head = (url = "/shows?with=genre:drama&year=2022") => ({
	method: "GET",
	url,
	headers: { "user-agent": chrome, "x-real-ip": "192.0.2.1" } as Record<string, string>,
})
test("distributed browser impersonators are rejected without DNS or rendering", async () => {
	let dns = 0,
		renders = 0,
		people = 0
	const policy = createFilterFloodPolicy({
		verify: async () => {
			dns++
			return "unverified"
		},
	})
	const server = createServer((_, res) => {
		renders++
		res.end("app")
	})
	const shedder = createShedder({ limits: { inFlight: 1, lagMs: 200 } })
	shedder.entered()
	putShedderFirst(server, shedder)
	putGateFirst(
		server,
		() => false,
		async () => {
			people++
			return null
		},
		policy,
	)
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
	try {
		const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
		for (const path of [
			"/shows?with=genre:drama",
			"/movies?year=2022",
			"/shows/top?with=genre:drama&year=2025",
			"/movies/top?with=mood:sad",
			"/all/top?with=genre:drama",
			"/all?love=dark",
			"/person/1-test?genre=Drama",
		]) {
			const response = await fetch(origin + path, { headers: { "user-agent": chrome } })
			assert.equal(response.status, 429)
			assert.equal(response.headers.get("retry-after"), "30")
			assert.equal(response.headers.get("cache-control"), "private, no-store")
			assert.match(await response.text(), /gw_browser=1/)
		}
		assert.deepEqual({ dns, renders, people }, { dns: 0, renders: 0, people: 0 })
		assert.equal(
			(await fetch(origin + "/shows?with=genre:drama", { headers: { cookie: "gw_browser=1" } }))
				.status,
			200,
		)
		assert.equal(renders, 1)
	} finally {
		server.closeAllConnections()
		server.close()
	}
})
test("normal pages, tracking, data navigation, members and browser cookies pass", async () => {
	const policy = createFilterFloodPolicy()
	for (const url of [
		"/",
		"/movie/603-the-matrix",
		"/shows",
		"/shows?utm_source=x",
		"/shows?with=x&_data=routes/shows",
		"/api/search?with=x",
	])
		assert.equal(await policy(head(url)), null)
	for (const cookie of [
		"gw_browser=1",
		"gw.session_token=test",
		"__Secure-gw.session_token=test",
	]) {
		const request = head()
		request.headers.cookie = cookie
		assert.equal(await policy(request), null)
	}
	const post = head()
	post.method = "POST"
	assert.equal(await policy(post), null)
})
test("crawler claims require the trusted restored address; verified crawlers and DNS uncertainty pass", async () => {
	for (const bot of ["google", "bing", "unknown", "unverified"] as const) {
		let address = ""
		const policy = createFilterFloodPolicy({
			env: { SEARCH_TRUSTED_IP_HEADER: "X-Real-Ip" },
			verify: async (ip) => {
				address = ip
				return bot
			},
		})
		const request = head()
		request.headers["user-agent"] = "Googlebot/2.1"
		request.headers["x-forwarded-for"] = "192.0.2.99"
		const result = await policy(request)
		assert.equal(address, "192.0.2.1")
		assert.equal(result === "crawler", bot !== "unverified")
		if (bot === "unverified")
			assert.equal(result && typeof result !== "string" && result.status, 429)
	}
	const noAddress = createFilterFloodPolicy({
		env: {},
		verify: async () => assert.fail("untrusted address"),
	})
	const request = head()
	request.headers["user-agent"] = "bingbot"
	assert.equal(await noAddress(request), "crawler")
})

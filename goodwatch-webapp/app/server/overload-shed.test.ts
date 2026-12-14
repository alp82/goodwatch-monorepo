// The overload shedder: who may be shed, when the process counts as overloaded, and what a real server answers.
import assert from "node:assert/strict"
import { subscribe } from "node:diagnostics_channel"
import { type IncomingMessage, type Server, createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { test } from "node:test"
import { markVerifiedCrawler } from "./verified-crawler.server.ts"
import {
	HOLD_MS,
	RETRY_AFTER_SECONDS,
	TICK_MS,
	CRAWLER_LAG_MS,
	createShedder,
	isOverloaded,
	isSheddable,
	putShedderFirst,
} from "./overload-shed.server.ts"

const SAFARI =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15"
const page = (url: string, headers: Record<string, string> = {}, method = "GET") => ({
	method,
	url,
	headers: { "user-agent": SAFARI, ...headers },
})

test("an anonymous page request without the script cookie may be shed", () => {
	assert.equal(isSheddable(page("/movie/11587-the-exorcist-iii")), true)
	assert.equal(isSheddable(page("/person/5086499-ross-saxon")), true)
	assert.equal(isSheddable(page("/discover?q=Adult+Only+Context")), true)
	assert.equal(isSheddable(page("/show/1-x", {}, "HEAD")), true)
	assert.equal(isSheddable(page("/", { cookie: "theme=dark" })), true)
	// Crawlers that name themselves but aren't search engines.
	for (const agent of [
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36 (compatible; Epochal-Search/1.0; +https://crawler.epochal.com)",
		"Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.3; +https://openai.com/gptbot)",
		"",
	])
		assert.equal(isSheddable(page("/movie/1-x", { "user-agent": agent })), true, agent)
})

test("a browser that ran the site's scripts, and a member, are never shed", () => {
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "a=b; gw_browser=1; c=d" })), false)
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "gw_browser=1" })), false)
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "gw.session_token=abc" })), false)
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "__Secure-gw.session_token=abc" })), false)
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "sb-abc-auth-token=x" })), false)
	// Not the cookie, only a similar name.
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "gw_browser=0" })), true)
	assert.equal(isSheddable(page("/movie/1-x", { cookie: "xgw_browser=1" })), true)
})

test("APIs, data requests, writes, health, share cards and crawler files are never shed", () => {
	for (const url of [
		"/api/award-marks",
		"/api/combined-search?q=dune",
		"/movie/1-x?_data=routes%2Fmovie",
		"/movie/1-x?tab=cast&_data=routes%2Fmovie",
		"/mcp",
		"/.well-known/oauth-authorization-server",
		"/og/person/1-x.jpg?brand=D2",
		"/robots.txt",
		"/sitemap.xml",
		"/sitemap-movies-1.xml",
		"/favicon-32x32.png",
		"/site.webmanifest",
		"/health/ready",
		"/health/live",
		// Files: the static handler passes some of them on to the app.
		"/assets/entry.client-BxYz12.js",
		"/build/client/assets/root-abc.css",
		"/apple-touch-icon.png",
		"/fonts/anton.woff2",
		"/locales/en.json?v=3",
	])
		assert.equal(isSheddable(page(url)), false, url)
	assert.equal(isSheddable(page("/movie/1-x", {}, "POST")), false)
	assert.equal(isSheddable({ method: "GET", url: undefined, headers: {} }), false)
})

test("a user agent alone exempts no one: claimed crawlers, link previews and monitors may be shed", () => {
	for (const agent of [
		"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
		"Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)",
		"facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
		"Uptime-Kuma/1.23.16",
	])
		assert.equal(isSheddable(page("/movie/1-x", { "user-agent": agent })), true, agent)
})

test("overloaded means a late event loop or too many requests in the app", () => {
	const limits = { lagMs: 200, inFlight: 64 }
	assert.equal(isOverloaded({ lagMs: 0, inFlight: 0 }, limits), false)
	assert.equal(isOverloaded({ lagMs: 199, inFlight: 63 }, limits), false)
	assert.equal(isOverloaded({ lagMs: 200, inFlight: 0 }, limits), true)
	assert.equal(isOverloaded({ lagMs: 0, inFlight: 64 }, limits), true)
})

function clockedShedder() {
	let time = 1_000
	const shedder = createShedder({
		now: () => time,
		limits: { lagMs: 200, inFlight: 3 },
	})
	return {
		shedder,
		advance(ms: number) {
			time += ms
		},
		// Ticks on time for this long.
		run(ms: number) {
			for (let at = 0; at < ms; at += TICK_MS) {
				time += TICK_MS
				shedder.tick()
			}
		},
	}
}
const BOT = page("/discover?q=fixture")
const BROWSER = page("/movie/1-x", { cookie: "gw_browser=1" })

test("a process that runs on time sheds nothing", () => {
	const { shedder, run } = clockedShedder()
	run(5_000)
	assert.equal(shedder.state.lagMs, 0)
	assert.equal(shedder.shouldShed(BOT), false)
	assert.equal(shedder.takeReport(), null)
})

test("after a stall, the backlog is shed for a while, and then requests are served again", () => {
	const { shedder, advance, run } = clockedShedder()
	run(1_000)
	// A 2 second stall: the requests that queued up meanwhile arrive before the late tick has run.
	advance(2_000)
	assert.equal(shedder.shouldShed(BOT), true)
	assert.equal(shedder.shouldShed(BROWSER), false)
	shedder.tick()
	assert.ok(shedder.state.lagMs >= 1_900)
	// Still shed while the delay decays and during the hold after it.
	run(HOLD_MS - TICK_MS)
	assert.equal(shedder.shouldShed(BOT), true)
	run(HOLD_MS + 2_000)
	assert.ok(shedder.state.lagMs < 200)
	assert.equal(shedder.shouldShed(BOT), false)
})

test("too many requests in the app shed the anonymous ones until the hold ends", () => {
	const { shedder, run } = clockedShedder()
	run(500)
	shedder.entered()
	shedder.entered()
	assert.equal(shedder.shouldShed(BOT), false)
	shedder.entered()
	assert.equal(shedder.shouldShed(BOT), true)
	assert.equal(shedder.shouldShed(BROWSER), false)
	shedder.left()
	shedder.left()
	shedder.left()
	run(HOLD_MS - 200)
	assert.equal(shedder.shouldShed(BOT), true)
	run(400)
	assert.equal(shedder.shouldShed(BOT), false)
})

test("the report counts what was shed and resets", () => {
	const { shedder, advance } = clockedShedder()
	advance(1_000)
	shedder.tick()
	shedder.shed()
	shedder.shed()
	const report = shedder.takeReport()
	assert.equal(report?.shed, 2)
	assert.ok((report?.maxLagMs ?? 0) >= 900)
	assert.equal(shedder.takeReport(), null)
})

// A real server whose app holds "/slow" until "/release". Set up per test, so that the pure tests above run where
// listening is not allowed.
async function heldServer() {
	const shedder = createShedder({ limits: { lagMs: 10_000, inFlight: 1 } })
	let release: () => void = () => {}
	const server = createServer((request, response) => {
		if (request.url === "/slow") {
			release = () => response.end("slow page")
			return
		}
		if (request.url === "/release") {
			release()
			return response.end("released")
		}
		response.end(`app ${request.url}`)
	})
	putShedderFirst(server, shedder)
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject)
		server.listen(0, "127.0.0.1", resolve)
	})
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
	return { shedder, server, base }
}

test("on a real server: the busy page goes to the anonymous request while the app is full, the rest is served", async (t) => {
	const { shedder: inFlightLimit, server, base } = await heldServer()
	t.after(() => {
		server.closeAllConnections()
		server.close()
	})
	const fetchAs = (path: string, headers: Record<string, string> = {}) =>
		fetch(base + path, { headers: { "user-agent": SAFARI, ...headers } })
	assert.equal(await (await fetchAs("/movie/1-x")).text(), "app /movie/1-x")
	// One request held in the app fills it.
	const slow = fetchAs("/slow", { cookie: "gw_browser=1" })
	await new Promise((resolve) => setTimeout(resolve, 50))
	const busy = await fetchAs("/movie/2-y")
	assert.equal(busy.status, 503)
	assert.equal(busy.headers.get("retry-after"), String(RETRY_AFTER_SECONDS))
	assert.equal(busy.headers.get("cache-control"), "private, no-store")
	assert.equal(busy.headers.get("x-robots-tag"), "noindex")
	assert.equal(busy.headers.get("gw-overload"), "shed")
	const body = await busy.text()
	assert.match(body, /gw_browser=1/)
	assert.match(body, /location\.reload\(\)/)
	assert.ok(Buffer.byteLength(body) < 1_000)
	// A browser with the cookie, a member, an API call and a health check still reach the app.
	assert.equal((await fetchAs("/movie/2-y", { cookie: "gw_browser=1" })).status, 200)
	assert.equal((await fetchAs("/movie/2-y", { cookie: "gw.session_token=t" })).status, 200)
	assert.equal((await fetchAs("/api/award-marks")).status, 200)
	assert.equal((await fetchAs("/health/live")).status, 200)
	await fetchAs("/release", { cookie: "gw_browser=1" })
	assert.equal((await slow).status, 200)
	await new Promise((resolve) => setTimeout(resolve, 20))
	assert.equal(inFlightLimit.state.inFlight, 0)
})

test("a request whose client left before it was handed on is neither served nor counted", async () => {
	const shedder = createShedder({ limits: { lagMs: 10_000, inFlight: 1 } })
	let served = 0
	const late = createServer(() => {
		served++
	})
	putShedderFirst(late, shedder)
	// Like the page cache: an outer wrapper that hands the request on after a wait.
	const inner = late.listeners("request")
	late.removeAllListeners("request")
	late.on("request", (request, response) => {
		setTimeout(() => {
			for (const listener of inner) Reflect.apply(listener, late, [request, response])
		}, 100)
	})
	await new Promise<void>((resolve, reject) => {
		late.once("error", reject)
		late.listen(0, "127.0.0.1", resolve)
	})
	const address = `http://127.0.0.1:${(late.address() as AddressInfo).port}`
	try {
		for (let i = 0; i < 3; i++) {
			const abort = new AbortController()
			const gone = fetch(`${address}/movie/${i}-x`, {
				headers: { cookie: "gw_browser=1" },
				signal: abort.signal,
			}).catch(() => null)
			await new Promise((resolve) => setTimeout(resolve, 20))
			abort.abort()
			await gone
		}
		await new Promise((resolve) => setTimeout(resolve, 200))
		assert.equal(served, 0)
		assert.equal(shedder.state.inFlight, 0)
		assert.equal(shedder.shouldShed(page("/movie/9-z")), false)
	} finally {
		late.closeAllConnections()
		late.close()
	}
})

test("isolated stalls do not refuse first-time canonical visitors at healthy concurrency", () => {
	let time = 1000
	const shedder = createShedder({ now: () => time, limits: { lagMs: 200, inFlight: 64 } })
	for (let n = 0; n < 13; n++) shedder.entered()
	time += 600
	shedder.tick()
	for (const url of [
		"/movie/1-example",
		"/show/2-example",
		"/person/3-example",
		"/movies",
		"/awards",
	]) {
		assert.equal(shedder.shouldShed(page(url)), false, url)
	}
})

test("canonical lag reserve stays bounded by slots and starts, without changing hard caps", () => {
	let time = 1000
	const shedder = createShedder({ now: () => time, limits: { lagMs: 200, inFlight: 64 } })
	time += 600
	shedder.tick()
	for (let n = 0; n < 31; n++) shedder.entered()
	assert.equal(shedder.shouldShed(page("/movie/fixture?utm_source=search")), false)
	shedder.entered()
	assert.equal(shedder.shouldShed(page("/show/fixture")), true)
	for (let n = 0; n < 32; n++) shedder.left()
	for (let n = 0; n < 31; n++) assert.equal(shedder.shouldShed(page("/movie/fixture")), false)
	assert.equal(shedder.shouldShed(page("/movie/fixture")), true)
	time += 125
	assert.equal(shedder.shouldShed(page("/movie/fixture")), false)
	assert.equal(shedder.shouldShed(page("/movie/fixture")), true)
	for (let n = 0; n < 64; n++) shedder.entered()
	assert.equal(shedder.shouldShed(page("/movie/fixture")), true)
	assert.deepEqual(shedder.limits, { lagMs: 200, inFlight: 64 })
})

test("real HTTP first visits get the canonical page during low-concurrency lag holds", async () => {
	let time = 1000
	const shedder = createShedder({ now: () => time, limits: { lagMs: 200, inFlight: 64 } })
	for (let n = 0; n < 13; n++) shedder.entered()
	time += 600
	shedder.tick()
	const server = createServer((_, response) =>
		response.end('<html><title>Canonical fixture</title><a href="/movie/fixture">Title</a></html>'),
	)
	putShedderFirst(server, shedder)
	await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
	try {
		const base = `http://localhost:${(server.address() as AddressInfo).port}`
		const response = await fetch(base + "/movie/fixture", { headers: { "user-agent": SAFARI } })
		assert.equal(response.status, 200)
		assert.equal(response.headers.get("gw-overload"), null)
		assert.match(await response.text(), /Canonical fixture/)
		const filtered = await fetch(base + "/discover?q=fixture", {
			headers: { "user-agent": SAFARI },
		})
		assert.equal(filtered.status, 503)
		await filtered.text()
	} finally {
		server.closeAllConnections()
		server.close()
	}
})

const GOOGLEBOT = page("/discover?trope=fixture", {
	"user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
})
const MEMBER = page("/person/1-x", { cookie: "__Secure-gw.session_token=abc" })

test("the crawler limit is the one measured from production stalls", () => {
	assert.equal(CRAWLER_LAG_MS, 1_000)
})

test("a verified crawler is served through a stall under the crawler limit; a claimed one is shed", () => {
	const { shedder, advance, run } = clockedShedder()
	run(1_000)
	// 990 ms late: past the anonymous limit, just under the crawler limit.
	advance(CRAWLER_LAG_MS - 10 + TICK_MS)
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), false)
	assert.equal(shedder.shouldShed(GOOGLEBOT), true)
	assert.equal(shedder.shouldShed(BOT), true)
	shedder.tick()
	run(HOLD_MS - TICK_MS)
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), false)
	assert.equal(shedder.shouldShed(GOOGLEBOT), true)
})

test("a verified crawler is shed at the crawler limit, for the hold, and then served again", () => {
	const { shedder, advance, run } = clockedShedder()
	run(1_000)
	// The next tick was due TICK_MS after the last one: the loop is now exactly CRAWLER_LAG_MS late.
	advance(CRAWLER_LAG_MS + TICK_MS)
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), true)
	shedder.tick()
	run(HOLD_MS - 200)
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), true)
	run(HOLD_MS + 2_000)
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), false)
})

test("a verified crawler is shed when the app is full, like everyone eligible", () => {
	const { shedder, run } = clockedShedder()
	run(500)
	shedder.entered()
	shedder.entered()
	shedder.entered()
	assert.equal(shedder.shouldShed(GOOGLEBOT, true), true)
})

test("signed-in members and browsers that ran the scripts are never shed, whatever the lag", () => {
	const { shedder, advance, run } = clockedShedder()
	run(1_000)
	advance(3_000)
	assert.equal(shedder.shouldShed(MEMBER), false)
	assert.equal(shedder.shouldShed(MEMBER, true), false)
	assert.equal(shedder.shouldShed(BROWSER), false)
	assert.equal(shedder.shouldShed(BOT), true)
})

test("on a real server: the edge module's verdict reaches the shedder", async (t) => {
	// 500 ms late on every request: past the anonymous limit, under the crawler limit.
	let time = 10_000
	const shedder = createShedder({ now: () => time, limits: { lagMs: 200, inFlight: 64 } })
	const server = createServer((request, response) => response.end(`app ${request.url}`))
	// Stands in for the edge module, which marks a request on the same channel, before any request listener runs.
	subscribe("http.server.request.start", (message) => {
		const { request } = message as { request: IncomingMessage }
		if (request.headers["x-test-verified"] === "1") markVerifiedCrawler(request)
	})
	putShedderFirst(server, shedder)
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
	t.after(() => {
		server.closeAllConnections()
		server.close()
	})
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
	const ask = (headers: Record<string, string>) =>
		fetch(`${base}/discover?trope=fixture`, { headers: { "user-agent": SAFARI, ...headers } })
	time += 600
	assert.equal((await ask({})).status, 503)
	assert.equal((await ask({ "x-test-verified": "1" })).status, 200)
})

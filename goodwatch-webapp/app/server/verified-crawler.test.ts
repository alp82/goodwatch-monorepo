// Cloudflare's verified-crawler verdict: which header values count, and that only a keyed request through the zone is
// marked, while the header itself never reaches the app.
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { test } from "node:test"
import { EDGE_KEY_HEADER, startEdgeClientAddress } from "./edge-client-address.server.ts"
import { requestJsonInMemory } from "./http-request.test-support.ts"
import {
	VERIFIED_BOT_HEADER,
	crawlerCategoryOf,
	isVerifiedCrawler,
} from "./verified-crawler.server.ts"

const EDGE = "172.70.1.2"
const VISITOR = "203.0.113.7"
const KEY = "k".repeat(40)

test("only a verified bot in a crawler category counts", () => {
	assert.equal(crawlerCategoryOf("v1;true;Search Engine Crawler"), "Search Engine Crawler")
	assert.equal(crawlerCategoryOf("v1;true;AI Search"), "AI Search")
	assert.equal(crawlerCategoryOf("v1;true;AI Assistant"), "AI Assistant")
	assert.equal(crawlerCategoryOf("v1;true;Page Preview"), "Page Preview")
	for (const value of [
		"v1;false;",
		"v1;false;Search Engine Crawler",
		"v1;true;",
		"v1;true;Search Engine Optimization",
		"v1;true;AI Crawler",
		"v1;true;Monitoring & Analytics",
		"v1;true;Search Engine Crawler;extra",
		"v2;true;Search Engine Crawler",
		"true",
		"",
	])
		assert.equal(crawlerCategoryOf(value), null, value)
	assert.equal(crawlerCategoryOf(undefined), null)
	assert.equal(crawlerCategoryOf(["v1;true;AI Search", "v1;true;AI Search"]), null)
})

test("on a server: a keyed request through the zone is marked, anything else is not, and the header is gone", async () => {
	const before = process.env.EDGE_ORIGIN_KEYS
	process.env.EDGE_ORIGIN_KEYS = KEY
	startEdgeClientAddress()
	if (before === undefined) delete process.env.EDGE_ORIGIN_KEYS
	else process.env.EDGE_ORIGIN_KEYS = before

	const server = createServer((request, response) => {
		response.end(
			JSON.stringify({
				verified: isVerifiedCrawler(request),
				header: request.headers[VERIFIED_BOT_HEADER] ?? null,
			}),
		)
	})
	const throughZone = [`X-Real-Ip: ${EDGE}`, `GW-Edge-Key: ${KEY}`, `CF-Connecting-IP: ${VISITOR}`]
	const googlebot =
		"User-Agent: Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
	const ask = (lines: string[]) => requestJsonInMemory(server, "/person/1-x", [googlebot, ...lines])

	assert.deepEqual(await ask([...throughZone, "GW-Verified-Bot: v1;true;Search Engine Crawler"]), {
		verified: true,
		header: null,
	})
	// The verdict says no, or names a category that isn't a crawler.
	assert.deepEqual(await ask([...throughZone, "GW-Verified-Bot: v1;false;"]), {
		verified: false,
		header: null,
	})
	assert.deepEqual(await ask([...throughZone, "GW-Verified-Bot: v1;true;AI Crawler"]), {
		verified: false,
		header: null,
	})
	// A user agent claim without a verdict.
	assert.deepEqual(await ask(throughZone), { verified: false, header: null })
	// A verdict without the zone's key, from a Cloudflare address: someone else's Worker.
	assert.deepEqual(
		await ask([
			`X-Real-Ip: ${EDGE}`,
			`CF-Connecting-IP: ${VISITOR}`,
			"GW-Verified-Bot: v1;true;Search Engine Crawler",
		]),
		{ verified: false, header: null },
	)
	// A verdict sent straight to the origin, even with a guessed key.
	assert.deepEqual(
		await ask([
			`X-Real-Ip: ${VISITOR}`,
			`${EDGE_KEY_HEADER}: ${KEY}`,
			"GW-Verified-Bot: v1;true;Search Engine Crawler",
		]),
		{ verified: false, header: null },
	)
})

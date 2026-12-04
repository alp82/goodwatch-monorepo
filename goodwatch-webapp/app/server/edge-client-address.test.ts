// The visitor's address behind Cloudflare: which requests count as coming through GoodWatch's zone, what is rewritten,
// and what Node's request listeners and Remix receive.
import { createRemixRequest } from "@remix-run/express/dist/server.js"
import { installGlobals } from "@remix-run/node"
import assert from "node:assert/strict"
import type { IncomingHttpHeaders, RequestListener } from "node:http"
import { createServer } from "node:http"
import { test } from "node:test"
import {
	EDGE_KEY_HEADER,
	edgeKeys,
	isCloudflareAddress,
	restoreClientAddress,
	sanitizeRequest,
	startEdgeClientAddress,
	unknownAddressKind,
} from "./edge-client-address.server.ts"
import { requestJsonInMemory } from "./http-request.test-support.ts"
import { renderMetrics } from "./metrics/registry.server.ts"

const EDGE_V4 = "172.70.1.2"
const EDGE_V6 = "2a06:98c0:3600::103"
const VISITOR = "203.0.113.7"
const KEY = "k".repeat(40)
const OLD_KEY = "o".repeat(40)
const KEYS = edgeKeys(`${KEY}, ${OLD_KEY}`)

const fromZone = (extra: IncomingHttpHeaders = {}): IncomingHttpHeaders => ({
	"x-real-ip": EDGE_V4,
	"x-forwarded-for": EDGE_V4,
	"cf-connecting-ip": VISITOR,
	[EDGE_KEY_HEADER]: KEY,
	...extra,
})

test("Cloudflare's ranges, IPv4, IPv6 and the mapped form", () => {
	assert.equal(isCloudflareAddress(EDGE_V4), true)
	assert.equal(isCloudflareAddress(`::ffff:${EDGE_V4}`), true)
	assert.equal(isCloudflareAddress(EDGE_V6), true)
	assert.equal(isCloudflareAddress("2606:4700:10::ac43:1"), true)
	assert.equal(isCloudflareAddress(VISITOR), false)
	assert.equal(isCloudflareAddress("10.0.0.21"), false)
	assert.equal(isCloudflareAddress("not an address"), false)
	assert.equal(isCloudflareAddress(""), false)
})

test("keys shorter than 32 characters are ignored", () => {
	assert.equal(edgeKeys(undefined).length, 0)
	assert.equal(edgeKeys("").length, 0)
	assert.equal(edgeKeys("short").length, 0)
	assert.equal(edgeKeys(`short,${KEY}`).length, 1)
	assert.equal(KEYS.length, 2)
})

test("through the zone, the headers name the visitor and the key is removed", () => {
	const headers = fromZone({ "true-client-ip": "198.51.100.1" })
	assert.equal(restoreClientAddress(headers, KEYS), "cloudflare")
	assert.equal(headers["x-real-ip"], VISITOR)
	assert.equal(headers["x-forwarded-for"], VISITOR)
	assert.equal(headers["cf-connecting-ip"], undefined)
	assert.equal(headers["true-client-ip"], undefined)
	assert.equal(headers[EDGE_KEY_HEADER], undefined)
})

test("the second key works during a rotation", () => {
	const headers = fromZone({ [EDGE_KEY_HEADER]: OLD_KEY })
	assert.equal(restoreClientAddress(headers, KEYS), "cloudflare")
	assert.equal(headers["x-real-ip"], VISITOR)
})

test("an IPv6 visitor through an IPv6 edge keeps the canonical address", () => {
	const headers = fromZone({
		"x-real-ip": EDGE_V6,
		"cf-connecting-ip": "2001:DB8:0:0::1",
	})
	assert.equal(restoreClientAddress(headers, KEYS), "cloudflare")
	assert.equal(headers["x-real-ip"], "2001:db8::1")
})

test("from Cloudflare's ranges without the zone's key (another account's Worker), nothing is restored", () => {
	for (const key of [undefined, "", "wrong".repeat(10), `${KEY}x`, `${KEY}, ${KEY}`]) {
		const headers = fromZone()
		if (key === undefined) Reflect.deleteProperty(headers, EDGE_KEY_HEADER)
		else headers[EDGE_KEY_HEADER] = key
		assert.equal(restoreClientAddress(headers, KEYS), "unkeyed")
		assert.equal(headers["x-real-ip"], EDGE_V4)
		assert.equal(headers["x-forwarded-for"], EDGE_V4)
		assert.equal(headers["cf-connecting-ip"], undefined)
		assert.equal(headers[EDGE_KEY_HEADER], undefined)
	}
})

test("without configured keys, nothing is restored", () => {
	const headers = fromZone()
	assert.equal(restoreClientAddress(headers, []), "unkeyed")
	assert.equal(headers["x-real-ip"], EDGE_V4)
	assert.equal(headers["cf-connecting-ip"], undefined)
})

test("a direct client can't name its own address, even with the right key", () => {
	const headers = fromZone({
		"x-real-ip": VISITOR,
		"x-forwarded-for": VISITOR,
		"cf-connecting-ip": "198.51.100.9",
		"true-client-ip": "198.51.100.10",
	})
	assert.equal(restoreClientAddress(headers, KEYS), "direct")
	assert.equal(headers["x-real-ip"], VISITOR)
	assert.equal(headers["x-forwarded-for"], VISITOR)
	assert.equal(headers["cf-connecting-ip"], undefined)
	assert.equal(headers["true-client-ip"], undefined)
	assert.equal(headers[EDGE_KEY_HEADER], undefined)
})

test("through the zone without a usable CF-Connecting-IP, the headers stay as they are", () => {
	for (const value of [undefined, "", "garbage", `${VISITOR}, 198.51.100.2`]) {
		const headers = fromZone()
		if (value === undefined) Reflect.deleteProperty(headers, "cf-connecting-ip")
		else headers["cf-connecting-ip"] = value
		assert.equal(restoreClientAddress(headers, KEYS), "invalid")
		assert.equal(headers["x-real-ip"], EDGE_V4)
		assert.equal(headers["cf-connecting-ip"], undefined)
	}
})

test("without a single connecting address, nothing is trusted", () => {
	for (const real of [undefined, `${EDGE_V4}, ${VISITOR}`]) {
		const headers = fromZone()
		if (real === undefined) Reflect.deleteProperty(headers, "x-real-ip")
		else headers["x-real-ip"] = real
		assert.equal(restoreClientAddress(headers, KEYS), "unknown")
		assert.equal(headers["cf-connecting-ip"], undefined)
		assert.equal(headers[EDGE_KEY_HEADER], undefined)
	}
})

test("sanitization publishes a copy and strips edge headers when restoration is off", () => {
	const original = Object.freeze(fromZone({ "true-client-ip": "198.51.100.10" }))
	const through = { headers: original }
	assert.equal(sanitizeRequest(through, KEYS, true), "cloudflare")
	assert.deepEqual(through.headers, {
		"x-real-ip": VISITOR,
		"x-forwarded-for": VISITOR,
	})

	const off = { headers: original }
	assert.equal(sanitizeRequest(off, KEYS, false), null)
	assert.deepEqual(off.headers, {
		"x-real-ip": EDGE_V4,
		"x-forwarded-for": EDGE_V4,
	})
	assert.equal(original[EDGE_KEY_HEADER], KEY)
	assert.equal(original["cf-connecting-ip"], VISITOR)
})

test("Node request listeners and the Remix Express adapter only receive sanitized headers", async () => {
	// Express is installed by remix-serve and has no type declarations in this app.
	const express = (
		(await import(
			// @ts-expect-error -- no declaration file for express
			"express"
		)) as { default: () => RequestListener & { use(handler: RequestListener): void } }
	).default
	installGlobals()
	const before = process.env.EDGE_ORIGIN_KEYS
	const previousRestore = process.env.EDGE_CLIENT_ADDRESS
	process.env.EDGE_ORIGIN_KEYS = KEY
	delete process.env.EDGE_CLIENT_ADDRESS
	startEdgeClientAddress()
	if (before === undefined) delete process.env.EDGE_ORIGIN_KEYS
	else process.env.EDGE_ORIGIN_KEYS = before
	if (previousRestore !== undefined) process.env.EDGE_CLIENT_ADDRESS = previousRestore

	const names = [
		EDGE_KEY_HEADER,
		"cf-connecting-ip",
		"true-client-ip",
		"x-real-ip",
		"x-forwarded-for",
		"x-fixture",
		"gw-cache-identity",
	]
	const readHeaders = (read: (name: string) => string | string[] | null | undefined) =>
		Object.fromEntries(names.map((name) => [name, read(name) ?? null]))

	const app = express()
	const server = createServer(app)
	// Express initializes the same request properties that remix-serve uses.
	app.use((request, response) => {
		const remix = createRemixRequest(request, response)
		response.end(
			JSON.stringify({
				node: readHeaders((name) => request.headers[name]),
				remix: readHeaders((name) => remix.headers.get(name)),
			}),
		)
	})

	const common = [
		`X-Real-Ip: ${EDGE_V4}`,
		`X-Forwarded-For: ${EDGE_V4}`,
		"True-Client-IP: 198.51.100.10",
		"true-client-ip: 198.51.100.11",
		"X-Fixture: first",
		"x-fixture: second",
		"GW-Cache-Identity: anon;US;en",
	]
	const expectedPeer = {
		[EDGE_KEY_HEADER]: null,
		"cf-connecting-ip": null,
		"true-client-ip": null,
		"x-real-ip": EDGE_V4,
		"x-forwarded-for": EDGE_V4,
		"x-fixture": "first, second",
		"gw-cache-identity": "anon;US;en",
	}
	for (const ambiguous of [
		[`GW-Edge-Key: ${KEY}`, `gw-edge-key: ${KEY}`, `CF-Connecting-IP: ${VISITOR}`],
		[`GW-Edge-Key: ${KEY}`, `CF-Connecting-IP: ${VISITOR}`, "cf-connecting-ip: 198.51.100.9"],
	]) {
		assert.deepEqual(await requestJsonInMemory(server, "/", [...common, ...ambiguous]), {
			node: expectedPeer,
			remix: expectedPeer,
		})
	}
	const trusted = {
		...expectedPeer,
		"x-real-ip": VISITOR,
		"x-forwarded-for": VISITOR,
	}
	assert.deepEqual(
		await requestJsonInMemory(server, "/", [
			...common,
			`GW-Edge-Key: ${KEY}`,
			`CF-Connecting-IP: ${VISITOR}`,
		]),
		{ node: trusted, remix: trusted },
	)
})

test("X-Client-IP never passes, and the visitor's country only from the keyed zone", () => {
	const keyed = fromZone({ "x-client-ip": "198.51.100.9", "cf-ipcountry": "DE" })
	restoreClientAddress(keyed, KEYS)
	assert.equal(keyed["x-client-ip"], undefined)
	assert.equal(keyed["cf-ipcountry"], "DE")
	const forged = fromZone({ [EDGE_KEY_HEADER]: "x".repeat(40), "cf-ipcountry": "DE" })
	restoreClientAddress(forged, KEYS)
	assert.equal(forged["cf-ipcountry"], undefined)
	const direct: IncomingHttpHeaders = {
		"x-real-ip": VISITOR,
		"cf-ipcountry": "DE",
		"x-client-ip": "1.2.3.4",
	}
	restoreClientAddress(direct, KEYS)
	assert.deepEqual([direct["cf-ipcountry"], direct["x-client-ip"]], [undefined, undefined])
	const off = { headers: { "cf-ipcountry": "DE", "x-client-ip": "1.2.3.4" } as IncomingHttpHeaders }
	sanitizeRequest(off, KEYS, false)
	assert.deepEqual(
		[off.headers["cf-ipcountry"], off.headers["x-client-ip"]],
		[undefined, undefined],
	)
})

test("app code never reads Node's raw header lists, which still hold the edge key", async () => {
	const { readdir, readFile } = await import("node:fs/promises")
	const root = new URL("../", import.meta.url)
	const hits: string[] = []
	for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || !/\.(ts|tsx|js|mjs)$/.test(entry.name)) continue
		if (/\.test\.|test-support/.test(entry.name)) continue
		const path = `${entry.parentPath}/${entry.name}`
		const text = await readFile(path, "utf8")
		if (/\b(rawHeaders|headersDistinct|rawTrailers)\b/.test(text.replace(/\/\/.*$/gm, "")))
			hits.push(path.slice(root.pathname.length))
	}
	assert.deepEqual(hits, [])
})

test("proxy-only verified-search proof is stripped even when address restoration is disabled", () => {
	for (const restore of [true, false]) {
		const request = { headers: fromZone({ "gw-verified-search": "fixture-proof" }) }
		sanitizeRequest(request, KEYS, restore)
		assert.equal(request.headers["gw-verified-search"], undefined)
		assert.equal(request.headers[EDGE_KEY_HEADER], undefined)
	}
})

test("unknown-address diagnostics distinguish internal probes from documents and loaders without granting trust", async () => {
	const server = createServer((request, response) => {
		response.end(JSON.stringify({ kind: unknownAddressKind(request) }))
	})
	server.on("connection", (socket) => {
		Object.defineProperty(socket, "localPort", { value: Number(process.env.METRICS_PORT ?? 9464) })
	})
	for (const [path, accept, kind] of [
		["/health/ready", "text/html", "health"],
		["/metrics", "*/*", "metrics"],
		["/assets/fixture.js", "*/*", "static"],
		["/movies/top?_data=", "*/*", "data"],
		["/movie/fixture", "text/html", "document"],
		["/api/fixture", "*/*", "other"],
	]) {
		assert.deepEqual(await requestJsonInMemory(server, path, [`Accept: ${accept}`]), { kind })
	}
	assert.match(
		renderMetrics(),
		/goodwatch_edge_client_address_unknown_total\{kind="health"\} [1-9]/,
	)
})

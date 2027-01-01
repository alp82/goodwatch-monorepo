import assert from "node:assert/strict"
import { test } from "node:test"
import { createServer, request } from "node:http"
import type { AddressInfo } from "node:net"
import {
	homepageHeaderTiming,
	homepageRenderTiming,
	storedHomepageVariantTiming,
} from "./homepage-delivery.server.ts"

test("member rendering reports distinct parallel loader times and the actual resolved locale", () => {
	const result = homepageRenderTiming(
		new Headers({ "Server-Timing": "session;dur=10.4, total;dur=850.2" }),
		new Headers({ "Server-Timing": "data;dur=420.2, total;dur=600.8" }),
		{ country: "FR", language: "fr", userId: "never export" },
		30.7,
	)
	assert.equal(
		result,
		'home_country;desc="FR", home_language;desc="fr", home_root_data;dur=850, home_route_data;dur=601, home_render;dur=31',
	)
	assert.equal(
		storedHomepageVariantTiming(result),
		'home_country;desc="FR", home_language;desc="fr"',
	)
	assert.equal(
		storedHomepageVariantTiming('home_country;desc="not-a-country", home_language;desc="private"'),
		"",
	)
	assert.equal(homepageRenderTiming(undefined, undefined, null, NaN), "")
	assert.equal(
		homepageRenderTiming(new Headers({ "Server-Timing": "total;dur=999999" }), undefined, null, -1),
		"home_root_data;dur=60000",
	)
})

test("actual HTTP overloads retain cookies/status/headers and measure miss, bypass and joined without stale durations", async (t) => {
	const server = createServer((incoming, response) => {
		const mode = incoming.headers["x-test-mode"]
		response.setHeader("Content-Type", mode === "json" ? "application/json" : "text/html")
		response.setHeader(
			"GW-Page-Cache",
			mode === "joined" ? "miss" : mode === "bypass" ? "bypass" : "miss",
		)
		response.setHeader("Set-Cookie", ["a=1", "b=2"])
		const previous = mode === "joined" ? 'page_cache;desc="joined"' : "home_render;dur=12"
		response.setHeader("Server-Timing", previous)
		const args =
			mode === "raw"
				? ([
						200,
						"OK",
						["server-timing", previous, "Server-Timing", "other;dur=2", "X-Extra", "kept"],
					] as const)
				: mode === "object"
					? ([200, { "Server-Timing": previous, "X-Extra": "kept" }] as const)
					: ([200] as const)
		const changed = homepageHeaderTiming(
			incoming,
			response,
			[...args] as Parameters<typeof response.writeHead>,
			42.6,
		)
		Reflect.apply(response.writeHead, response, changed)
		response.end("body")
	})
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
	t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
	const port = (server.address() as AddressInfo).port
	for (const mode of ["miss", "raw", "object", "bypass", "joined", "json", "other-page"]) {
		const answer = await new Promise<{
			headers: import("node:http").IncomingHttpHeaders
			status?: number
		}>((resolve, reject) => {
			request(
				{
					host: "127.0.0.1",
					port,
					path: mode === "other-page" ? "/other" : "/?utm_source=not-exported",
					headers: { "x-test-mode": mode },
				},
				(response) => {
					response.resume()
					response.once("end", () =>
						resolve({ headers: response.headers, status: response.statusCode }),
					)
				},
			)
				.on("error", reject)
				.end()
		})
		assert.equal(answer.status, 200)
		assert.deepEqual(answer.headers["set-cookie"], ["a=1", "b=2"])
		const timing = String(answer.headers["server-timing"])
		if (mode === "json" || mode === "other-page") assert.equal(timing, "home_render;dur=12")
		else {
			assert.match(timing, /home_headers;dur=43/)
			assert.match(
				timing,
				new RegExp(
					`page_cache;desc="${mode === "joined" ? "joined" : mode === "bypass" ? "bypass" : "miss"}"`,
				),
			)
			assert.equal(timing.match(/page_cache;/g)?.length, 1)
		}
		if (mode === "raw" || mode === "object") assert.equal(answer.headers["x-extra"], "kept")
		if (mode === "raw") assert.match(timing, /other;dur=2/)
	}
})

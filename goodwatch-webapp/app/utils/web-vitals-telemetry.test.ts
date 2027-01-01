import assert from "node:assert/strict"
import { test } from "node:test"

const { createRoutePatternMatcher } = await import("./route-pattern.ts")
const { createRouteTagger } = await import("./web-vitals-telemetry.ts")

const patternOf = createRoutePatternMatcher({
	root: { id: "root", path: "" },
	"routes/_index": { id: "routes/_index", parentId: "root", index: true },
	"routes/movie.$movieKey": {
		id: "routes/movie.$movieKey",
		parentId: "root",
		path: "movie/:movieKey",
	},
	"routes/u.$handle.lists.$id": {
		id: "routes/u.$handle.lists.$id",
		parentId: "root",
		path: "u/:handle/lists/:id",
	},
})
const landing = { pathname: "/movie/603-the-matrix", ttfbMs: 180 }

type Tagged = { properties: Record<string, unknown> }
const taggerFor = (pageLoad: typeof landing | { pathname: string; ttfbMs: null }) =>
	createRouteTagger(patternOf, pageLoad) as (event: unknown) => Tagged

test("every event with a path gets the route pattern", () => {
	const tag = taggerFor(landing)
	const tagged = tag({
		event: "$pageview",
		properties: { $pathname: "/u/some-handle/lists/42" },
	})
	assert.equal(tagged.properties.route_pattern, "/u/:handle/lists/:id")
	assert.equal("landing_route_pattern" in tagged.properties, false)
})

test("a path no route serves is `unmatched`", () => {
	const tag = taggerFor(landing)
	const tagged = tag({ event: "$pageview", properties: { $pathname: "/x/y" } })
	assert.equal(tagged.properties.route_pattern, "unmatched")
})

test("an event without a path passes through untouched", () => {
	const tag = taggerFor(landing)
	const event = { event: "$snapshot", properties: { size: 3 } }
	assert.equal(tag(event), event)
	assert.equal(tag(null), null)
})

test("the Web Vitals event with FCP carries the landing route and the TTFB", () => {
	const tag = taggerFor(landing)
	const tagged = tag({
		event: "$web_vitals",
		properties: {
			$pathname: "/movie/603-the-matrix",
			$web_vitals_FCP_value: 900,
			$web_vitals_LCP_value: 1400,
		},
	})
	assert.deepEqual(
		{
			route: tagged.properties.route_pattern,
			landing: tagged.properties.landing_route_pattern,
			ttfb: tagged.properties.ttfb_ms,
		},
		{ route: "/movie/:movieKey", landing: "/movie/:movieKey", ttfb: 180 },
	)
	assert.equal(tagged.properties.$web_vitals_LCP_value, 1400)
})

test("a later Web Vitals event of the same page load doesn't repeat the TTFB", () => {
	const tag = taggerFor(landing)
	const tagged = tag({
		event: "$web_vitals",
		properties: {
			$pathname: "/movie/603-the-matrix",
			$web_vitals_CLS_value: 0.02,
		},
	})
	assert.equal(tagged.properties.landing_route_pattern, "/movie/:movieKey")
	assert.equal("ttfb_ms" in tagged.properties, false)
})

test("after in-app navigation the event keeps the landing route and drops the TTFB", () => {
	const tag = taggerFor(landing)
	const tagged = tag({
		event: "$web_vitals",
		properties: { $pathname: "/", $web_vitals_FCP_value: 900 },
	})
	assert.equal(tagged.properties.route_pattern, "/")
	assert.equal(tagged.properties.landing_route_pattern, "/movie/:movieKey")
	assert.equal("ttfb_ms" in tagged.properties, false)
})

test("no TTFB from the browser means no TTFB property", () => {
	const tag = taggerFor({ ...landing, ttfbMs: null })
	const tagged = tag({
		event: "$web_vitals",
		properties: { $pathname: landing.pathname, $web_vitals_FCP_value: 900 },
	})
	assert.equal("ttfb_ms" in tagged.properties, false)
})

test("the tagger copies the event instead of changing it", () => {
	const tag = taggerFor(landing)
	const event = { event: "$pageview", properties: { $pathname: "/" } }
	tag(event)
	assert.deepEqual(event, {
		event: "$pageview",
		properties: { $pathname: "/" },
	})
})

test("delivery fields ride only on the homepage's existing FCP sample", () => {
	const delivery = { home_server_headers_ms: 123, home_cache_result: "bypass" }
	const tag = createRouteTagger(patternOf, {
		pathname: "/",
		ttfbMs: 200,
		homepageDelivery: delivery,
	})
	const tagged = tag({
		event: "$web_vitals",
		properties: { $pathname: "/", $web_vitals_FCP_value: 500 },
	})
	assert.equal((tagged.properties as Record<string, unknown>).home_server_headers_ms, 123)
	for (const event of [
		{ event: "$pageview", properties: { $pathname: "/", $web_vitals_FCP_value: 500 } },
		{ event: "$web_vitals", properties: { $pathname: "/", $web_vitals_LCP_value: 500 } },
		{
			event: "$web_vitals",
			properties: { $pathname: "/movie/603-the-matrix", $web_vitals_FCP_value: 500 },
		},
	])
		assert.equal(
			(tag(event).properties as Record<string, unknown>).home_server_headers_ms,
			undefined,
		)
	const title = createRouteTagger(patternOf, { ...landing, homepageDelivery: delivery })
	assert.equal(
		(
			title({
				event: "$web_vitals",
				properties: { $pathname: landing.pathname, $web_vitals_FCP_value: 500 },
			}).properties as Record<string, unknown>
		).home_server_headers_ms,
		undefined,
	)
})

test("a restored or repeated FCP cannot re-attribute the original HTTP request; a real back-forward document can", () => {
	const landing = { pathname: "/", ttfbMs: 200, homepageDelivery: { home_server_headers_ms: 123 } }
	const event = (navigationType: string) => ({
		event: "$web_vitals",
		properties: {
			$pathname: "/",
			$web_vitals_FCP_value: 500,
			$web_vitals_FCP_event: { navigationType },
		},
	})
	for (const navigationType of ["back-forward-cache", "restore"]) {
		const tag = createRouteTagger(patternOf, landing)
		assert.equal(
			(tag(event(navigationType)).properties as Record<string, unknown>).home_server_headers_ms,
			undefined,
		)
	}
	const tag = createRouteTagger(patternOf, landing)
	assert.equal(
		(tag(event("back-forward")).properties as Record<string, unknown>).home_server_headers_ms,
		123,
	)
	assert.equal(
		(tag(event("back-forward")).properties as Record<string, unknown>).home_server_headers_ms,
		undefined,
	)
})

test("the homepage's first FCP keeps its delivery packet after an early in-app navigation", () => {
	const tag = createRouteTagger(patternOf, {
		pathname: "/",
		ttfbMs: 200,
		homepageDelivery: { home_server_headers_ms: 123 },
	})
	const result = tag({
		event: "$web_vitals",
		properties: { $pathname: "/movie/603-the-matrix", $web_vitals_FCP_value: 500 },
	}).properties as Record<string, unknown>
	assert.equal(result.route_pattern, "/movie/:movieKey")
	assert.equal(result.landing_route_pattern, "/")
	assert.equal(result.home_server_headers_ms, 123)
	assert.equal(result.ttfb_ms, undefined)
})

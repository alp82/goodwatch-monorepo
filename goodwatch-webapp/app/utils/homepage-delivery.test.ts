import assert from "node:assert/strict"
import { test } from "node:test"
import { homepageDeliveryProperties } from "./homepage-delivery.ts"

const navigation = (extra: object = {}) =>
	({
		responseStart: 1200,
		requestStart: 400,
		redirectStart: 0,
		redirectEnd: 0,
		domainLookupStart: 100,
		domainLookupEnd: 150,
		connectStart: 150,
		connectEnd: 350,
		secureConnectionStart: 200,
		workerStart: 0,
		fetchStart: 100,
		serverTiming: [],
		...extra,
	}) as unknown as PerformanceNavigationTiming

test("reads numeric navigation and bounded server fields without raw timing names or descriptions", () => {
	const result = homepageDeliveryProperties(
		navigation({
			redirectStart: 10,
			redirectEnd: 80,
			workerStart: 90,
			serverTiming: [
				{ name: "home_headers", duration: 720.6 },
				{ name: "home_root_data", duration: 650 },
				{ name: "home_route_data", duration: 300 },
				{ name: "home_render", duration: 55 },
				{ name: "page_cache", description: "bypass" },
				{ name: "home_country", description: "DE" },
				{ name: "home_language", description: "de" },
				{ name: "private-user-or-url", description: "do not send", duration: 50 },
				{ name: "__proto__", duration: 123 },
			],
		}),
	)
	assert.deepEqual(result, {
		home_nav_redirect_ms: 70,
		home_nav_dns_ms: 50,
		home_nav_connect_ms: 200,
		home_nav_tls_ms: 150,
		home_nav_worker_ms: 10,
		home_nav_request_ttfb_ms: 800,
		home_server_headers_ms: 721,
		home_root_data_ms: 650,
		home_route_data_ms: 300,
		home_render_ms: 55,
		home_cache_result: "bypass",
		home_country: "DE",
		home_language: "de",
	})
})

test("hidden redirects, unavailable TLS and missing server metadata stay unknown", () => {
	const result = homepageDeliveryProperties(
		navigation({
			secureConnectionStart: 0,
			connectStart: 100,
			connectEnd: 100,
			domainLookupStart: undefined,
			domainLookupEnd: undefined,
			serverTiming: [
				{ name: "home_headers", duration: NaN },
				{ name: "home_render", duration: -1 },
				{ name: "page_cache", description: "secret" },
				{ name: "home_country", description: "DE;private" },
				{ name: "home_language", description: "not-a-language" },
			],
		}),
	)
	assert.deepEqual(result, {
		home_nav_connect_ms: 0,
		home_nav_worker_ms: 0,
		home_nav_request_ttfb_ms: 800,
	})
})

test("caps finite durations; omits inverted phases, unavailable workers, prerenders and unfinished responses", () => {
	const result = homepageDeliveryProperties(
		navigation({
			responseStart: 90000,
			requestStart: 1,
			workerStart: undefined,
			connectEnd: 149,
			serverTiming: [{ name: "home_headers", duration: 999999 }],
		}),
	)
	assert.equal(result.home_nav_request_ttfb_ms, 60000)
	assert.equal(result.home_server_headers_ms, 60000)
	assert.equal(result.home_nav_connect_ms, undefined)
	assert.equal(result.home_nav_worker_ms, undefined)
	assert.deepEqual(homepageDeliveryProperties(navigation({ activationStart: 100 })), {})
	assert.deepEqual(homepageDeliveryProperties(navigation({ responseStart: 0 })), {})
})

test("103 first byte and final HTML wait stay separate; unsupported final timing stays unknown", () => {
	const measured = homepageDeliveryProperties(
		navigation({
			requestStart: 100,
			responseStart: 120,
			firstInterimResponseStart: 120,
			finalResponseHeadersStart: 1500,
		}),
	)
	assert.equal(measured.home_nav_request_ttfb_ms, 20)
	assert.equal(measured.home_nav_interim_ms, 20)
	assert.equal(measured.home_nav_final_headers_ms, 1400)
	assert.equal(homepageDeliveryProperties(navigation()).home_nav_final_headers_ms, undefined)
})

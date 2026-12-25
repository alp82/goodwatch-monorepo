import assert from "node:assert/strict"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"

const { hintWords, streamingHint } = await import("./streaming-hint.ts")

const DAY = 86_400_000
const PREMIERE = Date.parse("2026-12-25")
const NOON = PREMIERE + DAY / 2
const HBO_MAX = { id: 1899, name: "HBO Max", logo: "/hbo" }
/** Harry Potter, an HBO show: HBO Max has HBO's shows in Germany, Italy and the US, and Crave has them in Canada. */
const potter = {
	source: "tvmaze",
	services: [HBO_MAX, { id: 384, name: "HBO Max", logo: "/old" }],
	countries: ["DE", "IT", "US"],
	premiere: PREMIERE,
}
const offer = (streaming_service_id: number, streaming_type = "flatrate") => ({
	streaming_service_id,
	streaming_type,
})
const hint = (scope = {}, now = NOON, claims = [potter]) =>
	streamingHint(claims, { country: "DE", premiere: PREMIERE, offers: [], ...scope }, now)

test("a hint holds in the countries it names and in no other", () => {
	assert.deepEqual(hint(), { service: HBO_MAX, from: PREMIERE })
	assert.equal(hint({ country: "CA" }), null)
	assert.equal(hint({}, NOON, []), null)
})

test("the same service's own offer ends the hint in that country", () => {
	assert.equal(hint({ offers: [offer(1899)] }), null)
	assert.equal(hint({ offers: [offer(384, "ads")] }), null)
	const netflix = { ...potter, services: [{ id: 8, name: "Netflix", logo: "/n" }] }
	assert.equal(hint({ offers: [offer(1796, "ads")] }, NOON, [netflix]), null)
})

test("other services, the service's Amazon channel, and offers to buy leave the hint standing", () => {
	assert.ok(hint({ country: "IT", offers: [offer(109)] }))
	assert.ok(hint({ offers: [offer(1825)] }))
	assert.ok(hint({ offers: [offer(1899, "buy"), offer(1899, "rent")] }))
})

test("a hint ends 30 days after the premiere", () => {
	assert.ok(hint({}, PREMIERE + 30 * DAY + DAY / 2))
	assert.equal(hint({}, PREMIERE + 31 * DAY), null)
	assert.equal(hint({ premiere: null }), null)
	assert.equal(hint({ premiere: "" }), null)
	assert.ok(hint({ premiere: "2026-12-25" }))
})

test("before the premiere the words name the day, from that day on only the service", () => {
	const words = (now: number, claims = [potter]) => {
		const found = hint({}, now, claims)
		return found && hintWords(found.service.name, found, now)
	}
	assert.equal(words(PREMIERE - 1), "On HBO Max from December 25")
	assert.equal(words(PREMIERE), "On HBO Max")
	// The source has the show on the service two days later than its premiere elsewhere.
	const later = [{ ...potter, premiere: PREMIERE + 2 * DAY }]
	assert.equal(words(NOON, later), "On HBO Max from December 27")
	assert.equal(words(PREMIERE + 2 * DAY, later), "On HBO Max")
	assert.equal(
		words(PREMIERE - 1, [{ ...potter, premiere: PREMIERE - 9 * DAY }]),
		"On HBO Max from December 25",
	)
	assert.equal(words(NOON, [{ ...potter, premiere: null as never }]), "On HBO Max")
})

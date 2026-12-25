import assert from "node:assert/strict"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"
import type { HintClaim } from "./streaming-hint.ts"

const { hintSite, hintWords, isOwnedHint, siteLabel, streamingHint } =
	await import("./streaming-hint.ts")
const { serviceSite } = await import("./service-sites.ts")
const sites = (await import("./service-sites.json", { with: { type: "json" } })).default

const DAY = 86_400_000
const PREMIERE = Date.parse("2026-12-25")
const NOON = PREMIERE + DAY / 2
const service = (ids: number[], name: string) => ({
	id: ids[0],
	ids,
	name,
	logo: "/logo",
	site: serviceSite(ids[0]),
})
/** Harry Potter, an HBO show: HBO Max has HBO's shows in Germany, Italy and the US, and Crave has them in Canada. */
const potter: HintClaim = {
	source: "tvmaze",
	service: service([1899, 384], "HBO Max"),
	type: "flatrate",
	countries: ["DE", "IT", "US"],
	premiere: PREMIERE,
}
const offer = (streaming_service_id: number, streaming_type = "flatrate") => ({
	streaming_service_id,
	streaming_type,
})
const hint = (scope = {}, now = NOON, claims = [potter]) =>
	streamingHint(claims, { country: "DE", offers: [], ...scope }, now)

test("a hint holds in the countries it names and in no other", () => {
	assert.deepEqual(hint(), { service: potter.service, type: "flatrate", from: PREMIERE })
	assert.equal(hint({ country: "CA" }), null)
	assert.equal(hint({}, NOON, []), null)
})

test("the same service's own offer ends the hint in that country", () => {
	assert.equal(hint({ offers: [offer(1899)] }), null)
	assert.equal(hint({ offers: [offer(384, "ads")] }), null)
	const netflix = { ...potter, service: service([8, 1796], "Netflix") }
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
})

test("once the service has the show in any country, the hint ends in the others 4 days later", () => {
	const germany = (firstOffer: number | null, now: number) =>
		hint({}, now, [{ ...potter, firstOffer }])
	assert.ok(germany(PREMIERE, PREMIERE + 4 * DAY + DAY / 2))
	assert.equal(germany(PREMIERE, PREMIERE + 5 * DAY), null)
	// The offer can come later than the premiere, and never makes a hint last past its 30 days.
	assert.ok(germany(PREMIERE + 10 * DAY, PREMIERE + 14 * DAY))
	assert.equal(germany(PREMIERE + 28 * DAY, PREMIERE + 31 * DAY), null)
	assert.ok(germany(null, PREMIERE + 20 * DAY))
	// In the country of the offer it ends at once.
	const claims = [{ ...potter, firstOffer: PREMIERE }]
	assert.equal(hint({ country: "US", offers: [offer(1899)] }, NOON, claims), null)
})

test("the first claim that holds wins, so a source can be put before another", () => {
	const manual = { ...potter, source: "manual", service: service([8], "Netflix") }
	assert.equal(hint({}, NOON, [manual, potter])?.service.name, "Netflix")
	assert.equal(hint({ offers: [offer(8)] }, NOON, [manual, potter])?.service.name, "HBO Max")
})

test("before the premiere the words name the day and there is no link", () => {
	const found = hint()
	assert.ok(found)
	assert.equal(hintWords(found, PREMIERE - 1), "On HBO Max from December 25")
	assert.equal(hintSite(found, PREMIERE - 1), null)
	assert.equal(hintWords(found, PREMIERE), "On HBO Max")
	assert.equal(hintSite(found, PREMIERE), "https://www.hbomax.com")
})

test("a hint is the member's own under any id of its service", () => {
	const found = hint()
	assert.ok(found)
	assert.equal(isOwnedHint(found, [8, 384]), true)
	assert.equal(isOwnedHint(found, [8, 1825]), false)
})

test("each listed service has one address, which a page can write short", () => {
	const ids = sites.flatMap((row) => row.ids)
	assert.equal(new Set(ids).size, ids.length)
	for (const { site } of sites) assert.match(site, /^https:\/\/[a-z0-9.-]+(\/[a-z]+)?$/)
	assert.equal(siteLabel("https://www.hbomax.com"), "hbomax.com")
	assert.equal(siteLabel("https://www.bbc.co.uk/iplayer"), "bbc.co.uk/iplayer")
	assert.equal(serviceSite(-1), null)
})

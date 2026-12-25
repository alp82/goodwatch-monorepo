import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const html = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/streaming-hint/hint-places.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	)
		.split("__HINT_PLACES__")
		.at(-1) ?? "",
)
const words = (part: string) =>
	part
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim()

test("a poster shows the hint for one's own service, until an own service carries the title", () => {
	const { out, before, anotherService, ownOffer, notTheirs, guest } = html.poster
	assert.match(out, /data-hint="1899".*alt="HBO Max"/)
	assert.equal(words(out), "Premiere")
	assert.equal(words(before), "from Dec 25 Premiere")
	assert.match(anotherService, /data-hint/, "a service the member doesn't have changes nothing")
	assert.doesNotMatch(ownOffer, /data-hint|Premiere/)
	assert.match(ownOffer, /alt="Netflix"/)
	assert.equal(notTheirs, "")
	assert.equal(guest, "")
})

test("a list row draws the logo and the tag", () => {
	assert.match(html.row, /alt="HBO Max"/)
	assert.equal(words(html.row), "Premiere")
})

test("a share list's row names the premiere on one's own service, and its day before", () => {
	const { out, before, offer, none } = html.shareList
	assert.match(out, /alt="HBO Max"/)
	assert.equal(words(out), "On HBO Max Premiere")
	assert.equal(words(before), "On HBO Max Premiere from December 25")
	assert.equal(words(offer), "HBO Max")
	assert.equal(words(none), "Not on your services")
})

test("the quick view names the hint in place of Not on your services", () => {
	const { out, before, ownOffer, notTheirs, loading } = html.quick
	assert.match(out, /alt="HBO Max"/)
	assert.match(words(out), /Premiere/)
	assert.doesNotMatch(words(out), /Not on your services|from December/)
	assert.match(words(before), /from December 25 Premiere/)
	assert.doesNotMatch(words(ownOffer), /Premiere/)
	assert.match(words(notTheirs), /Not on your services/)
	assert.doesNotMatch(words(loading), /Premiere|Not on your services/)
})

test("Up next says where a new show streams, and before the premiere from which day", () => {
	assert.match(words(html.upNext.out), /Start Premiere .*Still running · on HBO Max/)
	assert.match(words(html.upNext.before), /Premiere .*On HBO Max from December 25/)
	assert.doesNotMatch(words(html.upNext.before), /Still running/)
})

test("one row above Want to See names the premieres the filter hides", () => {
	const { none, one, before, three } = html.want
	assert.equal(none, "")
	assert.equal(words(one), "Harry Potter is on HBO Max Premiere")
	assert.match(one, /^<a [^>]*href="\/show\/1-harry-potter"/)
	assert.equal(words(before), "Harry Potter is on HBO Max from December 25 Premiere")
	assert.match(three, /^<details/)
	assert.match(words(three), /^Harry Potter is on HBO Max · 2 more Premiere/)
	assert.equal(three.match(/<a /g)?.length, 3)
	assert.match(words(three), /Dune: Prophecy is on HBO Max from December 25/)
})

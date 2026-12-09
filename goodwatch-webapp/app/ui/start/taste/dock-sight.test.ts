// What the taste dock is for what the screen shows (dock-sight.ts `dockMode`).
import assert from "node:assert/strict"
import { test } from "node:test"
import { type Sight, dockMode, sameSight, sightAt } from "./dock-sight.ts"

/** A first screen: the results' row in sight, the band below the fold. */
const FIRST: Sight = {
	rail: true,
	cover: false,
	past: false,
	band: false,
	above: false,
	clear: true,
	under: false,
}
const see = (change: Partial<Sight>): Sight => ({ ...FIRST, ...change })
const mode = (
	sight: Sight | null,
	state: Partial<{ some: boolean; peek: boolean; open: boolean; sheet: boolean }> = {},
) => dockMode({ sight, some: false, peek: false, open: false, sheet: false, ...state })

test("before the page has been read the dock is away", () => {
	assert.equal(mode(null, { some: true, open: true }), "off")
})

test("nothing loved: the empty pill, only beside the results' row", () => {
	assert.equal(mode(FIRST), "empty")
	assert.equal(mode(see({ rail: false })), "off")
	// A short screen: it never stands over the posters' feet.
	assert.equal(mode(see({ cover: true })), "off")
	// The band says the same thing; and below the section nothing asks for taps.
	assert.equal(mode(see({ band: true })), "off")
	assert.equal(mode(see({ above: true })), "off")
})

test("loved: the pill, and the tray once it has risen to stay", () => {
	assert.equal(mode(FIRST, { some: true }), "pill")
	assert.equal(mode(FIRST, { some: true, open: true }), "tray")
})

test("a phone's tray is a sheet on demand: risen to stay means nothing there", () => {
	assert.equal(mode(FIRST, { some: true, open: true, sheet: true }), "pill")
	assert.equal(mode(FIRST, { some: true, peek: true, sheet: true }), "tray")
})

test("the risen tray goes the moment the band's top edge reaches its own", () => {
	assert.equal(mode(see({ clear: false }), { some: true, open: true }), "off")
})

test("with the band on screen the dock is away", () => {
	assert.equal(mode(see({ band: true }), { some: true }), "off")
})

test("once the row has gone up the screen the tray is the pill again", () => {
	assert.equal(mode(see({ past: true }), { some: true, open: true }), "pill")
	assert.equal(mode(see({ past: true, band: true }), { some: true, open: true }), "off")
})

test("below the section the pill is back, whatever was open", () => {
	const below = see({ rail: false, past: true, above: true, band: false })
	assert.equal(mode(below, { some: true }), "pill")
	assert.equal(mode(below, { some: true, open: true }), "pill")
})

test("a look shows the tray wherever the pill stands", () => {
	assert.equal(mode(see({ past: true }), { some: true, peek: true }), "tray")
	assert.equal(mode(see({ above: true, past: true }), { some: true, peek: true }), "tray")
})

test("two sights are the same when every answer is", () => {
	assert.equal(sameSight(FIRST, { ...FIRST }), true)
	for (const key of Object.keys(FIRST) as (keyof Sight)[])
		assert.equal(sameSight(FIRST, { ...FIRST, [key]: !FIRST[key] }), false)
})

test("the observed dock baseline and landmarks determine whether the empty pill fits", () => {
	const snapshot = {
		baseline: 700,
		wide: false,
		rail: { top: 200, bottom: 620 },
		card: { top: 220, bottom: 610 },
		band: { top: 900, bottom: 1080 },
		section: { top: 860, bottom: 1200 },
	}
	const heights = { pill: 44, tray: 210 }
	const first = sightAt(snapshot, heights, null)
	assert.equal(mode(first), "empty")
	const covered = sightAt({ ...snapshot, card: { top: 550, bottom: 670 } }, heights, first)
	assert.equal(mode(covered), "off")
})

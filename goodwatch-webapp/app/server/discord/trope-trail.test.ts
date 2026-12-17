import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import type { Component } from "./cards.ts"

const { componentCount, textLength } = await import("./cards.ts")
const { TROPES } = await import("../../domain/tropes/catalog.ts")
const { isSensitiveTrope } = await import("../../domain/tropes/sensitive.ts")
const trail = await import("./trope-trail.ts")
const { TRAIL_TROPES, tropeCode, tropeOfCode, titleCode, titleOfCode, trailId, parseTrailId } =
	trail

const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? [])])

test("The trail offers far more than three tropes, never endings, spoiler-off or sensitive ones", () => {
	assert.ok(TRAIL_TROPES.length >= 60, String(TRAIL_TROPES.length))
	for (const t of TRAIL_TROPES) {
		assert.notEqual(t.group, "endings")
		assert.equal(t.spoilersOff, false)
		assert.equal(isSensitiveTrope(t), false)
	}
	assert.ok(TROPES.some((t) => t.group === "endings"))
	// Codes are unique, short and round-trip.
	const codes = TRAIL_TROPES.map((t) => tropeCode(t.id))
	assert.equal(new Set(codes).size, codes.length)
	for (const [i, code] of codes.entries()) {
		assert.match(code, /^t[0-9a-z]{4}$/)
		assert.equal(tropeOfCode(code), TRAIL_TROPES[i])
	}
	for (const id of ["movie:1", "show:1399", "movie:9999999999"])
		assert.equal(titleOfCode(titleCode(id)), id)
	for (const bad of ["x12", "m", "m0", "mzzzzzzzz", "M12"]) assert.equal(titleOfCode(bad), null)
})

const tropes = TRAIL_TROPES.slice(0, 40)
function longChain(steps: number) {
	return Array.from({ length: steps }, (_, i) =>
		i % 2 === 0
			? ({ kind: "title", id: "movie:" + (1_000_000 + i) } as const)
			: ({ kind: "trope", trope: tropes[i % tropes.length] } as const),
	)
}

test("A chain of any length fits 100 characters, keeps a title first and keeps its newest steps", () => {
	for (let n = 1; n <= 60; n++) {
		const steps = longChain(n)
		const id = trailId({ steps, country: "DE", back: { kind: "new", slug: "netflix" } })
		assert.ok(id.length <= 100, id)
		const parsed = parseTrailId(id)!
		assert.ok(parsed, id)
		assert.equal(parsed.steps[0].kind, "title")
		assert.equal(parsed.country, "DE")
		// The newest steps survive; the oldest drop off in title-and-trope pairs.
		assert.deepEqual(parsed.steps, steps.slice(steps.length - parsed.steps.length))
		assert.equal((steps.length - parsed.steps.length) % 2, 0)
		// The list the trail started from stays only while the whole chain is kept.
		if (parsed.back) assert.equal(parsed.steps.length, steps.length)
	}
	assert.ok(parseTrailId(trailId({ steps: longChain(30) }))!.steps.length >= 10)
})

test("Malformed or forged trail IDs are refused", () => {
	const ok = trailId({ steps: longChain(3) })
	assert.ok(parseTrailId(ok))
	for (const bad of [
		ok.replace(/\.t[0-9a-z]{4}\./, ".tzzzz."),
		ok.replace("gw1:trail:", "gw1:trail:t0000."),
		ok + ":k:m1",
		ok + ":t:movie:1:CoolCar",
		"gw1:trail:" + "m1.".repeat(40) + "m1",
		"gw1:trail:",
	])
		assert.equal(parseTrailId(bad), null, bad)
})

test("A title step describes up to five tropes with their first paragraph and offers every trope in its menu", () => {
	const tags = TRAIL_TROPES.slice(0, 9)
	const through = tags[0]
	const intros = new Map(
		tags.map((t) => [t.id, "Intro of " + t.label + ". " + "Long sentence. ".repeat(80)]),
	)
	const card = trail.titleStep(
		{
			steps: [
				{ kind: "title", id: "movie:5" },
				{ kind: "trope", trope: through },
				{ kind: "title", id: "movie:6" },
			],
		},
		{ id: "movie:6", name: "Six", year: 2001, poster_url: "https://p.test/6.jpg", tags },
		intros,
	)
	const json = JSON.stringify(card)
	for (const t of tags.slice(1, 6)) assert.match(json, new RegExp("Intro of " + t.label))
	assert.doesNotMatch(json, new RegExp("Intro of " + tags[6].label))
	// The trope the trail came through is last in the menu and not described again.
	const select = all(card.components).find((c) => c.type === 3)!
	const options = select.options as { value: string }[]
	assert.equal(options.length, 9)
	assert.equal(options.at(-1)!.value, tropeCode(through.id))
	assert.doesNotMatch(json, new RegExp("Intro of " + through.label))
	assert.match(json, /Found through/)
	// Each described trope: its name as a heading, then its write-up heading sized.
	const described = all(card.components)
		.filter((c) => c.type === 10 && String(c.content).includes("Intro of "))
		.map((c) => String(c.content).split("\n"))
	assert.equal(described.length, 5)
	for (const [name, ...body] of described) {
		assert.match(name, /^## \S/)
		assert.ok(body.length > 0 && body.every((line) => line.startsWith("### ")))
	}
	assert.ok(textLength(card.components) <= 4000)
	assert.ok(componentCount(card.components) <= 40)
	const labels = all(card.components).map((c) => c.label)
	assert.ok(labels.includes("Back") && labels.includes("Open title"))
	// Back steps to the trope; Open title remembers this step.
	const back = all(card.components).find((c) => c.label === "Back")!
	assert.equal(parseTrailId(String(back.custom_id))!.steps.length, 2)
	assert.match(String(all(card.components).find((c) => c.label === "Open title")!.custom_id), /:k:/)
})

test("A paragraph is cut at a sentence end and a trope without an intro uses its one-liner", () => {
	assert.equal(trail.clip("One. Two. Three.", 10), "One. Two.")
	assert.equal(trail.clip("One.\nTwo. Three.", 10), "One.\nTwo.")
	assert.equal(trail.clip("Short.", 100), "Short.")
	assert.ok(trail.clip("word ".repeat(200), 50).endsWith("…"))
	const [t] = TRAIL_TROPES
	const card = trail.tropeStep(
		{
			steps: [
				{ kind: "title", id: "movie:1" },
				{ kind: "trope", trope: t },
			],
		},
		t,
		[],
		undefined,
		{},
	)
	assert.match(
		JSON.stringify(card),
		new RegExp(t.line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 20)),
	)
	assert.match(JSON.stringify(card), /No other titles/)
	const lead = String(all(card.components).find((c) => c.type === 10)!.content).split("\n")
	assert.match(lead[0], /^## \S/)
	assert.deepEqual(lead.slice(1), ["### " + trail.clip(t.line, 520)])
	const long = trail.tropeStep(
		{ steps: [{ kind: "trope", trope: t }] },
		t,
		[],
		"Opening. " + "Another sentence here. ".repeat(200),
		{},
	)
	const first = String(all(long.components).find((c) => c.type === 10)!.content).split("\n")
	assert.ok(first.slice(1).every((line) => line.startsWith("### ")))
	assert.ok(textLength(long.components) <= 4000)
})

test("Both trail steps escape write-ups and keep five heavily marked paragraphs within budget", () => {
	const tags = TRAIL_TROPES.slice(0, 5)
	const intro = "### First\n@here " + "*".repeat(490)
	const start = { kind: "title", id: "movie:1" } as const
	const title = trail.titleStep(
		{ steps: [start] },
		{ id: start.id, name: "One", year: 2001, tags },
		new Map(tags.map((t) => [t.id, intro])),
	)
	const next = trail.tropeStep(
		{ steps: [start, { kind: "trope", trope: tags[0] }] },
		tags[0],
		[],
		intro,
		{},
	)
	for (const card of [title, next]) {
		const descriptions = all(card.components).filter(
			(c) => c.type === 10 && String(c.content).includes("First"),
		)
		assert.equal(descriptions.length, card === title ? 5 : 1)
		for (const c of descriptions) {
			assert.match(String(c.content), /^## .+\n### First\n### ＠here \\\*/)
			assert.doesNotMatch(String(c.content), /### ###|\*\*/)
		}
		assert.ok(textLength(card.components) <= 4000)
	}
})

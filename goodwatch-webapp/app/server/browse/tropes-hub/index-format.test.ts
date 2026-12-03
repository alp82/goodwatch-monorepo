import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { gunzipSync } from "node:zlib"
import "../../title-filter/test-alias.ts"

const { FORMAT, VERSION, parseTropeIndex } = await import("./index-format.ts")

const header = {
	format: FORMAT,
	version: VERSION,
	built: "2026-11-30",
	scores: ["tension", "wonder"],
	usual: [
		[5, 4],
		[4, 4],
		[4.5, 4],
	],
	titles: 2,
	tropes: 1,
}
const titles = [
	[1000000000603, "The Matrix", 1999, "/a.jpg", 1],
	[2000000001396, "Breaking Bad", 2008, null, 0],
]
const trope = {
	id: "ChekhovsGun",
	known: [3, 2],
	bent: 4,
	titles: [0, 1],
	opening: "A gun.",
	feels: [[[0, 6.1]], [], [[1, 5]]],
}
const file = (...lines: unknown[]) => lines.map((l) => JSON.stringify(l)).join("\n")

test("reads a whole file, with or without a last line break", async () => {
	const text = file(header, ...titles, trope)
	for (const whole of [text, `${text}\n`]) {
		const read = await parseTropeIndex(whole)
		assert.equal(read.header.built, "2026-11-30")
		assert.deepEqual(read.titles, titles)
		assert.deepEqual(read.tropes, [trope])
	}
})

test("refuses another format, another version, and a file that isn't whole", async () => {
	for (const text of [
		"",
		"not json",
		file({ ...header, format: "else" }, ...titles, trope),
		file({ ...header, version: VERSION + 1 }, ...titles, trope),
		file({ ...header, usual: [[1]] }, ...titles, trope),
		file(header, ...titles),
		file(header, titles[0], trope),
		file({ ...header, tropes: 2 }, ...titles, trope),
		file(header, ...titles, { ...trope, titles: [2] }),
		file(header, ...titles, { ...trope, known: [1] }),
		file(header, ...titles, { ...trope, bent: "4" }),
		file(header, ...titles, { ...trope, opening: 4 }),
		file(header, ...titles, { ...trope, feels: [{}, [], []] }),
		file(header, ...titles, { ...trope, feels: [[[2, 5]], [], []] }),
		file(header, ...titles, { ...trope, feels: [[["tension", 5]], [], []] }),
		file(header, ...titles, { ...trope, links: [[2, 7, "Gun"]] }),
		file(header, ...titles, {
			...trope,
			links: [
				[2, 5, "Gun"],
				[3, 4, "X"],
			],
		}),
		file(header, ...titles, { ...trope, links: [[2, 2, "Gun"]] }),
		file(header, ...titles, { ...trope, links: [] }),
		file(header, ...titles, { ...trope, opening: undefined, links: [[0, 1, "Gun"]] }),
	])
		await assert.rejects(parseTropeIndex(text))
})

test("an opening's links are optional, so a file without them reads too", async () => {
	const linked = { ...trope, links: [[2, 5, "Gun"]] }
	const read = await parseTropeIndex(file(header, ...titles, linked))
	assert.deepEqual(read.tropes[0].links, [[2, 5, "Gun"]])
})

test("lets the event loop run between slices", async () => {
	let pauses = 0
	const slice = { due: () => true, pause: async () => void pauses++ }
	await parseTropeIndex(file(header, ...titles, trope), slice)
	assert.equal(pauses, 3)
})

test("the shipped file reads, and its pickable titles come first", async () => {
	const url = new URL("../../../../server-data/trope-index.jsonl.gz", import.meta.url)
	const read = await parseTropeIndex(gunzipSync(readFileSync(url)).toString("utf8"))
	assert.ok(read.tropes.length > 20_000)
	const firstOther = read.titles.findIndex((t) => !t[4])
	assert.ok(read.titles.slice(firstOther).every((t) => !t[4]))
	assert.ok(read.tropes.every((t) => t.known[0] + t.known[1] > 0))
})

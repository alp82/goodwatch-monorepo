// The taste read (taste-read.ts) on real titles' facts: taste-read.fixture.json holds the facts of 103 titles as the
// title snapshot had them on December 4, 2026 (eight rolls' first titles and the cases below). What must hold for
// every read: two or three traits, one per family, no two colors alike, every trait had by a loved title at its bar
// and counted right, a well-formed sentence; and between consecutive loves the read grows instead of starting over.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import type { TasteFacts, TasteRead } from "./taste-read.ts"

const { NO_TASTE, hasTrait, rankFor, readTaste, strengthOf, traitsOf } =
	await import("./taste-read.ts")

const fixture = JSON.parse(
	readFileSync(new URL("./taste-read.fixture.json", import.meta.url), "utf8"),
) as {
	rolls: { label: string; titles: string[] }[]
	cases: Record<"ownerFive" | "epics" | "wellKnown", string[]>
	names: Record<string, string>
	facts: TasteFacts
}
const { facts, rolls, cases } = fixture

// A fixed shuffle, so every run reads the same sets.
let state = 20261204
const random = () => {
	state = (state + 0x6d2b79f5) | 0
	let t = Math.imul(state ^ (state >>> 15), 1 | state)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const shuffled = <T>(list: readonly T[]): T[] => {
	const out = [...list]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

const hueOf = (color: string) => Number(/hsl\((-?[\d.]+)/.exec(color)?.[1] ?? 0)
const apart = (a: number, b: number) => {
	const d = Math.abs(a - b) % 360
	return d > 180 ? 360 - d : d
}

/** Everything one read must satisfy. */
function check(read: TasteRead, loved: readonly string[], where: string) {
	const known = loved.filter((key) => facts.titles[key])
	const count = read.traits.length
	assert.ok(count === 2 || count === 3, `${count} traits (${where})`)
	assert.equal(read.state, "ready", where)
	assert.equal(
		new Set(read.traits.map((trait) => trait.family)).size,
		count,
		`a family twice (${where})`,
	)
	for (let i = 0; i < count; i++)
		for (let j = i + 1; j < count; j++)
			assert.ok(
				apart(hueOf(read.traits[i].hue), hueOf(read.traits[j].hue)) >= 30,
				`two colors alike: ${read.traits[i].hue} ${read.traits[j].hue} (${where})`,
			)
	for (const trait of read.traits) {
		const holders = known.filter((key) => hasTrait(facts, key, trait.key))
		assert.ok(holders.length > 0, `${trait.key}: no loved title has it (${where})`)
		assert.equal(trait.reach, holders.length, `${trait.key}: reach (${where})`)
		assert.equal(trait.of, known.length, `${trait.key}: of (${where})`)
		assert.deepEqual(trait.titles, holders, `${trait.key}: titles (${where})`)
		assert.ok(
			read.sentence.parts.some((part) => part.trait === trait.key),
			`${trait.key}: not in the sentence (${where})`,
		)
		assert.equal(
			trait.said === "all",
			trait.reach === known.length,
			`${trait.key}: said "${trait.said}" at ${trait.reach}/${known.length} (${where})`,
		)
	}
	for (const part of read.sentence.parts)
		if (part.trait)
			assert.ok(
				read.traits.some((trait) => trait.key === part.trait),
				`the sentence names ${part.trait}, the read doesn't (${where})`,
			)
	const text = read.sentence.text
	assert.equal(text, read.sentence.parts.map((part) => part.text).join(""), where)
	assert.match(text, /^[A-Z].*\.$/, where)
	assert.doesNotMatch(text, / {2}|,,| ,|\.\./, where)
}

/** Loves the titles one by one, as the page does (each read is handed the one before). */
function walk(loved: readonly string[], where: string): TasteRead[] {
	const reads: TasteRead[] = []
	let prev: TasteRead | null = null
	for (let n = 1; n <= loved.length; n++) {
		const at = `${where}, ${n} loved`
		const read = readTaste(facts, loved.slice(0, n), prev)
		check(read, loved.slice(0, n), at)
		if (prev) {
			const before = prev
			const kept = read.traits.filter((trait) => before.traits.some((was) => was.key === trait.key))
			// Nothing stays word for word: then a trait gave way to one of its own family (witty to satirical).
			if (!kept.length)
				assert.ok(
					read.traits.some((trait) => before.traits.some((was) => was.family === trait.family)),
					`nothing kept: "${before.sentence.text}" -> "${read.sentence.text}" (${at})`,
				)
			for (const trait of kept) {
				const was = before.traits.find((p) => p.key === trait.key)
				assert.ok(
					was && apart(hueOf(was.hue), hueOf(trait.hue)) <= 1,
					`${trait.key} changed color (${at})`,
				)
			}
		}
		prev = read
		reads.push(read)
	}
	return reads
}

test("nothing loved reads as nothing; a title without facts is left out", () => {
	assert.deepEqual(readTaste(facts, []), NO_TASTE)
	assert.equal(NO_TASTE.state, "empty")
	assert.deepEqual(NO_TASTE.traits, [])
	assert.equal(NO_TASTE.sentence.text, "")
	assert.equal(readTaste(facts, ["movie:1"]).state, "empty")
	const read = readTaste(facts, ["movie:1", "movie:603"])
	check(read, ["movie:1", "movie:603"], "one unknown, one known")
	assert.equal(read.traits[0].of, 1)
})

test("every title alone already gives two or three traits", () => {
	for (const key of Object.keys(facts.titles))
		check(readTaste(facts, [key]), [key], `single ${fixture.names[key] ?? key}`)
})

test("loving one to six titles of a roll, in several orders", () => {
	rolls.forEach((roll, r) => {
		for (let order = 0; order < 4; order++)
			walk(shuffled(roll.titles).slice(0, 6), `roll ${r + 1} "${roll.label}" order ${order + 1}`)
	})
})

test("unrelated titles (one from each roll) still get two or three traits each time", () => {
	for (let set = 0; set < 12; set++) {
		const loved = shuffled(rolls).map(
			(roll) => roll.titles[Math.floor(random() * roll.titles.length)],
		)
		walk([...new Set(loved)], `mixed ${set + 1}`)
	}
})

test("two tastes: three titles of one roll, then three of another", () => {
	for (let set = 0; set < 10; set++) {
		const [a, b] = shuffled(rolls)
		walk(
			[...new Set([...shuffled(a.titles).slice(0, 3), ...shuffled(b.titles).slice(0, 3)])],
			`two tastes ${set + 1}`,
		)
	}
})

test("more loved titles never shrink the read (True Blood, Spartacus, The Lord of the Rings, Troy, Deadwood)", () => {
	assert.deepEqual(
		walk(cases.ownerFive, "owner's five").map((read) => read.sentence.text),
		[
			"So far: a steamy, tongue-in-cheek, fantastical story.",
			"You go for macabre, steamy stories about politics.",
			"You mostly go for macabre, steamy stories, often fantastical.",
			"You mostly go for stories about war, with big spectacle, often steamy.",
			"You mostly go for violent stories, often about war, often with big spectacle.",
		],
	)
})

test("what every loved title has leads; a kept read stays word for word while it holds", () => {
	const reads = walk(cases.epics, "epics")
	assert.equal(reads[0].sentence.text, "So far: a violent story about war, with big spectacle.")
	assert.equal(
		reads[1].sentence.text,
		"You go for violent stories set in the past, one of them about war.",
	)
	assert.equal(
		reads[2].sentence.text,
		"You go for violent stories set in the past, often about war.",
	)
	for (const read of reads.slice(3))
		assert.equal(
			read.sentence.text,
			"You go for violent stories set in the past, mostly about war.",
		)
	assert.deepEqual(
		reads[6].traits.map((trait) => [trait.key, trait.said, trait.reach, trait.of]),
		[
			["violence", "all", 7, 7],
			["historical", "all", 7, 7],
			["warfare", "mostly", 6, 7],
		],
	)
})

test("titles with little in common: each trait is said at its own reach", () => {
	const reads = walk(cases.wellKnown, "well known")
	assert.equal(
		reads[4].sentence.text,
		"You often go for witty stories, just as often layered, sometimes with a strong visual style.",
	)
	assert.deepEqual(
		reads[4].traits.map((trait) => [trait.label, trait.reach]),
		[
			["Witty", 3],
			["Layered", 3],
			["Visual style", 2],
		],
	)
})

test("a read doesn't depend on the read before when there is none, and is the same for the same input", () => {
	const loved = cases.epics.slice(0, 4)
	assert.deepEqual(readTaste(facts, loved), readTaste(facts, loved, null))
	assert.deepEqual(readTaste(facts, loved), readTaste(facts, loved))
})

test("candidates rank by how many of the read's traits they have themselves", () => {
	const roll = rolls[0]
	const read = readTaste(facts, roll.titles.slice(0, 3))
	const candidates = rolls.slice(1, 4).flatMap((other) => other.titles.slice(0, 8))
	const ranked = rankFor(read, facts, candidates)
	assert.equal(ranked.order.length, new Set(candidates).size)
	let last = Number.POSITIVE_INFINITY
	for (const key of ranked.order) {
		const has = ranked.traits[key]
		assert.ok(has.length <= last, `not by how many traits: ${key}`)
		last = has.length
		assert.deepEqual(has, traitsOf(read, facts, key))
		for (const trait of has) assert.ok(hasTrait(facts, key, trait))
	}
	// A title without facts has no traits and no strength.
	assert.deepEqual(traitsOf(read, facts, "movie:1"), [])
	assert.equal(strengthOf(facts, "movie:1", read.traits[0].key), 0)
	assert.equal(hasTrait(facts, "movie:1", read.traits[0].key), false)
	assert.ok(strengthOf(facts, read.traits[0].titles[0], read.traits[0].key) > 0)
})

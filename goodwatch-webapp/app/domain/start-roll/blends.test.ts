// The pool's blends (blends.ts): the named ones are well-formed, and the rules for the ones nobody named.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const {
	FREE_PATTERNS,
	OBSCURE_TROPES,
	SPOKEN_TROPES,
	WRITTEN_BLENDS,
	combinationsOf,
	fairSample,
	mayJoin,
	saysTwice,
	wordOf,
} = await import("./blends.ts")
const { isRollSize, parseRollId, rollId } = await import("./roll-id.ts")
const { TROPES } = await import("~/domain/tropes/catalog")
const { ing } = await import("~/domain/browse/address")

test("every named blend has two or three different tags, a label, and an id of its own", () => {
	const ids = new Set<string>()
	const labels = new Set<string>()
	for (const blend of WRITTEN_BLENDS) {
		assert.ok(isRollSize(blend.parts.length), blend.label)
		assert.ok(blend.media === "movie" || blend.media === "show")
		assert.ok(blend.label.length >= 8 && blend.label.length <= 48, blend.label)
		const id = rollId(blend.media, blend.parts)
		assert.deepEqual(parseRollId(id)?.parts.length, blend.parts.length, blend.label)
		assert.ok(!ids.has(id), `twice: ${id}`)
		assert.ok(!labels.has(blend.label), `label twice: ${blend.label}`)
		ids.add(id)
		labels.add(blend.label)
		assert.ok(!saysTwice(blend.parts), blend.label)
	}
})

test("the tropes named in the blends and the rules are the catalog's", () => {
	const slugs = new Set(TROPES.map((trope) => trope.slug))
	const ids = new Set(TROPES.map((trope) => trope.id))
	for (const blend of WRITTEN_BLENDS)
		for (const part of blend.parts)
			if (part.family === "trope") assert.ok(slugs.has(part.slug), part.slug)
	for (const slug of SPOKEN_TROPES) assert.ok(slugs.has(slug), slug)
	for (const id of OBSCURE_TROPES) assert.ok(ids.has(id), id)
	// A trope that says itself in a sentence is never one only insiders know.
	for (const trope of TROPES)
		if (SPOKEN_TROPES.has(trope.slug)) assert.ok(!OBSCURE_TROPES.has(trope.id), trope.id)
})

test("a blend that says one thing twice is no roll", () => {
	assert.ok(saysTwice([ing("mood", "funny"), ing("genre", "comedy")]))
	assert.ok(saysTwice([ing("genre", "comedy"), ing("mood", "funny")]))
	assert.ok(saysTwice([ing("mood", "cozy"), ing("genre", "horror"), ing("mood", "scary")]))
	assert.ok(saysTwice([ing("trope", "chekhovs-gun"), ing("trope", "chekhovs-gunman")]))
	// Browse would say "about growing up about the mind".
	assert.ok(saysTwice([ing("mood", "growing-up"), ing("theme", "the-mind")]))
	assert.ok(!saysTwice([ing("mood", "funny"), ing("genre", "horror")]))
	assert.ok(!saysTwice([ing("mood", "growing-up"), ing("genre", "comedy")]))
	assert.equal(wordOf(ing("mood", "cozy")), "mood:cozy")
})

test("which tag may join the tags that stay", () => {
	const keep = [ing("mood", "cozy"), ing("genre", "comedy")]
	// Two moods blend, two tropes are one phrase; two genres, decades, countries, themes or styles don't.
	assert.ok(mayJoin(keep, ing("mood", "romantic")))
	assert.ok(mayJoin([ing("trope", "anti-hero")], ing("trope", "unreliable-narrator")))
	assert.ok(!mayJoin(keep, ing("genre", "drama")))
	assert.ok(!mayJoin([ing("decade", "1980s")], ing("decade", "1990s")))
	assert.ok(!mayJoin([ing("country", "japan")], ing("country", "france")))
	assert.ok(!mayJoin([ing("theme", "money")], ing("theme", "politics")))
	assert.ok(!mayJoin([ing("style", "slow-burn")], ing("style", "nonlinear")))
	// Never the same tag again, never one that says a kept tag twice.
	assert.ok(!mayJoin(keep, ing("mood", "cozy")))
	assert.ok(!mayJoin(keep, ing("mood", "funny")))
	assert.ok(mayJoin(keep, ing("decade", "1990s")))
	assert.ok(mayJoin(keep, ing("trope", "meet-cute")))
})

test("every combination of a pattern, once: the same family twice gives each pair once", () => {
	const vocabulary = { mood: ["cozy", "dark", "funny"], genre: ["comedy", "crime"] }
	const pairs = [...combinationsOf(vocabulary, ["mood", "genre"])].map((parts) =>
		parts.map(wordOf).join("+"),
	)
	assert.equal(pairs.length, 6)
	assert.equal(new Set(pairs).size, 6)
	const moods = [...combinationsOf(vocabulary, ["mood", "mood"])].map((parts) =>
		parts.map(wordOf).join("+"),
	)
	assert.deepEqual(moods, ["mood:cozy+mood:dark", "mood:cozy+mood:funny", "mood:dark+mood:funny"])
	assert.deepEqual([...combinationsOf(vocabulary, ["mood", "trope"])], [])
	const triples = [
		...combinationsOf({ ...vocabulary, decade: ["1980s"] }, ["mood", "genre", "decade"]),
	]
	assert.equal(triples.length, 6)
	for (const parts of triples) assert.equal(parts.length, 3)
})

test("a pattern's sample holds its quota, and no word more than its share", () => {
	const moods = ["cozy", "dark", "funny", "sad"]
	const genres = ["comedy", "crime", "drama", "horror", "western"]
	const valid = moods.flatMap((mood) =>
		genres.map((genre) => ({ parts: [ing("mood", mood), ing("genre", genre)] })),
	)
	const picked = fairSample(valid, 8)
	assert.equal(picked.length, 8)
	const count = new Map<string, number>()
	for (const blend of picked)
		for (const part of blend.parts) count.set(wordOf(part), (count.get(wordOf(part)) ?? 0) + 1)
	// Eight places, four moods: a mood holds at most three (its share and one more); five genres: at most three.
	for (const [word, n] of count) assert.ok(n <= 3, `${word} ${n}`)
	// So the first mood can't take all eight places: three moods at least.
	assert.ok([...count.keys()].filter((word) => word.startsWith("mood:")).length >= 3)
	// The first valid ones in order, as far as the shares allow.
	assert.deepEqual(picked.slice(0, 3), valid.slice(0, 3))
	assert.deepEqual(fairSample(valid.slice(0, 2), 8), valid.slice(0, 2))
	assert.deepEqual(fairSample(valid, 0), [])
})

test("the patterns are pairs and triples of the families a roll is made of", () => {
	const families = new Set(["mood", "genre", "theme", "style", "decade", "country", "trope"])
	for (const pattern of FREE_PATTERNS) {
		assert.ok(isRollSize(pattern.families.length))
		for (const family of pattern.families) assert.ok(families.has(family), family)
		assert.ok(pattern.movie + pattern.show > 0)
	}
})

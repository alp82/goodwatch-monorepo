// The room lighting's mapping (grades.ts): every picker word lights the room, and a roll is lit by its first mood,
// theme or style, else softly by its own color.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const {
	COLOR_LIGHT,
	GRADES,
	GRADE_KEYS,
	GRADE_OF_WORD,
	REST_DIM,
	gradeOfRoll,
	gradeOfWord,
	layersOf,
} = await import("./grades.ts")
const { WORDS, WORD_BY_ID } = await import("~/domain/taste-picker")
const { MOOD_BY_KEY } = await import("~/domain/moods")

const BLENDS = ["soft-light", "screen", "multiply", "saturation", "color", "overlay"]

test("every grade has layers with a known blend and an opacity in (0, 1]", () => {
	for (const key of GRADE_KEYS) {
		assert.ok(GRADES[key].length > 0, key)
		for (const layer of [...GRADES[key], ...REST_DIM]) {
			assert.ok(BLENDS.includes(layer.blend), `${key} ${layer.blend}`)
			assert.ok(layer.o > 0 && layer.o <= 1, `${key} ${layer.o}`)
		}
	}
	assert.equal(GRADES.mystery, GRADES.mysterious)
})

test("the spec's values, exactly: crime multiplies at 0.37, the bright moods lift gently", () => {
	assert.deepEqual(
		GRADES.mysterious.map((l) => [l.blend, l.o]),
		[
			["saturation", 0.72],
			["color", 0.5],
			["multiply", 0.37],
		],
	)
	assert.deepEqual(
		GRADES.feelgood.map((l) => l.o),
		[0.4, 0.09],
	)
	assert.deepEqual(
		GRADES.action.map((l) => [l.blend, l.o]),
		[
			["overlay", 0.46],
			["soft-light", 0.85],
		],
	)
	assert.equal(GRADES.funny[0].bg, MOOD_BY_KEY.funny.hue)
	assert.deepEqual(REST_DIM, [
		{ bg: "rgb(24 28 40)", blend: "multiply", o: 0.2 },
		{ bg: "#808080", blend: "saturation", o: 0.14 },
	])
	assert.equal(COLOR_LIGHT, 0.5)
})

test("every picker word lights the room: a mood its own grade, a theme or style its grade or its own color", () => {
	for (const word of WORDS) {
		const grade = gradeOfWord(word.id)
		assert.ok(grade, word.id)
		if (word.kind === "mood") assert.equal(grade, word.key)
		else assert.ok(word.id in GRADE_OF_WORD, `${word.id} is mapped`)
		assert.ok(layersOf(grade).length > 0, word.id)
	}
	// The table names only picker words.
	for (const id of Object.keys(GRADE_OF_WORD)) assert.ok(WORD_BY_ID[id], id)
	assert.equal(gradeOfWord("t:crime"), "mysterious")
	assert.equal(gradeOfWord("s:slow"), "heavy")
	const documentary = gradeOfWord("s:documentary")
	assert.equal(documentary, `color:${WORD_BY_ID["s:documentary"].hue}`)
	assert.deepEqual(layersOf(documentary ?? "funny"), [
		{
			bg: WORD_BY_ID["s:documentary"].hue,
			blend: "soft-light",
			o: COLOR_LIGHT,
		},
	])
	assert.equal(gradeOfWord("m:nope"), null)
})

const tag = (kind: string, name: string, hue: string | null = "#123456") => ({ kind, name, hue })

test("a roll is lit by its first mood, theme or style, wherever it stands among the tags", () => {
	assert.equal(gradeOfRoll([tag("mood", "Scary"), tag("trope", "Big Damn Heroes")]), "scary")
	assert.equal(gradeOfRoll([tag("genre", "Comedy", null), tag("mood", "Funny")]), "funny")
	// A theme or a style by its picker word's grade.
	assert.equal(
		gradeOfRoll([tag("trope", "Heist"), tag("theme", WORD_BY_ID["t:crime"].name)]),
		"mysterious",
	)
	assert.equal(
		gradeOfRoll([tag("style", WORD_BY_ID["s:slow"].name), tag("mood", "Funny")]),
		"heavy",
	)
	// Every mood and every picker word, as a roll names them, lights the room.
	for (const word of WORDS) assert.ok(gradeOfRoll([tag(word.kind, word.name, word.hue)]), word.id)
})

test("a roll without such a tag takes its own color, softly; one of plain tags leaves the room as it rests", () => {
	const trope = gradeOfRoll([tag("era", "1980s", null), tag("trope", "Chekhov's Gun", "#38bdf8")])
	assert.equal(trope, "color:#38bdf8")
	assert.deepEqual(layersOf(trope ?? "funny"), [
		{ bg: "#38bdf8", blend: "soft-light", o: COLOR_LIGHT },
	])
	// A style without a grade of its own tints with its own color, not another tag's.
	const talky = WORD_BY_ID["s:talky"]
	assert.equal(
		gradeOfRoll([tag("trope", "Heist", "#ff0000"), tag("style", talky.name, talky.hue)]),
		`color:${talky.hue}`,
	)
	// A word the site doesn't know is passed over.
	assert.equal(
		gradeOfRoll([tag("mood", "Nope", null), tag("trope", "Heist", "#ff0000")]),
		"color:#ff0000",
	)
	assert.equal(gradeOfRoll([tag("genre", "Action", null), tag("era", "1990s", null)]), null)
	assert.equal(gradeOfRoll([]), null)
})

import { MOODS, MOOD_BY_KEY, type MoodKey } from "~/domain/moods"
import { WORDS, WORD_BY_ID } from "~/domain/taste-picker"
// The start page's room lighting (docs/implementation/start-page-redesign.md, "Room lighting"): the room takes on the
// color of the roll on show, as full-size color layers over the painting that crossfade (RoomGrade.tsx). Only the
// color grade and the resting dim ship; no moving effects.
//
// What lights the room: the roll's first mood, theme or style; without one, the roll's own color, softly; a roll of
// plain tags (a genre from a decade) leaves the room as it rests. Pure, so the mapping is tested without React
// (grades.test.ts).

export type Blend = "soft-light" | "screen" | "multiply" | "saturation" | "color" | "overlay"

/** One full-size layer over the room: a color, how it blends with the room under it, at an opacity. */
export interface Layer {
	bg: string
	blend: Blend
	o: number
}

export const GRADE_KEYS = [
	"feelgood",
	"funny",
	"romance",
	"action",
	"scary",
	"mysterious",
	"mystery",
	"mind",
	"heavy",
	"otherworldly",
	"adventurous",
	"history",
	"growing",
	"tense",
	"dark",
	"deep",
	"magical",
	"quirky",
] as const
export type GradeKey = (typeof GRADE_KEYS)[number]

/** A grade key, a color of the roll's own (`color:#hex`), or null for the resting room. */
export type Grade = GradeKey | `color:${string}` | null

const GRAY = "#808080"
const hue = (mood: MoodKey) => MOOD_BY_KEY[mood].hue

/**
 * The layers per grade, bottom to top. `soft-light` tints and warms without flattening, `screen` lifts the light,
 * `multiply` darkens and cools, `saturation` with a gray drains color, `color` gives a cast, `overlay` tints and adds
 * contrast. The bright moods lift the dimmed resting room gently; crime keeps a drained, cold noir cast without
 * going too dark.
 */
const CRIME: Layer[] = [
	{ bg: GRAY, blend: "saturation", o: 0.72 },
	{ bg: hue("mysterious"), blend: "color", o: 0.5 },
	{ bg: "rgb(20 30 50)", blend: "multiply", o: 0.37 },
]

export const GRADES: Readonly<Record<GradeKey, readonly Layer[]>> = {
	feelgood: [
		{ bg: hue("feelgood"), blend: "soft-light", o: 0.4 },
		{ bg: "rgb(255 196 130)", blend: "screen", o: 0.09 },
	],
	funny: [
		{ bg: hue("funny"), blend: "soft-light", o: 0.34 },
		{ bg: "rgb(255 236 150)", blend: "screen", o: 0.08 },
	],
	romance: [
		{ bg: hue("romance"), blend: "soft-light", o: 0.4 },
		{ bg: "rgb(255 150 190)", blend: "screen", o: 0.065 },
	],
	action: [
		{ bg: hue("action"), blend: "overlay", o: 0.46 },
		{ bg: "rgb(40 10 10)", blend: "soft-light", o: 0.85 },
	],
	scary: [
		{ bg: GRAY, blend: "saturation", o: 0.75 },
		{ bg: "rgb(30 52 72)", blend: "multiply", o: 0.88 },
		{ bg: hue("scary"), blend: "soft-light", o: 0.32 },
	],
	mysterious: CRIME,
	mystery: CRIME,
	mind: [
		{ bg: hue("mind"), blend: "color", o: 0.5 },
		{ bg: hue("mind"), blend: "soft-light", o: 0.78 },
	],
	heavy: [
		{ bg: GRAY, blend: "saturation", o: 0.92 },
		{ bg: "rgb(52 58 70)", blend: "multiply", o: 0.72 },
	],
	otherworldly: [
		{ bg: hue("otherworldly"), blend: "soft-light", o: 0.36 },
		{ bg: "rgb(20 60 80)", blend: "multiply", o: 0.12 },
	],
	adventurous: [{ bg: hue("adventurous"), blend: "soft-light", o: 0.45 }],
	history: [
		{ bg: GRAY, blend: "saturation", o: 0.72 },
		{ bg: "#d4a373", blend: "soft-light", o: 1 },
	],
	growing: [
		{ bg: hue("growing"), blend: "soft-light", o: 0.31 },
		{ bg: "rgb(255 220 250)", blend: "screen", o: 0.08 },
	],
	tense: [
		{ bg: GRAY, blend: "saturation", o: 0.5 },
		{ bg: hue("tense"), blend: "soft-light", o: 0.42 },
		{ bg: "rgb(30 36 48)", blend: "multiply", o: 0.3 },
	],
	dark: [
		{ bg: GRAY, blend: "saturation", o: 0.8 },
		{ bg: "rgb(28 30 42)", blend: "multiply", o: 0.78 },
		{ bg: hue("dark"), blend: "soft-light", o: 0.24 },
	],
	deep: [
		{ bg: hue("deep"), blend: "color", o: 0.36 },
		{ bg: hue("deep"), blend: "soft-light", o: 0.5 },
	],
	magical: [
		{ bg: hue("magical"), blend: "soft-light", o: 0.42 },
		{ bg: "rgb(205 185 255)", blend: "screen", o: 0.09 },
	],
	quirky: [
		{ bg: hue("quirky"), blend: "soft-light", o: 0.38 },
		{ bg: "rgb(255 230 170)", blend: "screen", o: 0.07 },
	],
}

/** The resting room: a little dimmer and flatter while no grade is on, so a bright grade visibly lifts it. */
export const REST_DIM: readonly Layer[] = [
	{ bg: "rgb(24 28 40)", blend: "multiply", o: 0.2 },
	{ bg: GRAY, blend: "saturation", o: 0.14 },
]

/**
 * A color without a grade (a trope's, or a theme's or style's that has none) tints the room softly, soft-light at
 * this opacity: stronger, a warm color turns the whole room hot.
 */
export const COLOR_LIGHT = 0.5

/** Themes and styles onto a grade (by taste picker id); null tints with the word's own color. Moods are their own. */
export const GRADE_OF_WORD: Readonly<Record<string, GradeKey | null>> = {
	"t:crime": "mysterious",
	"t:mystery": "mystery",
	"t:war": "heavy",
	"t:politics": "mysterious",
	"t:true": "history",
	"t:history": "history",
	"t:growing": "growing",
	"t:family": "feelgood",
	"t:mind": "mind",
	"t:showbiz": "funny",
	"t:sports": "action",
	"t:money": "mysterious",
	"t:future": "otherworldly",
	"t:fantasy": "otherworldly",
	"s:animated": "growing",
	"s:documentary": null,
	"s:spectacle": "action",
	"s:stylized": "mind",
	"s:music": "romance",
	"s:slow": "heavy",
	"s:fast": "action",
	"s:talky": null,
	"s:nonlinear": "mind",
	"s:graphic": "scary",
}

const isGradeKey = (key: string): key is GradeKey => (GRADE_KEYS as readonly string[]).includes(key)

/** A word's grade: a mood's own, a theme's or style's from GRADE_OF_WORD, else its own color; null for no word. */
export function gradeOfWord(id: string): Grade {
	const word = WORD_BY_ID[id]
	if (!word) return null
	if (word.kind === "mood" && isGradeKey(word.key)) return word.key
	return GRADE_OF_WORD[id] ?? `color:${word.hue}`
}

/**
 * The room's grade for a roll (roll/RollStage.tsx): its first mood, theme or style lights the room; without one, the
 * first tag's color that has one (a trope's) tints it softly; a roll of plain tags (a genre from a decade) leaves the
 * room as it rests. A tag is matched by its name: a roll spells its tags as Browse does, not by picker id.
 */
export function gradeOfRoll(
	tags: readonly { kind: string; name: string; hue: string | null }[],
): Grade {
	for (const tag of tags) {
		if (tag.kind === "mood") {
			const mood = MOODS.find((m) => m.name === tag.name)
			if (mood && isGradeKey(mood.key)) return mood.key
		}
		if (tag.kind === "theme" || tag.kind === "style") {
			const word = WORDS.find((w) => w.kind === tag.kind && w.name === tag.name)
			const grade = word ? gradeOfWord(word.id) : null
			if (grade) return grade
		}
	}
	const hue = tags.find((tag) => tag.hue)?.hue
	return hue ? `color:${hue}` : null
}

/** A grade's layers: its table entry, or one soft-light layer of a color. */
export function layersOf(grade: Exclude<Grade, null>): readonly Layer[] {
	if (grade.startsWith("color:"))
		return [{ bg: grade.slice(6), blend: "soft-light", o: COLOR_LIGHT }]
	return isGradeKey(grade) ? GRADES[grade] : []
}

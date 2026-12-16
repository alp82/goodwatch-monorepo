// What the TV's rating strip (RatingStrip.tsx) reads of the focus, and what it says about it. Pure, so the words
// and the rule stay in one place and have tests.
//
// The strip is the web's score strip (ui/scoring/ScoreStrip.tsx) at TV size: the ten exact scores in one row, low on
// the left, high on the right. A score's name is read from `scoreLabels`.
import { scoreLabels } from "../../../utils/ratings.ts"

/** The score the focus is on, or null while the focus is on another key (the bar, "Haven't seen it"). */
export function stripFocus(focused: string): number | null {
	const [kind, arg] = focused.split(":")
	const score = Number(arg)
	return kind === "score" && Number.isInteger(score) && score >= 1 && score <= 10 ? score : null
}

/** A score with its name: "8 · Great". */
export const scoreWords = (score: number) => `${score} · ${scoreLabels[score]}`

/** What the focus would give, in words: "8 · Great". Null while the focus is not on the strip. */
export function stripSays(focused: string): string | null {
	const on = stripFocus(focused)
	return on == null ? null : scoreWords(on)
}

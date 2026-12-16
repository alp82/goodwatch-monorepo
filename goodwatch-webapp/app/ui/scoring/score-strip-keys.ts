// What a press on the score strip (ScoreStrip.tsx) asks for. Pure, so the rules have tests.
//
// A key gives its score. Where the host can take a score back (it passes onClear), the chosen key clears it, as do
// Delete and Backspace. With the focus in the strip, 1 to 9 and 0 (10) give a score the same way. Arrows, Home and
// End only move the focus: every score is a save, so nothing saves until a key is pressed.
import type { Score } from "~/server/scores.server"

export type StripIntent =
	| { type: "pick"; score: Score }
	| { type: "clear" }
	| { type: "focus"; score: Score }

type Press = { key: string; repeat: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean }

const clamp = (n: number) => Math.min(10, Math.max(1, n)) as Score

/** A press on the key for `score` while `value` is chosen. */
export function stripPress(score: Score, value: Score | null, canClear: boolean): StripIntent {
	return canClear && value === score ? { type: "clear" } : { type: "pick", score }
}

/**
 * Held keys that would otherwise fire repeated saves or immediately clear a just-picked score (Enter and Space
 * synthesize repeated button clicks; digits, Delete and Backspace must not repeat or bubble).
 */
export function blocksRepeat(press: Pick<Press, "key" | "repeat">): boolean {
	if (!press.repeat) return false
	return (
		press.key === "Enter" ||
		press.key === " " ||
		press.key === "Delete" ||
		press.key === "Backspace" ||
		/^[0-9]$/.test(press.key)
	)
}

/**
 * A keydown inside the strip, with `focused` the key that has the focus (null when none does). Null for a key the
 * strip doesn't take, for a held key's repeat (a held digit never scores twice) and for keys with a modifier.
 */
export function stripKey(
	press: Press,
	value: Score | null,
	focused: Score | null,
	canClear: boolean,
): StripIntent | null {
	if (press.metaKey || press.ctrlKey || press.altKey) return null
	const from = focused ?? value
	switch (press.key) {
		case "ArrowLeft":
			return { type: "focus", score: clamp(from == null ? 1 : from - 1) }
		case "ArrowRight":
			return { type: "focus", score: clamp(from == null ? 1 : from + 1) }
		case "Home":
			return { type: "focus", score: 1 }
		case "End":
			return { type: "focus", score: 10 }
	}
	if (press.repeat) return null
	if (press.key === "Delete" || press.key === "Backspace")
		return canClear && value != null ? { type: "clear" } : null
	if (/^[0-9]$/.test(press.key)) {
		const score = (press.key === "0" ? 10 : Number(press.key)) as Score
		return stripPress(score, value, canClear)
	}
	return null
}

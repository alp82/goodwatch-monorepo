// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": the hero's why, written
// out. "Recommended because it is dreamlike and darkly funny, like the three you loved." Pure.
// Honest by the read's own rules (taste.ts): a quality is only said of the recommendation when it has it itself
// (`pick.shared`: what it has of the read's qualities; with one loved title, what both have), and "like the three you
// loved" only when every loved title has it too. When the read is of some of them ("Two of your three are ..."), the
// sentence says so: "like two of the three you loved". A recommendation that shares none of the read's words is
// there because it sits close to one loved title, and that is what its sentence says.
import { shortTitle } from "./loved"
import type { Pick } from "./picks"
import { type Learned, QUALITIES, inOrder, phrase } from "./taste"

/** A piece of the sentence: plain words, a quality's words (hued by its key), or a title's name. */
export type WhyPiece = { text: string; key?: string; name?: true }

const NUMBER = ["no", "one", "two", "three", "four", "five", "six"]

/** "dreamlike, darkly funny and offbeat" for qualities that all stand before "story". */
function plain(keys: readonly string[]): WhyPiece[] {
	const out: WhyPiece[] = []
	keys.forEach((key, i) => {
		if (i) out.push({ text: i === keys.length - 1 ? " and " : ", " })
		// As the read says it ("dark, darkly funny" would say dark twice).
		out.push({ text: key === "dark_humor" && keys.includes("bleakness") ? "funny" : QUALITIES[key].words, key })
	})
	return out
}

/** Who the recommendation is like: the loved titles that have every quality said. */
function likeOf(loved: readonly { title: string }[], learned: Learned): WhyPiece[] {
	const n = loved.length
	if (n === 1) return [{ text: ", like " }, { text: shortTitle(loved[0].title), name: true }, { text: "." }]
	const count = NUMBER[n] ?? String(n)
	if (learned.reach === "most" && learned.among < n)
		return [{ text: `, like ${NUMBER[learned.among] ?? learned.among} of the ${count} you loved.` }]
	return [{ text: `, like the ${count} you loved.` }]
}

export function whyOf(
	pick: Pick,
	/** Oldest first. */
	loved: readonly { title: string }[],
	learned: Learned,
	/** The loved title that brought it, as a sentence carries it. */
	closeTo: string | null,
): WhyPiece[] {
	const shared = inOrder(pick.shared).filter((key) => QUALITIES[key])
	if (!shared.length || !loved.length) {
		if (!closeTo) return [{ text: "Recommended because it sits close to what you loved." }]
		return [
			{ text: "Recommended because it sits close to " },
			{ text: closeTo, name: true },
			{ text: loved.length > 1 ? ", one you loved." : "." },
		]
	}
	const allBefore = shared.every((key) => QUALITIES[key].role === "adj")
	return [
		{ text: "Recommended because it is " },
		// "dark, funny and offbeat", or with what stands after "story": "a dark story about crime".
		...(allBefore ? plain(shared) : phrase(shared, true)),
		...likeOf(loved, learned),
	]
}

export const whyText = (pieces: readonly WhyPiece[]) => pieces.map((piece) => piece.text).join("")

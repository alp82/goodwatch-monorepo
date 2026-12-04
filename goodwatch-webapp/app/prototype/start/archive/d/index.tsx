// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Variant d, "The room deals": today's painted room without its search field and mood picker. The room deals a hand
// of five sparks as cards in front of the sofa; a chosen card lights the room in its color and opens its whole list
// right under the room. Page.tsx has the page, d.css the look.
import { useMemo } from "react"
import {
	type MemberVariantProps,
	type StartVariant,
	type StartVariantProps,
	useMemberData,
} from "~/prototype/start/kit"
import { Page } from "./Page"
import { idOf } from "./model"
import "./d.css"

const NONE: ReadonlySet<string> = new Set()

function Guest(props: StartVariantProps) {
	return <Page {...props} member={null} own={NONE} />
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	// What the doors under the room show from the first paint: the cards' posters stay clear of these.
	const own = useMemo(
		() =>
			new Set([
				...(start.continue?.titles ?? []).map((show) => idOf(show.card)),
				...(start.wishlist?.titles ?? []).map(idOf),
			]),
		[start],
	)
	return <Page {...rest} member={data} own={own} />
}

const variant: StartVariant = {
	key: "d",
	name: "The room deals",
	notes:
		"Today's room with the search field and the mood picker taken out: it deals a hand of five sparks as cards in front of the sofa, and a chosen card lights the room in its color and opens its whole list right under it, the rest of the hand a row to hop along. Keeps the painted room as the stage.",
	Guest,
	Member,
}
export default variant

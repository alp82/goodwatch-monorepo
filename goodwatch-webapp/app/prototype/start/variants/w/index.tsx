// PROTOTYPE (start page, round 5) - throwaway, never merge.
// Variant w, "Because you loved": round 3's "Title card" (k) where the rolled results are the quiz and the answer
// explains itself.
//
// - Above the results nothing changed from k: "How about", the spark's name (the H1), its line, its two or three
//   tags as large hued words, the amber dice, over the room framed high and narrow. A tag opens the kit's one picker
//   (TagPicker: search, tabs, tropes, Keep while rolling, Remove).
// - A guest's two rows of results stand a size up (seven across on a wide screen, three on a phone) and every poster
//   is the kit's LovePoster: a tap anywhere on it says "I loved this", nothing else (the small "i" opens the title).
//   One plain line on the grid's top edge says so. "Show all" and the spark's own page stay under the rows.
// - Right under them, "Your picks so far" (Lanes.tsx): three lanes, empty at first as dashed places. A loved title
//   takes the first free lane: it stands small at the lane's left ("Because you loved Arrival", with a remove
//   button) and its own picks fill the lane, each with the site's match pill and the qualities it shares. A second
//   loved title fills the second lane, a third the third; a fourth takes the place of the one loved first, and the
//   panel says so and offers it back. With three lanes taken, today's sign-up nudge stands at the panel's foot.
// - The loved titles live in the session (sessionStorage), so they outlive rolls and reloads. No pick stands in two
//   lanes, in the results above, or among the loved titles.
// - No "All three together" row: read with real results, the three blended are either a repeat of what the lanes
//   show already (three titles of one spark) or bland (three from different rolls). The lanes are the answer.
// - A member keeps k's page: their lists as a pill group on top, posters that open their titles, no panel.
// - As in k: the address carries the roll (`?spark=` with the deal's `seed`), the rolls so far stand on the grid's
//   top edge, and the roll stays in reach in a bar once the dice has scrolled away.
import {
	type MemberVariantProps,
	type StartVariant,
	type StartVariantProps,
	useMemberData,
} from "~/prototype/start/kit"
import { Page } from "./Page"
import "./w.css"

function Guest(props: StartVariantProps) {
	return <Page {...props} member={null} />
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	return <Page {...rest} member={data} />
}

const variant: StartVariant = {
	key: "w",
	name: "Because you loved",
	notes:
		"The answer explains itself: a guest's rolled results are whole-poster love toggles, and under them Your picks so far holds one lane per loved title (Because you loved Arrival, then its own picks with match pills and shared qualities), up to three, then the sign-up nudge. Keeps the painted room exactly as k frames it.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant

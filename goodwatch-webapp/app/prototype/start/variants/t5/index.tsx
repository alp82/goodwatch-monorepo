// PROTOTYPE (start page, round 10) - throwaway, never merge. Variant t5: t1's page (../t1/Page.tsx) with the sheet's top as round 9 had it and a phone's recommendations as one
// rail of small posters: s2's sheet with only the posters smaller.
import { makeVariant } from "../t1/Page"

export default makeVariant({
	key: "t5",
	name: "Still, rail, roomy head",
	notes:
		"t1 with two changes (B, C). Same in all five: no round arrows and no Show all, two quiet pills (\"Back\" / \"More\") page the results and the recommendations; no slogan row, the H1 visually hidden. Options: A trailer = still · B phone recommendations = small rail (4.5 in sight) · C sheet head = roomy (round 9's: the fan in the middle, a line per trait, the big Save button): s2's sheet with only the posters smaller, the most careful step. Keeps the painted room.",
	options: {
		results: "grid2",
		cue: "fade",
		hero: "tags",
		cta: "ledge",
		ctaLabel: "Create account",
		pager: "more",
		trailer: "still",
		recs: "rail",
		drift: "one",
		head: "roomy",
	},
})

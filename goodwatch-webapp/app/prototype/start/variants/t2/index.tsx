// PROTOTYPE (start page, round 10) - throwaway, never merge. Variant t2: t1's page (../t1/Page.tsx) with the trailer as a compact pill and a phone's recommendations as one rail of
// small posters.
import { makeVariant } from "../t1/Page"

export default makeVariant({
	key: "t2",
	name: "Pill, small rail",
	notes:
		"t1 with two changes (A, B). Same in all five: no round arrows and no Show all, two quiet pills (\"Back\" / \"More\") page the results and the recommendations; no slogan row, the H1 visually hidden. Options: A trailer = pill (a tiny TV-screen glyph with a play triangle, \"How it works\", the film's length) · B phone recommendations = small rail (4.5 small posters in sight, the cut poster and the edge fade say it scrolls), in the sheet and in the page · C sheet head = compact. Keeps the painted room.",
	options: {
		results: "grid2",
		cue: "fade",
		hero: "tags",
		cta: "ledge",
		ctaLabel: "Create account",
		pager: "more",
		trailer: "pill",
		recs: "rail",
		drift: "one",
		head: "compact",
	},
})

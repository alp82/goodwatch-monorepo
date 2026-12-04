// PROTOTYPE (start page, round 10) - throwaway, never merge. Variant t1: s2 optimized after ROUND10's three points,
// the round's base setting and the builder's recommendation. The page, its sheet and everything else are in this
// folder (Page.tsx); t2 to t5 register the same page with one or two options changed.
import { makeVariant } from "./Page"

export default makeVariant({
	key: "t1",
	name: "Still, grid of eight",
	notes:
		"s2 with ROUND10's three points; the round's base. Same in all five: no round arrows and no Show all, two quiet pills (\"Back\" / \"More\") page the results and the recommendations; no slogan row, the H1 visually hidden. Options: A trailer = still (a 16:9 still of the intro's TV, \"How it works\" beside it) · B phone recommendations = grid (4 x 2 small posters, the pills page to the next eight), in the sheet and in the page · C sheet head = compact (small fan in the heading's line, close trait columns, one slim Save strip). Keeps the painted room.",
	options: {
		results: "grid2",
		cue: "fade",
		hero: "tags",
		cta: "ledge",
		ctaLabel: "Create account",
		pager: "more",
		trailer: "still",
		recs: "grid",
		drift: "one",
		head: "compact",
	},
})

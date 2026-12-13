// A taste portrait without what is relative to its subject, for showing it to others (portrait.server.ts). Pure.
import type {
	EveryoneView,
	FingerprintView,
	PortraitTitle,
	SidesView,
} from "../taste-portrait/view.ts"

/**
 * A portrait without what is relative to its subject (match, reasons, services, suggestions).
 *
 * Every title list in a portrait is picked by the subject's scores: a group's titles rated 7 or more, an attribute's
 * carriers among loved titles (weighted by score), the titles they rated lowest, the exceptions, the most-them row
 * drawn from the carriers, and what they rated past a group (best first). Even with Seen visible, listing them would
 * give the scores away, so without Scores no title is listed (owner decision Q75).
 */
export function publicView<V extends SidesView | EveryoneView | FingerprintView>(
	view: V,
	scores: boolean,
): V {
	const showTitles = scores
	const titles: Record<string, PortraitTitle> = {}
	const keep = new Set<number>()
	if (view.tab === "sides")
		for (const side of view.sides) {
			for (const key of side.here) keep.add(key)
			if (side.image !== null) keep.add(side.image)
			for (const edge of side.edges) for (const key of edge.rated) keep.add(key)
		}
	else if (view.tab === "everyone") {
		if (scores) for (const row of [...view.higher, ...view.lower]) keep.add(row.key)
	} else {
		for (const key of view.mostYou) keep.add(key)
		for (const a of view.attributes) {
			for (const key of [...a.carriers, ...a.against]) keep.add(key)
			if (a.exception !== null) keep.add(a.exception)
		}
	}
	for (const [key, title] of Object.entries(view.titles))
		if (showTitles && keep.has(Number(key)))
			titles[key] = {
				...title,
				mine: scores ? title.mine : null,
				match: null,
				onMyServices: null,
				reasons: [],
				services: null,
			}
	if (view.tab === "sides")
		return {
			...view,
			titles,
			hasServices: false,
			services: [],
			sides: view.sides.map((side) => ({
				...side,
				here: showTitles ? side.here : [],
				image: showTitles ? side.image : null,
				moreOfThis: [],
				// A side's image is a typical loved title; an edge's image is its first suggestion, which goes.
				edges: side.edges.map((edge) => ({
					...edge,
					// "You've rated 12 titles like this, 6.8 on average. Usually you give 7.4."
					why: scores ? edge.why : "",
					rated: showTitles ? edge.rated : [],
					average: scores ? edge.average : null,
					suggestions: [],
					image: null,
				})),
			})),
		} as V
	// Without Scores, nothing measured from them: the rows, the agreement and its headline, the mean gap (with the public GoodWatch
	// average it gives their average score back), the gap bars and how many scores were counted.
	if (view.tab === "everyone")
		return {
			...view,
			titles,
			...(scores
				? {}
				: {
						headline: "",
						higher: [],
						lower: [],
						agreement: 0,
						offset: 0,
						counted: 0,
						attributes: [],
						genres: [],
						gapGroups: { genres: [], traits: [] },
					}),
		} as V
	// The defining titles are for the subject's own Taste page; the profile shows the carriers.
	return {
		...view,
		titles,
		mostYou: showTitles ? view.mostYou : [],
		attributes: view.attributes.map((a) => ({
			...a,
			carriers: showTitles ? a.carriers : [],
			against: showTitles ? a.against : [],
			exception: showTitles ? a.exception : null,
			defining: [],
			lift: scores ? a.lift : null,
			vs: scores ? a.vs : null,
		})),
	} as V
}

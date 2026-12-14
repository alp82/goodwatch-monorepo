import { selectionSources, type Selection } from "../../domain/badge-selection.ts"
import type { Change } from "./activity.ts"
import type { Counts } from "./rules.ts"
export { chosenFilters } from "../../domain/badge-selection.ts"
const key = (r: Change) => r.type + ":" + r.id
/** Chronological, member-scoped journal. Copy the last deliberate pick into durable evidence. */
export function linkSelections(rows: Change[]) {
	const latest = new Map<string, Selection>()
	const linked: Change[] = []
	for (const row of rows) {
		if (row.imported || row.source === "undo" || row.source === "date" || row.part) continue
		if (
			row.kind === "open" &&
			row.selection &&
			(selectionSources.includes(row.source) ||
				row.source === "yep-history" ||
				row.source === "ai-pick" ||
				row.source === "discord-pick") &&
			row.source === row.selection.source
		)
			latest.set(key(row), row.selection)
		if (row.kind || !(row.watch || (row.score && !row.previous))) continue
		const pick = row.selection ?? latest.get(key(row))
		if (pick && row.at >= pick.at && row.at - pick.at <= 30 * 86400000)
			linked.push({ ...row, selection: pick })
	}
	return linked
}
const scoreRules: Record<string, string> = {
	find: "found-it",
	concept: "an-idea-first",
	themes: "common-threads",
	styles: "your-style",
	similar: "something-like-this",
	match: "taste-dial",
	awards: "award-search",
}
const watchRules: Record<string, string> = {
	words: "in-plain-words",
	moods: "in-the-mood",
	trope: "trope-finder",
	services: "already-included",
	close: "right-at-home",
}
export function discoveryCounts(
	rows: Change[],
	actions: Change[] = [],
	servicesAt: (at: number) => number[] = () => [],
	community?: { hidden: ReadonlySet<string>; following: ReadonlyMap<string, number> },
) {
	const results: Counts = {}
	const groups = new Map<string, Set<string>>()
	const distinct = new Map<string, Set<string>>()
	function add(id: string, r: Change, entity?: string) {
		const keys = groups.get(id) ?? new Set<string>()
		if (entity) {
			const seen = distinct.get(id) ?? new Set<string>()
			if (seen.has(entity) || keys.has(key(r))) return
			seen.add(entity)
			distinct.set(id, seen)
		}
		keys.add(key(r))
		groups.set(id, keys)
	}
	// Both actions must trace back to the same member and surface. Watches may precede or follow scores.
	const activityKey = (r: Change) =>
		JSON.stringify([key(r), r.selection?.source, r.selection?.entity])
	const eligible = (r: Change) => {
		const pick = r.selection
		if (!pick?.entity || community?.hidden.has(pick.entity)) return false
		if (pick.source === "pulse") return true
		if (pick.source !== "following") return false
		return !community || (community.following.get(pick.entity) ?? Infinity) <= pick.at
	}
	const watched = new Set(rows.filter((r) => r.watch && eligible(r)).map(activityKey))
	const hidden = actions.filter((a) => a.source === "not_interested" && a.added)
	for (const r of rows) {
		const pick = r.selection
		if (!pick) continue
		const { source, filters, entity } = pick
		const feature = (id: string) => add("feature-" + id, r)
		if (r.watch) {
			if (source === "watch-next") feature("picked-for-you")
			if (source === "pick-up" && r.episode && r.source !== "seen") add("shows-picking-up", r)
			if (source === "landed") feature("just-landed")
			if (source === "newly") feature("worth-the-wait")
			if (source === "list") feature("member-picks")
			if (source === "cast") feature("follow-the-cast")
			if (
				["watch-next", "recipe", "discover", "more", "for-you-tropes"].includes(source) &&
				hidden.some((a) => a.at < pick.at && key(a) !== key(r))
			)
				feature("a-better-fit")
			if (source === "discover" || source === "watch-next") {
				for (const name of filters) if (watchRules[name]) feature(watchRules[name])
				if (filters.includes("runtime") && r.type === "movie") feature("just-enough-time")
				if (filters.includes("unseen") && r.firstWatch) feature("fresh-eyes")
			}
		} else if (r.score) {
			if (eligible(r) && watched.has(activityKey(r))) {
				if (source === "pulse") add("community-from-the-pulse", r)
				else add("community-following-along", r, entity)
			}
			if (source === "landed" && entity && servicesAt(pick.at).includes(Number(entity)))
				feature("new-arrivals")
			if (
				source === "taste" &&
				["portrait", "taste-print"].every((f) =>
					actions.some((a) => a.source === f && a.at < pick.at),
				)
			)
				add("taste-know-your-taste", r)
			if (source === "discover") {
				for (const name of filters) if (scoreRules[name]) feature(scoreRules[name])
				if (filters.includes("productionCountries") && filters.includes("decade"))
					feature("time-and-place")
				for (const [tab, fields] of Object.entries({
					search: ["words", "concept", "similar", "people"],
					mood: ["moods", "themes", "styles", "genres", "trope"],
					watch: ["runtime", "awards", "productionCountries", "decade", "services", "score"],
					you: ["unseen", "match", "taste"],
				})) {
					if (fields.some((f) => filters.includes(f))) add("feature-every-angle", r, tab)
				}
			}
			if ((source === "recipe" || source === "taste") && entity)
				add("feature-recipe-book", r, entity)
			if (source === "island" && entity) add("feature-better-together", r, entity)
			if (source === "taste" && entity && r.score >= 6) add("taste-many-sides", r, entity)
			if (source === "more" && r.score >= 8) feature("more-to-love")
			if (source === "profile-tropes") feature("familiar-stories")
			const trail: Record<string, string> = {
				hot: "what-s-hot",
				awards: "awards-trail",
				"for-you-tropes": "familiar-stories",
				new: "new-arrivals",
				trope: "follow-a-trope",
				"profile-tropes": "your-story-threads",
				best: "best-of-both",
			}
			if (trail[source]) feature(trail[source])
		}
	}
	for (const [id, set] of groups) {
		const titles = [...set]
		let have = set.size
		if (id === "feature-every-angle") have = Number(have === 4)
		if (id === "feature-best-of-both" && new Set(titles.map((k) => k.split(":")[0])).size < 2)
			have = 0
		results[id] = { have, titles: titles.slice(-5).reverse() }
	}
	return results
}

import { canonicalTitleId } from "../../utils/title-identity.ts"
import { parseTitleKey, titleKey, type TitleKey } from "../../utils/title-key.ts"
import type { DiscoverFilterArgs } from "./discover-filters.ts"
export function listModes(args: DiscoverFilterArgs, lookup = false) {
	return {
		seen: args.seen ?? (args.seen_only ? "only" : args.exclude_seen ? "exclude" : "include"),
		wishlist: args.wishlist ?? (args.wishlist_only ? "only" : "include"),
		not_interested: args.not_interested ?? (lookup ? "include" : "exclude"),
	} as const
}

export type MemberLists = {
	wishlist?: Iterable<TitleKey>
	notInterested?: Iterable<TitleKey>
	skipped?: Iterable<TitleKey>
}
function canonical(keys: Iterable<TitleKey> = []) {
	return new Set(
		Array.from(keys, (key) => {
			const { mediaType, tmdbId } = parseTitleKey(key)
			return titleKey(mediaType, canonicalTitleId(mediaType, tmdbId))
		}),
	)
}
export function memberFilter(
	args: DiscoverFilterArgs,
	seen: Iterable<TitleKey>,
	lists: MemberLists,
	hidden?: Iterable<TitleKey>,
) {
	const filters = listModes(args, hidden === undefined)
	const watched = canonical(filters.seen === "exclude" ? [...seen, ...(lists.skipped ?? [])] : seen)
	const saved = canonical(lists.wishlist)
	const dismissed = canonical(lists.notInterested)
	const blocked = canonical(hidden)
	const matches = (mode: "include" | "exclude" | "only", present: boolean) =>
		mode === "include" || present === (mode === "only")
	return {
		filters,
		keep: (key: TitleKey) =>
			(!blocked.has(key) || dismissed.has(key)) &&
			matches(filters.seen, watched.has(key)) &&
			matches(filters.wishlist, saved.has(key)) &&
			matches(filters.not_interested, dismissed.has(key)),
	}
}

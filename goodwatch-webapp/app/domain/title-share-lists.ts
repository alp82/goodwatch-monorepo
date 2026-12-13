// "In members' share lists" on the title page (Talk spec section 9): the share lists a title is in, grouped by the
// suggestion a list kept or by titles that read alike. Types and pure rules only, so browser code can import them;
// the index and the reader's filter live in server/share-lists/title-index.server.ts.
//
// The words stay neutral because a list can be about anything ("Worst movies of 2024"): a group is named by the
// suggestion or by a list's own title, never by praise.
import type { AvatarColor } from "~/domain/profile"
import { LIST_PROMPTS } from "~/ui/share-card/model"

/** One share list a title is in, as the page shows it: no member ids, only the public handle. */
export interface TitleShareList {
	id: string
	handle: string
	avatar: { url: string | null; color: AvatarColor }
	/** The list's own title. */
	title: string
	/** The title's place in the list, 1 to 5. */
	rank: number
}

export interface ShareListGroup {
	/** Stable per group: the normalized title the group's lists share. */
	key: string
	/** The suggestion's words, or the first list's own title. */
	label: string
	lists: TitleShareList[]
}

export interface TitleShareLists {
	/** How many lists, over every group. */
	lists: number
	groups: ShareListGroup[]
}

/** Titles that read alike: lowercase, without punctuation or a leading article; digits stay. */
export function normalizeListTitle(title: string): string {
	return title
		.toLowerCase()
		.replace(/['’]/g, "")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim()
		.replace(/^(the|a|an) /, "")
}

const SUGGESTIONS = new Map(LIST_PROMPTS.map((p) => [normalizeListTitle(p.title), p.title]))

/** A list with when it was made, which orders groups and lists. */
export interface GroupableList extends TitleShareList {
	createdAt: number
}

/**
 * Groups lists by the suggestion they started from, then by normalized title. Every new list starts from a
 * suggestion (`DEFAULT_PROMPT_ID`) and keeps its `prompt_id` when retitled ("My top 5 shows of all time" carries the
 * movies suggestion), so `prompt_id` alone would name a list by words it left. A list counts as the suggestion's
 * while its title still reads as the suggestion's; otherwise its own words name it. A list typed by hand with a
 * suggestion's words joins that suggestion. Groups with the most lists come first, then the earliest; lists in a
 * group run from the earliest.
 */
export function groupShareLists(lists: GroupableList[]): TitleShareLists | null {
	if (!lists.length) return null
	const groups = new Map<string, { label: string; first: number; lists: GroupableList[] }>()
	for (const list of [...lists].sort((a, b) => a.createdAt - b.createdAt)) {
		const key = normalizeListTitle(list.title) || list.title
		const group = groups.get(key)
		if (group) group.lists.push(list)
		else
			groups.set(key, {
				label: SUGGESTIONS.get(key) ?? list.title,
				first: list.createdAt,
				lists: [list],
			})
	}
	return {
		lists: lists.length,
		groups: [...groups]
			.sort(([, a], [, b]) => b.lists.length - a.lists.length || a.first - b.first)
			.map(([key, group]) => ({
				key,
				label: group.label,
				lists: group.lists.map(({ id, handle, avatar, title, rank }) => ({
					id,
					handle,
					avatar,
					title,
					rank,
				})),
			})),
	}
}

/** Groups the section shows before "Show all". */
export const FIRST_GROUPS = 6

export const shareListCount = (n: number) => `${n} share list${n === 1 ? "" : "s"}`

/** The line over the rows: only with two groups or more. */
export function shareListsSummary(title: string, shown: TitleShareLists): string | null {
	if (shown.groups.length < 2) return null
	return `${title} is in ${shown.lists} share lists, under ${shown.groups.length} different titles.`
}

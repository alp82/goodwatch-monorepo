// The titles a guest loved on the start page (docs/implementation/start-page-redesign.md, "Loved titles").
//
// - Tapping a result's poster loves it: it is saved as the guest's score (LOVED_SCORE) in their stored progress, so
//   signing up carries it into the account. Tapping it again, or its small poster in the fan, takes it back: the
//   title's progress is put back as it was before the tap.
// - The fan holds the last LOVED_MAX loved titles, the oldest first. One more lets the oldest leave the fan; its saved
//   score stays.
// - A title the progress store refuses (the guest's 20 ratings; the store shows its own prompt then) is not loved:
//   nothing changes.
// - The fan is kept for the browser session with what each title's progress was before (`entries`, `restore`), so it
//   is back after a reload and an undo still puts the right thing back. A title the store no longer holds as loved
//   (its score was changed or cleared elsewhere) is not restored.
//
// Framework-free, with the progress store passed in, so the rules are tested as they are (loved-titles.test.ts);
// useLoved.ts holds one per page with the guest's progress store and the session's storage.
import { type RollTitle, type TitleRef, titleRef } from "../../../domain/start-roll/roll.ts"

/** The score a loved title saves. */
export const LOVED_SCORE = 9
/** The most loved titles the fan holds. */
export const LOVED_MAX = 5
/** From this many loved titles the page offers to save the taste. */
export const LOVED_ENOUGH = 3

type Lovable = Pick<RollTitle, "media_type" | "tmdb_id">

/** Where loving a title is saved. `S` is a title's progress as the store hands it out (it is kept as JSON). */
export interface LovedStore<S> {
	/** The title's progress before it is loved, to put back on undo. */
	snapshot(title: Lovable): S
	/** Saves the title as loved; false when the store refuses it. */
	love(title: Lovable): boolean
	/** Puts the title's progress back as `before`. */
	restore(title: Lovable, before: S): void
	/** The store still holds the title as loved. */
	holds(title: Lovable): boolean
}

export type ToggleResult = "loved" | "undone" | "refused"

/** A loved title with what its progress was before, as the session keeps it. */
export type LovedEntry<S> = { title: RollTitle; before: S }

export interface LovedTitles<S> {
	/** The loved titles in the fan, the oldest first. */
	titles(): readonly RollTitle[]
	isLoved(title: Lovable): boolean
	/** Loves the title, or takes it back when it is loved. */
	toggle(title: RollTitle): ToggleResult
	/** Takes a loved title back; nothing happens for any other. */
	remove(title: Lovable): void
	/** What the session keeps. */
	entries(): LovedEntry<S>[]
	/** The session's entries are back: the ones the store still holds as loved stand in the fan again. */
	restore(entries: readonly LovedEntry<S>[]): void
}

export function createLovedTitles<S>({
	store,
	onChange,
	max = LOVED_MAX,
}: {
	store: LovedStore<S>
	onChange: (titles: readonly RollTitle[]) => void
	max?: number
}): LovedTitles<S> {
	let loved: LovedEntry<S>[] = []
	const set = (next: LovedEntry<S>[]) => {
		loved = next
		onChange(next.map((entry) => entry.title))
	}
	const at = (title: Lovable) => {
		const ref = titleRef(title)
		return loved.findIndex((entry) => titleRef(entry.title) === ref)
	}
	const undo = (index: number) => {
		const entry = loved[index]
		store.restore(entry.title, entry.before)
		set(loved.filter((_, i) => i !== index))
	}
	return {
		titles: () => loved.map((entry) => entry.title),
		isLoved: (title) => at(title) >= 0,
		toggle(title) {
			const index = at(title)
			if (index >= 0) {
				undo(index)
				return "undone"
			}
			const before = store.snapshot(title)
			if (!store.love(title)) return "refused"
			// One more than the fan holds: the oldest leaves it, and stays saved.
			set([...loved, { title, before }].slice(-max))
			return "loved"
		},
		remove(title) {
			const index = at(title)
			if (index >= 0) undo(index)
		},
		entries: () => [...loved],
		restore(entries) {
			const seen = new Set<TitleRef>()
			const back = entries.filter((entry) => {
				const ref = titleRef(entry.title)
				if (seen.has(ref) || !store.holds(entry.title)) return false
				seen.add(ref)
				return true
			})
			set(back.slice(-max))
		},
	}
}

const isTitle = (value: unknown): value is RollTitle => {
	const title = value as RollTitle | null
	return (
		!!title &&
		(title.media_type === "movie" || title.media_type === "show") &&
		Number.isInteger(title.tmdb_id) &&
		title.tmdb_id > 0 &&
		typeof title.title === "string" &&
		typeof title.poster_path === "string" &&
		typeof title.href === "string"
	)
}

/** The session's entries from their stored text; anything that isn't one is left out, and nothing here throws. */
export function parseLovedEntries<S>(
	raw: string | null,
	isBefore: (value: unknown) => value is S,
): LovedEntry<S>[] {
	if (!raw) return []
	try {
		const list: unknown = JSON.parse(raw)
		if (!Array.isArray(list)) return []
		return list.filter(
			(entry): entry is LovedEntry<S> => !!entry && isTitle(entry.title) && isBefore(entry.before),
		)
	} catch {
		return []
	}
}

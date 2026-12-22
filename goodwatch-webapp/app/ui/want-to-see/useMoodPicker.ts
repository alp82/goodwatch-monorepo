// The Want to See page's Mood menu: My movies' picker (ui/watch-next/MoodPicker.tsx) bound to this page's filters. Its
// counts are the titles the page's other filters leave (routes/api.want-to-see.picker.ts).
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { groupChoice, pickIds, picksOf, togglePick } from "~/domain/taste-picker"
import type { WatchNextPicker } from "~/server/watch-next.server"
import type { FilterStateBinding } from "~/ui/filter-bar/useFilterState"
import type { MoodControl } from "~/ui/watch-next/MoodPicker"
import { pickName } from "~/ui/watch-next/pick-name"
import { useUser } from "~/utils/auth"
import { MEMBER_LIST_KEY } from "~/utils/query-client"

const NOTHING_YET: Omit<WatchNextPicker, "picks"> = {
	fitting: 0,
	groups: [],
	choices: [],
	forYou: [],
	narrow: [],
}

/** `query` is the list's results query: the picker reads the same filters. */
export function useMoodPicker(filters: FilterStateBinding, query: string): MoodControl {
	const { user } = useUser()
	const [open, setOpen] = useState(false)
	const [refused, setRefused] = useState<MoodControl["refused"]>(null)
	const { moods, themes, styles, tasteGroups = [], onMyServices } = filters.state
	const { data, isPlaceholderData } = useQuery<WatchNextPicker>({
		queryKey: [MEMBER_LIST_KEY, user?.id, "picker", query],
		queryFn: async ({ signal }) => {
			const response = await fetch(`/api/want-to-see/picker?${query}`, { signal })
			if (!response.ok) throw new Error(`Moods failed: ${response.status}`)
			return response.json()
		},
		enabled: Boolean(user?.id),
		// The next filter keeps the menu as it is until its counts are in; another member's never shows.
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[1] === user?.id ? previous : undefined,
	})
	// A pick shows at once, before its counts are in.
	const picks =
		data && !isPlaceholderData
			? data.picks
			: pickIds({
					moods,
					themes,
					styles,
					taste: tasteGroups.flatMap((key) => {
						const at = data?.groups.findIndex((group) => group.key === key) ?? -1
						return at < 0 ? [] : [at + 1]
					}),
				})
	const picker = { ...(data ?? NOTHING_YET), picks }
	return {
		picker,
		countScope: onMyServices ? "on your services" : "on your list",
		open,
		setOpen,
		refused,
		toggle: (id) => {
			const next = togglePick(picksOf(picks), id)
			if (next.refused) return setRefused({ name: pickName(picker, id), at: Date.now() })
			filters.set({
				moods: next.picks.moods,
				themes: next.picks.themes,
				styles: next.picks.styles,
				tasteGroups: next.picks.taste.flatMap(
					(number) => picker.groups.find((group) => group.id === groupChoice(number))?.key ?? [],
				),
			})
		},
		clear: () => filters.set({ moods: [], themes: [], styles: [], tasteGroups: [] }),
	}
}

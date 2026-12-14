// What a poster says about the viewer's own standing with a title: their score, Wishlist, the watch state (a show's
// status, or Seen), and Not interested. Read from the member data; a guest's local actions land there too.
import { createContext, useContext, type ReactNode } from "react"
import { useUserData } from "~/routes/api.user-data"
import { createMediaKey, type UserData } from "~/types/user-data"
import type { TitleMarks } from "./pill-mark"

export { type PillMark, type TitleMarks, type WatchStatus, pillMark } from "./pill-mark"

const PosterData = createContext<UserData | undefined>(undefined)

/** Every poster observes the same viewer. Subscribe once for the page, including cards in portals. */
export function PosterMarksProvider({ children }: { children: ReactNode }) {
	const { data } = useUserData()
	return <PosterData.Provider value={data}>{children}</PosterData.Provider>
}

/** Also keep recommendations in sync with scores from the poster controls. */
export function usePosterScores() {
	return useContext(PosterData)?.scores
}

export function useTitleMarks(mediaType: "movie" | "show", tmdbId: number): TitleMarks {
	const data = useContext(PosterData)
	const key = createMediaKey(mediaType, tmdbId)
	return {
		score: data?.scores[key]?.score ?? null,
		want: data ? key in data.wishlist : false,
		status: data?.watchState[key]?.state ?? null,
		hidden: data ? key in data.notInterested : false,
	}
}

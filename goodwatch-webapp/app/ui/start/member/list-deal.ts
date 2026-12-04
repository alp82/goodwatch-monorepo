// The dice's next deal of a member's Your shows, Wishlist or For you (routes/api.start.member-list.ts): GET, read
// only, in the page's display language, leaving out the titles on screen. Answers the list's posters (tabs.ts).
import type { TitleCard } from "~/server/title-cards.server"
import { mediaLanguageUrl } from "~/utils/media-presentation"
import type { DealtList, MemberList, YourShow } from "./member-data"
import { type TabTitle, dealTitles } from "./tabs"

export async function fetchListDeal(
	list: DealtList,
	shown: readonly number[],
	language: string,
	signal?: AbortSignal,
): Promise<MemberList<TabTitle>> {
	const params = new URLSearchParams({ list, shown: shown.join(",") })
	const response = await fetch(mediaLanguageUrl(`/api/start/member-list?${params}`, language), {
		signal,
	})
	if (!response.ok) throw new Error(`member list ${response.status}`)
	return dealTitles(list, (await response.json()) as MemberList<TitleCard> | MemberList<YourShow>)
}

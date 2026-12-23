import { scoreSpread } from "~/domain/my-scores"
import { accountById } from "~/server/auth/account.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { getUserData, readLibraryData } from "~/server/userData.server"
import { type MediaKey, parseMediaKey } from "~/types/user-data"
import { cached } from "~/utils/cache"
import { timeRequestWork } from "~/utils/request-work"
import { titleKey } from "~/utils/title-key"
import { HEADER_LIBRARY_CACHE } from "./header-cache.server"
import { buildLibrary } from "./library.server"
import { round1 } from "./taste-stats-model"

/** "2026-10": the month the account was created; null when it can't be read, so the header leaves the line out. */
async function accountMonth(userId: string): Promise<string | null> {
	try {
		const account = await accountById(userId)
		return account ? new Date(account.createdAt).toISOString().slice(0, 7) : null
	} catch (error) {
		console.warn("[profile] join date read failed", error)
		return null
	}
}

/**
 * Only the aggregates, the join month and the default cover cross workers. No title list, viewer or visibility policy
 * is cached here.
 */
export function getHeaderLibrary(userId: string, request: Request) {
	return cached({
		...HEADER_LIBRARY_CACHE,
		params: { user_id: userId },
		target: () =>
			timeRequestWork(request, "profile_library_build", async () => {
				// A fill after a reset must see edits to individual watch dates, even when counts stay the same.
				const [library, since] = await Promise.all([
					buildLibrary(
						userId,
						timeRequestWork(request, "profile_library_input", () => readLibraryData(userId)),
					),
					accountMonth(userId),
				])
				const scored = [...library.scored.values()]
				const scores = scored.map((title) => title.score as number)
				const favorite = scored
					.filter((title) => (title.score ?? 0) >= 9 && title.backdrop)
					.sort(
						(a, b) => (b.score ?? 0) - (a.score ?? 0) || (b.date ?? "").localeCompare(a.date ?? ""),
					)[0]
				return {
					since,
					seen: library.seenKeys.length,
					seenMovies: library.seenMovies,
					rated: scores.length,
					wishlist: Object.keys(library.data.wishlist).length,
					hours: library.hours,
					episodes: library.episodes,
					average: scores.length
						? round1(scores.reduce((sum, score) => sum + score, 0) / scores.length)
						: null,
					spread: scoreSpread(scores),
					defaultCover: favorite?.backdrop
						? { backdrop: favorite.backdrop, title: favorite.title }
						: null,
				}
			}),
	})
}

/** A chosen cover must still be a scored title. Resolve only that title and keep the choice live. */
export async function getChosenCover(userId: string, chosen: string) {
	const data = await getUserData({ user_id: userId })
	if (data.scores[chosen as MediaKey]?.score == null) return null
	const { mediaType, tmdbId } = parseMediaKey(chosen as MediaKey)
	const key = titleKey(mediaType, tmdbId)
	const display = (await titleDisplays([key])).get(key)
	return display?.backdrop ? { backdrop: display.backdrop, title: display.title } : null
}

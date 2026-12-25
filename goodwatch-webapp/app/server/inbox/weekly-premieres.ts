import type { ToldPremiere, WeeklyPremiere } from "../../domain/weekly-email.ts"
import { parseTitleKey, titleKey } from "../../utils/title-key.ts"

/** The line's id: the one the Inbox gives the title's arrival, so that the two are known to be about one title. */
export const arrivalId = (mediaType: "movie" | "show", tmdbId: number) =>
	`available:${mediaType}:${tmdbId}`

function keyOf({ id }: Pick<WeeklyPremiere, "id">) {
	const [, mediaType, tmdbId] = id.split(":")
	return titleKey(mediaType as "movie" | "show", Number(tmdbId))
}

type Row = { title_key: number; service_ids: number[] }

/** `doc.user_weekly_premiere`: the premieres the Weekly emails told each member about, with the service. */
export function toldPremieres(
	select: (sql: string, args: string[]) => Promise<Row[]>,
	execute: (sql: string, args: string[]) => Promise<unknown>,
) {
	const refresh = () => execute("REFRESH TABLE doc.user_weekly_premiere", [])
	return {
		async before(userId: string, week: string): Promise<ToldPremiere[]> {
			const rows = await select(
				"SELECT title_key, service_ids FROM doc.user_weekly_premiere WHERE user_id = ? AND week < ? LIMIT 10000",
				[userId, week],
			)
			return rows.map((row) => {
				const { mediaType, tmdbId } = parseTitleKey(Number(row.title_key))
				return { id: arrivalId(mediaType, tmdbId), serviceIds: row.service_ids }
			})
		},
		async add(userId: string, week: string, premieres: readonly WeeklyPremiere[]) {
			await execute(
				`INSERT INTO doc.user_weekly_premiere (user_id, title_key, week, service_ids) VALUES ${premieres.map(() => "(?, ?, ?, ?)").join(", ")} ON CONFLICT (user_id, title_key) DO NOTHING`,
				// Crate takes numbers and arrays as they are; `execute` types its parameters as text and numbers only.
				premieres.flatMap((p) => [userId, keyOf(p), week, [...p.serviceIds]]) as never[],
			)
		},
		async remove(userId: string, week: string) {
			await refresh()
			await execute("DELETE FROM doc.user_weekly_premiere WHERE user_id = ? AND week = ?", [
				userId,
				week,
			])
		},
		async forget(userId: string) {
			await refresh()
			await execute("DELETE FROM doc.user_weekly_premiere WHERE user_id = ?", [userId])
		},
		/** Drops the weeks before `week`. */
		async prune(week: string) {
			await refresh()
			await execute("DELETE FROM doc.user_weekly_premiere WHERE week < ?", [week])
		},
	}
}

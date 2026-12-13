// What the recap and the leaderboards share when they read member rows: a title row's key ("movie:603"), a stamp in
// milliseconds, and the aired regular episodes their rule 2 checks (domain/hand-counted.ts).
import type { AiredEpisode } from "~/domain/hand-counted"
import { query } from "~/utils/crate"

export type Stamp = number | string | Date
export const ms = (at: Stamp) => new Date(at).getTime()
export type TitleRow = { media_type: string; tmdb_id: number }
export const rowKey = (r: TitleRow) => r.media_type + ":" + r.tmdb_id

/** Reads `ids` in batches of 400, the size the catalog queries use. */
export async function inBatches<T>(ids: number[], read: (batch: number[]) => Promise<T[]>) {
	const out: T[] = []
	for (let i = 0; i < ids.length; i += 400) out.push(...(await read(ids.slice(i, i + 400))))
	return out
}

/** Each show's regular episodes that have an air date. */
export async function airedEpisodes(shows: number[]) {
	const out = new Map<number, AiredEpisode[]>()
	for (const e of await inBatches(shows, (batch) =>
		query<{ show_id: number; season_number: number; episode_number: number; air_date: Stamp }>(
			`SELECT show_id,season_number,episode_number,air_date FROM doc.episode WHERE show_id IN (${batch.map(() => "?")}) AND season_number>0 AND removed_at IS NULL AND air_date IS NOT NULL LIMIT 1000000`,
			batch,
		),
	)) {
		const list = out.get(e.show_id) ?? []
		list.push({ s: e.season_number, e: e.episode_number, air: ms(e.air_date) })
		out.set(e.show_id, list)
	}
	return out
}

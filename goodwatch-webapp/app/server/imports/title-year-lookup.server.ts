import { type Param, chunks, select } from "./store.server.ts"

export type CatalogRow = {
	tmdb_id: number
	imdb_id: string | null
	title: string
	release_year: number | null
}
type TitleYear = { title: string; year: number }

/** Titles in one query. A query's cost per title grows with its size, so more small ones run faster. */
const TITLES_PER_QUERY = 50
/** How many queries one import has in flight. */
const QUERIES_IN_FLIGHT = 4

const keyOf = ({ title, year }: TitleYear) => `${title.trim().toLowerCase()}:${year}`
/** The full-text index holds words only: it can't find a title such as "…" or "$". */
const hasWord = (title: string) => /[\p{L}\p{N}]/u.test(title)

/**
 * Finds the one catalog title with exactly this name (ignoring case) and year, for many titles at once.
 *
 * `lower(title)` has no index: Crate reads every title of the year for it, which takes up to 2 seconds. An export
 * without IDs has thousands of titles, so asking for them one by one took far longer than the 100 seconds the proxy
 * waits. The full-text index narrows each title down to the few that contain its words, and the exact comparison
 * happens here.
 */
export async function findByTitleAndYear(type: "movie" | "show", titles: TitleYear[]) {
	const wanted = new Map(titles.map((item) => [keyOf(item), item]))
	const matches = new Map<string, Map<number, CatalogRow>>()
	const lookUp = async (batch: TitleYear[]) => {
		const conditions = batch.map(({ title }) =>
			hasWord(title)
				? "(release_year = ? AND MATCH(title, ?) USING phrase)"
				: "(release_year = ? AND lower(title) = lower(?))",
		)
		const rows = await select<CatalogRow>(
			`SELECT tmdb_id, imdb_id, title, release_year FROM ${type} WHERE ${conditions.join(" OR ")}`,
			batch.flatMap(({ title, year }): Param[] => [year, title.trim()]),
		)
		for (const row of rows) {
			const key = keyOf({ title: row.title, year: Number(row.release_year) })
			if (!wanted.has(key)) continue
			// Several batches can return the same title, so count IDs and not rows.
			const sameName = matches.get(key) ?? new Map<number, CatalogRow>()
			sameName.set(Number(row.tmdb_id), row)
			matches.set(key, sameName)
		}
	}
	for (const batches of chunks(chunks([...wanted.values()], TITLES_PER_QUERY), QUERIES_IN_FLIGHT))
		await Promise.all(batches.map(lookUp))
	/** Null when no title has this name and year, or when several do. */
	return (item: TitleYear): CatalogRow | null => {
		const sameName = [...(matches.get(keyOf(item))?.values() ?? [])]
		return sameName.length === 1 ? sameName[0] : null
	}
}

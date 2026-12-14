// The hub previews are decorative posters and small place cards. The title key identifies the artwork for
// localization. Only the Top lists link to individual titles and show their year and genres.
import type { ShowTitle, TraitWord } from "~/domain/browse/types"
import type { MiniData, MiniPlace } from "./hub.server"

const words = (traits: TraitWord[]) => traits.map(({ key, word, color }) => ({ key, word, color }))
const posters = (titles: ShowTitle[]) =>
	titles.map(({ card: { key, title, poster_path } }) => ({ card: { key, title, poster_path } }))

const summary = ({ place, copy, traits, tropes }: MiniPlace) => ({
	place,
	copy: copy ? { short: copy.short } : null,
	traits: words(traits),
	tropes,
})

export function hubViewData(data: MiniData) {
	return {
		lede: data.lede,
		moodStart: data.moodStart,
		moods: data.moods.map((m) => ({
			...summary(m),
			titles: posters(m.titles),
			tone: m.tone,
			pace: m.pace,
		})),
		decades: data.decades.map((d) => ({
			...summary(d),
			titles: posters(d.titles),
			...(d.rose && { rose: d.rose }),
		})),
		countries: data.countries.map((c) => ({ ...summary(c), titles: posters(c.titles) })),
		mapped: data.mapped,
		genres: data.genres.map((g) => ({
			...summary(g),
			kindsOf: g.kindsOf.map(({ id, name, traits, titles }) => ({
				id,
				name,
				traits: words(traits),
				titles: posters(titles),
			})),
		})),
		streamingReady: data.streamingReady,
		services: data.services.map(({ place, count, titles }) => ({
			place,
			count,
			titles: posters(titles),
		})),
		lists: data.lists.map(({ id, q, key, parts, rows }) => ({
			id,
			q,
			key,
			parts,
			rows: rows.map(
				({
					genres,
					title: {
						to,
						card: { key, title, poster_path, release_year },
					},
				}) => ({
					title: { to, card: { key, title, poster_path, release_year } },
					genres: genres.slice(0, 2),
				}),
			),
		})),
		occasions: data.occasions.map(({ name, line, parts, titles }) => ({
			name,
			line,
			parts,
			titles: posters(titles),
		})),
	}
}

type PresentedHub = ReturnType<typeof hubViewData>

// Choose the three visible posters only after localization, which can replace or supply artwork.
// Keep the stable key even when two works share artwork.
function withPosters<T extends { titles: ReturnType<typeof posters> }>({ titles, ...rest }: T) {
	return {
		...rest,
		posters: titles
			.flatMap(({ card: { key, poster_path } }) => (poster_path ? [{ key, poster_path }] : []))
			.slice(0, 3),
	}
}

export function compactHub(data: PresentedHub) {
	return {
		...data,
		moods: data.moods.map(withPosters),
		decades: data.decades.map(withPosters),
		countries: data.countries.map(withPosters),
		genres: data.genres.map((genre) => ({ ...genre, kindsOf: genre.kindsOf.map(withPosters) })),
		services: data.services.map(withPosters),
		occasions: data.occasions.map(withPosters),
	}
}

export type HubViewData = ReturnType<typeof compactHub>

/** Compacts the hub after presentation, which returns the payload as a JSON Response on page loads. */
export async function compactHubResult<T extends { data: PresentedHub }>(
	result: T,
): Promise<Omit<T, "data"> & { data: HubViewData }> {
	if (!(result instanceof Response)) return { ...result, data: compactHub(result.data) }
	if (result.status !== 200 || !result.headers.get("content-type")?.includes("application/json"))
		return result as never
	const value = (await result.json()) as T
	const headers = new Headers(result.headers)
	headers.delete("content-length")
	return new Response(JSON.stringify({ ...value, data: compactHub(value.data) }), {
		status: result.status,
		headers,
	}) as never
}

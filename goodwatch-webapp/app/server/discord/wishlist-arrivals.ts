import {
	type Landing,
	type Landed,
	baseService,
	titlesThatCanLand,
	listedLandingsOf,
	daysSinceLanding,
	LANDED_DAYS,
} from "../../domain/newly-available.ts"

export function wishlistLandings(
	wishes: Map<number, Date>,
	watchState: Record<string, { state: string }>,
	landings: (Landing | null)[],
	now: number,
	launch: number,
	visits: { movie: number | null; show: number | null } = { movie: null, show: null },
) {
	const candidates = titlesThatCanLand(wishes, watchState)
		.filter((t) => wishes.has(t.key))
		.map((t, i) => ({ ...t, landing: landings[i] }))
	const { movies, shows } = listedLandingsOf(candidates, { now, launch, visits })
	return [...movies, ...shows]
		.filter((t) => t.at <= now && daysSinceLanding(t.at, now) <= LANDED_DAYS)
		.sort((a, b) => b.at - a.at || a.key - b.key)
}
type Offer = { service_id: number; offer_type: string }
export function playable<T extends Offer & { stream_url: string | null }>(
	landing: Landed,
	offers: T[],
	live: Offer[],
) {
	return offers.find(
		(o) =>
			baseService(o.service_id) === landing.service &&
			["flatrate", "ads", "free"].includes(o.offer_type) &&
			/^https?:\/\//i.test(o.stream_url ?? "") &&
			live.some((l) => l.service_id === o.service_id && l.offer_type === o.offer_type),
	)
}

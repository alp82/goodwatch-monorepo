// PROTOTYPE (start page, round 2) - throwaway, never merge. GET only, reads only: what variant i's spotlight card
// says about a title beyond its poster and score.
// /prototype/start-i-title?ids=movie-280,show-1396  ->  { titles: { "movie-280": { runtime, tagline, genres, services } } }
//
// The same free reads the title cards use: the cards' display fields (runtime, tagline; cached), the title snapshot
// in memory (genres), and the availability index of the viewer's country: only a member's own services that carry
// the title (as on the site's cards, a service's name means "you can watch it where you already pay"). Up to 12
// titles a call.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { getCardServices, getDisplayFields } from "~/server/title-cards.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { getUserSettings } from "~/server/user-settings.server"
import { getViewerCountry } from "~/server/viewer.server"
import { getUserIdFromRequest } from "~/utils/auth"
import { type TitleKey, titleKey } from "~/utils/title-key"

const headers = { "Cache-Control": "private, no-store" }
const MAX = 12

export type LeadFacts = {
	/** Minutes: a film's length (null for a show, whose number is one episode's). */
	runtime: number | null
	tagline: string | null
	genres: string[]
	/** The member's own services that carry it; empty for a guest and while the country's availability loads. */
	services: string[]
}

export async function loader({ request }: LoaderFunctionArgs) {
	const asked = (new URL(request.url).searchParams.get("ids") ?? "").split(",").slice(0, MAX)
	const wanted = asked.flatMap((id) => {
		const match = /^(movie|show)-(\d{1,9})$/.exec(id)
		return match ? [{ id, key: titleKey(match[1] as "movie" | "show", Number(match[2])) }] : []
	})
	if (!wanted.length) return json({ titles: {} }, { headers })
	const keys: TitleKey[] = wanted.map((title) => title.key)

	const userId = (await getUserIdFromRequest({ request }).catch(() => null)) ?? null
	const [displays, country, settings] = await Promise.all([
		getDisplayFields(keys),
		getViewerCountry(request, userId).catch(() => "US"),
		userId ? getUserSettings({ userId }).catch(() => null) : null,
	])
	const own = String((settings as { streaming_providers_default?: string } | null)?.streaming_providers_default ?? "")
		.split(",")
		.map(Number)
		.filter((id) => Number.isInteger(id) && id > 0)
	const ownIds = new Set(own)
	const services = own.length
		? await getCardServices(country, keys, own).catch(() => keys.map(() => null))
		: keys.map(() => null)
	const snapshot = getTitleSnapshot()

	const titles: Record<string, LeadFacts> = {}
	wanted.forEach(({ id, key }, i) => {
		const display = displays.get(key)
		if (!display) return
		const names = (services[i] ?? []).filter((service) => ownIds.has(service.id)).map((service) => service.name)
		titles[id] = {
			runtime: display.media_type === "movie" && display.runtime ? display.runtime : null,
			tagline: display.tagline?.trim() || null,
			genres: (snapshot?.facts(key)?.genres ?? []).slice(0, 2),
			services: [...new Set(names)].slice(0, 2),
		}
	})
	return json({ titles }, { headers })
}

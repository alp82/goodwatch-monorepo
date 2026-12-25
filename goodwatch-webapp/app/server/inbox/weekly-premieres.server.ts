import type { WeekWindow, WeeklyPremiere } from "../../domain/weekly-email.ts"
import { familyOf } from "~/domain/new-on-services"
import { availabilityLoaded } from "~/server/availability-index.server"
import { ownPremieres } from "~/server/own-premieres.server"
import { MAX_KEYS, getDisplayFields } from "~/server/title-cards.server"
import { getUserSettings } from "~/server/user-settings.server"
import { countryCode, getMemberViewerContext } from "~/server/viewer.server"
import { execute, query } from "~/utils/crate"
import { titlePath } from "~/utils/helpers"
import { kindsSwitchedOn } from "./count-cache.server"
import { arrivalId, toldPremieres } from "./weekly-premieres.ts"

export const toldStore = toldPremieres(query, execute)

/**
 * The member's Want to See titles that premiered in the window on one of their services, by a streaming hint. As with
 * arrivals, a member who hasn't saved their country, or who switched off "Want to See titles on your services", gets
 * none.
 */
export async function weeklyPremieres(
	userId: string,
	window: WeekWindow,
): Promise<WeeklyPremiere[]> {
	const [settings, kinds] = await Promise.all([
		getUserSettings({ userId }),
		kindsSwitchedOn(userId),
	])
	const country = countryCode(settings.country_default)
	if (!country || !kinds.has("available")) return []
	if (!(await availabilityLoaded(country, 3000))) return []
	const ctx = await getMemberViewerContext(userId, country)
	const premieres = [...ownPremieres(ctx, [...ctx.wishlist.keys()])]
		.filter(([, hint]) => hint.from >= window.start && hint.from < window.end)
		.slice(0, MAX_KEYS)
	if (!premieres.length) return []
	const titles = await getDisplayFields(premieres.map(([key]) => key))
	return premieres.flatMap(([key, hint]) => {
		const title = titles.get(key)
		if (!title) return []
		return [
			{
				id: arrivalId(title.media_type, title.tmdb_id),
				kind: "available" as const,
				at: hint.from,
				unread: false,
				actors: [],
				handles: [],
				total: 0,
				href: titlePath(title.media_type, title.tmdb_id, title.title),
				title: { name: title.title, poster: title.poster_path },
				service: hint.service.name,
				onWishlist: true,
				premiere: true as const,
				serviceIds: [...new Set(hint.service.ids.map(familyOf))],
			},
		]
	})
}

import { tastePath } from "../../domain/member-paths.ts"
import { similarTasteLinks } from "../community/similar-taste.server.ts"

/** Only the fields for a profile link. The web reader rechecks privacy on every call. */
export async function readSimilarTaste(userId: string, origin: string) {
	const { matches, starter } = await similarTasteLinks(userId)
	const items = matches.slice(0, 20).map(({ handle, tier, shared }) => {
		const url = new URL(tastePath(handle), origin).href
		return { handle, tier, titles_in_common: shared, url, link: `[@${handle}](${url})` }
	})
	return {
		items,
		returned: items.length,
		more: matches.length > items.length,
		...(!items.length
			? { message: starter ? "Rate five titles you love to start matching." : "No matches yet." }
			: {}),
	}
}

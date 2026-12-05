// The dice on a member's Your shows, Wishlist or For you tab (docs/implementation/start-page-redesign.md, "Member
// lists"): a new random deal from the whole list. GET only, read only, signed-in members only, nothing stored or
// recorded (no list exposure, no history), never cached.
// /api/start/member-list?list=wishlist&shown=key,key  ->  { titles, total }: MEMBER_DEAL_SIZE of the member's titles,
// leaving out the ones on screen (`shown`, their title keys) while the list has others.
// /api/start/member-list?list=shows&shown=key,key  ->  { titles, total }: Your shows dealt anew from all its parts,
// weighted toward the shows to watch now, the show watched most recently still first.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { dealMemberList, dealYourShows } from "~/server/start-page/member.server"
import { NO_STORE, memberListQuery, refuseStartRead } from "~/server/start-page/start-api.server"
import type { TitleCard } from "~/server/title-cards.server"
import type { MemberList, YourShows } from "~/ui/start/member/member-data"
import { getUserIdFromRequest } from "~/utils/auth"

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "member-list", rateLimiter)
	if (refused) return refused
	const userId = await getUserIdFromRequest({ request }).catch(() => null)
	if (!userId) return json({ error: "Sign in required" }, { status: 401, headers: NO_STORE })
	const query = memberListQuery(new URL(request.url).searchParams)
	if (!query)
		return json(
			{ error: "list must be shows, wishlist or forYou" },
			{ status: 400, headers: NO_STORE },
		)
	try {
		const list =
			query.list === "shows"
				? await dealYourShows(request, userId, query.shown)
				: await dealMemberList(request, userId, query.list, query.shown)
		return json<MemberList<TitleCard> | YourShows>(list, { headers: NO_STORE })
	} catch (error) {
		console.error("Member start: dealing a list failed", error)
		return json({ error: "Couldn't deal the list" }, { status: 503, headers: NO_STORE })
	}
}

export const loader = presentCatalogLoader(canonicalLoader, {})

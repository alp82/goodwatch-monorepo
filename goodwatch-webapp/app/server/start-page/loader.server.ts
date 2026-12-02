// The start page's loader (docs/implementation/start-page-redesign.md).
//
// A guest gets the start titles, which fill the room's shelf: nothing personal, so the HTML is the same for every
// guest and the page is stored under the shared cache policy (`livingRoomAuth`). Without start titles (the snapshot is
// still loading, or they couldn't be read) the page is incomplete and no cache keeps it. A member's page is never
// stored; a member gets the same start titles for the shelf, and their own start (member.server.ts), read alongside.
// A member's slower lists (For you, Hot on socials) come later in the same response, through Remix's `defer`: the
// HTML doesn't wait for them, and their titles are shown in the member's language like the rest of the page.
//
// Both pages have the Where to start section (browse.server.ts), the same for everyone of a country, the country the
// page cache keys on. Without one of its rails a guest's page is incomplete too; a member's page is never stored, so a
// missing rail only leaves it out.
//
// Searches never run here: they cost money and write history. The browser asks for them when the guest searches.
import { type TypedResponse, defer, json } from "@remix-run/node"
import { isbot } from "isbot"
import { cacheIdentity } from "~/server/cache-identity.server"
import { livingRoomAuth } from "~/server/living-room/data.server"
import { loadStartTitles } from "~/server/living-room/start-titles.server"
import {
	liveMediaLanguage,
	localizeTitlePayload,
	presentCatalogLoader,
} from "~/server/media-payload.server"
import { getDisplayFields } from "~/server/title-cards.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import {
	EMPTY_BROWSE,
	type StartBrowseData,
} from "~/ui/start/browse/browse-data"
import {
	type MemberStartData,
	type MemberStartLater,
	UNREAD_MEMBER,
} from "~/ui/start/member/member-data"
// PROTOTYPE (start page, round 1) - throwaway, never merge: the sparks of the prototype's variants.
import { loadSparks } from "~/prototype/start/kit/sparks.server"
// PROTOTYPE (round 3): the two-or-three-part deal registers itself with loadSparks when this loads; the registry
// tells which variants ask for it (`deal: { parts: "2-3" }` on the variant's export).
import "~/prototype/start/kit/multi.server"
import { LIVE, resolveVariant } from "~/prototype/start/kit/registry"
import type { Spark } from "~/prototype/start/kit/types"
import { loadStartBrowse } from "./browse.server"
import { loadMemberStart } from "./member.server"

/** PROTOTYPE: the variants' deal (kit/README.md). Absent on today's page (`?variant=live`). */
type ProtoData = { sparks?: Spark[]; seed?: string }

export type StartPageData =
	| ({ member: false; titles: StartTitle[]; browse: StartBrowseData } & ProtoData)
	| ({
			member: true
			titles: StartTitle[]
			start: MemberStartData
			browse: StartBrowseData
	  } & ProtoData)

/** PROTOTYPE: how many sparks the first deal holds (a member's own, up to three, come on top). */
const PROTO_SPARKS = 16

/** PROTOTYPE: the deal for the request, unless it asks for today's page. `?seed=` deals the same sparks again. */
function protoSparks(request: Request, userId: string | null): Promise<ProtoData> {
	const params = new URL(request.url).searchParams
	if (params.get("variant") === "live") return Promise.resolve({})
	const seed = (params.get("seed") ?? "").slice(0, 40) || Math.random().toString(36).slice(2, 10)
	// Round 3: a variant that asks for it (or `?parts=2-3` on any variant) gets only sparks of two or three tags.
	const chosen = resolveVariant(params.get("variant"))
	const parts =
		params.get("parts") === "2-3" || (chosen !== LIVE && chosen.deal?.parts === "2-3")
			? ("2-3" as const)
			: undefined
	return loadSparks({ seed, count: PROTO_SPARKS, userId, parts }).then((sparks) => ({ sparks, seed }))
}

export async function loadStartPage(request: Request): Promise<{
	data: StartPageData
	headers: Headers
	later?: { userId: string; lists: MemberStartLater }
}> {
	const { user, headers } = await livingRoomAuth(request)
	const shelf = loadStartTitles(getTitleSnapshot(), getDisplayFields)
	const browsing = loadStartBrowse(cacheIdentity(request).country)
	// PROTOTYPE: a prototype page is never stored (each load deals new sparks).
	const sparking = protoSparks(request, user?.id ?? null)
	headers.set("Cache-Control", "private, no-store")
	if (!user) {
		const [titles, browse, proto] = await Promise.all([shelf, browsing, sparking])
		return { data: { member: false, titles, browse: browse.value, ...proto }, headers }
	}
	// The member's own start never fails the page: without it they get the search and the first steps.
	const [proto, titles, start, browse] = await Promise.all([
		sparking,
		shelf,
		loadMemberStart(request, user.id).catch((error) => {
			console.error("Member start: reading the member failed", error)
			return { data: UNREAD_MEMBER, later: {} }
		}),
		browsing.catch((error) => {
			console.error("Member start: reading Where to start failed", error)
			return { value: EMPTY_BROWSE, complete: false }
		}),
	])
	return {
		data: { member: true, titles, start: start.data, browse: browse.value, ...proto },
		headers,
		later: { userId: user.id, lists: start.later },
	}
}

/** The lists that come later, kept for the request until the page's data has been presented. */
const laterOf = new WeakMap<
	Request,
	{ userId: string; lists: MemberStartLater }
>()

async function canonicalStartLoader({ request }: { request: Request }) {
	const { data, headers, later } = await loadStartPage(request)
	if (later) laterOf.set(request, later)
	return json(data, { headers })
}

const presentStart = presentCatalogLoader(canonicalStartLoader, {
	live: true,
})

/** A list that comes later, in the member's language like the page (presentCatalogLoader does it for the rest). */
function presented<T>(list: Promise<T>, language: Promise<string | null>) {
	return Promise.all([list, language]).then(([value, lang]) =>
		value && lang
			? localizeTitlePayload(value, lang).catch((error) => {
					console.error("Member start: presenting a list failed", error)
					return value
				})
			: value,
	)
}

/**
 * The page's data. A guest's is presentCatalogLoader's JSON as it is. A member's is the same data with the lists that
 * come later as promises at its top level (`forYouLater`, `hotLater`; `defer` streams top-level promises only).
 */
export async function startPageLoader(args: { request: Request }): Promise<
	| TypedResponse<StartPageData>
	| ReturnType<
			typeof defer<
				Extract<StartPageData, { member: true }> & {
					forYouLater?: NonNullable<MemberStartLater["forYou"]>
					hotLater?: NonNullable<MemberStartLater["hot"]>
				}
			>
	  >
> {
	const response = await presentStart(args)
	const later = laterOf.get(args.request)
	laterOf.delete(args.request)
	const { forYou, hot } = later?.lists ?? {}
	if (!later || (!forYou && !hot) || response.status !== 200) return response
	const data = (await response.json()) as Extract<
		StartPageData,
		{ member: true }
	>
	const headers = new Headers(response.headers)
	headers.delete("Content-Type")
	headers.delete("Content-Length")
	const language = isbot(args.request.headers.get("user-agent"))
		? Promise.resolve(null)
		: liveMediaLanguage(args.request, later.userId).catch(() => null)
	return defer(
		{
			...data,
			...(forYou ? { forYouLater: presented(forYou, language) } : {}),
			...(hot ? { hotLater: presented(hot, language) } : {}),
		},
		{ headers },
	)
}

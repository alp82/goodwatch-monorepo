// The tropes page's requests. Read-only, from memory, except for a title's tropes (shared data cache).
//   GET ?kind=movies|shows|all&op=search&q=<text>&at=<n>       a search's rows
//   GET ?kind=...&op=list&group=<id>|letter=<A-Z,#>&at=<n>&size=<n>   a group or letter
//   GET ?kind=...&op=trope&slug=<slug>                         one trope with everything a stage says
//   GET ?kind=...&op=surprise&not=<slug>                       another trope for the spotlight
//   GET ?kind=...&op=titles&q=<text>                           titles to start from
//   GET ?kind=...&op=title&title=<title key>                   a title's tropes
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { kindOfSeg } from "~/domain/browse/address"
import { LIST_PAGE } from "~/domain/tropes/hub-address"
import { type HubListOf, LETTERS, isHubGroup } from "~/domain/tropes/hub"
import { isTropeSlug } from "~/domain/tropes/uncatalogued"
import { tropesHub } from "~/server/browse/tropes-hub/data.server"
import { findTitles, listTropes, searchTropes } from "~/server/browse/tropes-hub/lists.server"
import { parseTitleParam, surprise, tropeBySlug } from "~/server/browse/tropes-hub/start.server"
import { titleTropesOf } from "~/server/browse/tropes-hub/title.server"

const robots = { "X-Robots-Tag": "noindex" }
const kept = { ...robots, "Cache-Control": "public, max-age=300" }
const fresh = { ...robots, "Cache-Control": "private, no-store" }

const listOf = (q: URLSearchParams): HubListOf | null => {
	const group = q.get("group")
	if (isHubGroup(group)) return { group }
	const letter = q.get("letter")
	return letter && LETTERS.includes(letter) ? { letter } : null
}

export async function loader({ request }: LoaderFunctionArgs) {
	const q = new URL(request.url).searchParams
	const kind = kindOfSeg(q.get("kind") ?? "")
	const refuse = (error: string, status = 400) => json({ error }, { status, headers: fresh })
	if (!kind) return refuse("kind=movies|shows|all")
	const hub = await tropesHub()
	if (!hub) return refuse("Tropes unavailable", 503)
	const at = Math.max(0, Math.trunc(Number(q.get("at"))) || 0)
	switch (q.get("op")) {
		case "search":
			return json({ search: searchTropes(hub, kind, q.get("q") ?? "", at) }, { headers: kept })
		case "list": {
			const of = listOf(q)
			if (!of) return refuse("group=<id> or letter=<letter>")
			const size = Math.trunc(Number(q.get("size"))) || LIST_PAGE
			const rows = Math.min(LIST_PAGE, Math.max(1, size))
			return json({ list: listTropes(hub, kind, of, at, rows) }, { headers: kept })
		}
		case "trope": {
			const slug = q.get("slug") ?? ""
			const trope = isTropeSlug(slug) ? tropeBySlug(hub, kind, slug) : null
			return trope ? json({ trope }, { headers: kept }) : refuse("No such trope", 404)
		}
		case "surprise":
			return json({ trope: surprise(hub, kind, q.get("not")) }, { headers: fresh })
		case "titles":
			return json({ titles: findTitles(hub, kind, q.get("q") ?? "", 8) }, { headers: kept })
		case "title": {
			const key = parseTitleParam(q.get("title"))
			if (!key) return refuse("title=<title key>")
			try {
				const title = await titleTropesOf(hub, kind, key)
				return title ? json({ title }, { headers: kept }) : refuse("No such title", 404)
			} catch (error) {
				console.error("Tropes page: a title's tropes failed", error)
				return refuse("Tropes unavailable", 503)
			}
		}
		default:
			return refuse("op=search|list|trope|surprise|titles|title")
	}
}

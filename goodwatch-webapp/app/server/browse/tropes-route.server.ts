// The splat route's part for tropes: the tropes page (`/<kind>/tropes`), its lists (`/<kind>/tropes/groups/<group>`,
// `/<kind>/tropes/letters/<letter>`) and a single trope's page (`/<kind>/tropes/<slug>`). A trope blended with anything
// else is a place page and isn't handled here. Returns null for every other address.
import { redirect } from "@remix-run/node"
import {
	type Address,
	type Kind,
	canonicalPath,
	browsePath,
	familyPage,
	hub,
	ing,
	place,
} from "~/domain/browse/address"
import { isCrudeTrope } from "~/domain/tropes/crude"
import { hubListIndexable, hubListPath, hubPath, parseHubList } from "~/domain/tropes/hub-address"
import { hubGroup, tagline } from "~/domain/tropes/hub"
import { uncataloguedIndexable } from "~/domain/tropes/uncatalogued"
import { notFound } from "~/domain/browse/not-found"
import type { MetaOptions } from "~/utils/meta"
import { loadAddEntry } from "./add-entry.server"
import { MIN_PAGE, type Places } from "./places.server"
import { tropeMembers } from "./trope-members.server"
import { hubState, loadTropesHub } from "./tropes-hub/start.server"
import { loadTropePage, loadTropesIndex } from "./tropes-page.server"
import { loadUncataloguedTropePage } from "./uncatalogued-trope-page.server"

/** Every title of the kind with a write-up of the trope (its members are loaded). */
function tropeCount(id: string, kind: Kind): number {
	const m = tropeMembers(id)
	if (!m) return 0
	return kind === "movie" ? m.movies.length : kind === "show" ? m.shows.length : m.size
}

const site = (path: string) => `https://goodwatch.app${path}`
const NOUN = { movie: "movies", show: "shows", all: "movies and shows" } as const
const KIND_LABEL = { movie: "Movies", show: "Shows", all: "Movies & shows" } as const
const image = (a: Address) =>
	`https://goodwatch.app/images/heroes/hero-${a.kind === "show" ? "shows" : "movies"}.png`

/** The tropes page; the hand-written index when its data isn't there. */
async function tropesPageRoute(atlas: Places, address: Address, search: URLSearchParams) {
	const kind = address.kind
	const start = await loadTropesHub(kind, null, search)
	const canonical = canonicalPath(address)
	const title = `Tropes in ${NOUN[kind]}, named and explained`
	const state = hubState(search)
	const meta: MetaOptions = {
		pageMeta: {
			title: `${title} | GoodWatch`,
			description: `${tagline(NOUN[kind])} From the Final Girl to Chekhov's Gun, with the ${NOUN[kind]} that play them straight or twist them.`,
			url: site(canonical),
			image: image(address),
			alt: title,
		},
		breadcrumbs: [
			{ label: KIND_LABEL[kind], path: browsePath(hub(kind)) },
			{ label: "Tropes", path: canonical },
		],
		// A search and a picked title are states of this page.
		robots: kind === "all" || state.q || state.title ? "noindex, follow" : undefined,
	}
	const page = { address, meta, entry: null, country: atlas.viewer.country.toLowerCase() }
	return start
		? { page: "tropes-hub" as const, data: start, ...page }
		: { page: "tropes" as const, data: await loadTropesIndex(atlas), ...page }
}

/** A group's or a letter's list. Null when the path names none; `segs` are the path's segments after `tropes`. */
export async function tropeListRoute(
	atlas: Places,
	segs: readonly string[],
	search: URLSearchParams,
) {
	const view = parseHubList(segs)
	if (!view) return null
	const kind = atlas.kind
	const start = await loadTropesHub(kind, view, search)
	if (!start) throw redirect(hubPath(kind), 302)
	const { list } = start
	if (!list?.rows.length || ("group" in view && !start.sections.length)) throw notFound()
	const canonical = hubListPath(kind, view)
	const address = familyPage(kind, "trope")
	const { q } = hubState(search)
	const group = "group" in view ? hubGroup(view.group) : null
	const name = group?.name ?? (("letter" in view && view.letter) || "")
	const title = group
		? `${name}: tropes in ${NOUN[kind]}`
		: `Tropes in ${NOUN[kind]} that start with ${name === "#" ? "a number" : name}`
	const meta: MetaOptions = {
		pageMeta: {
			title: `${title} | GoodWatch`,
			description: group ? `${group.line} ${tagline(NOUN[kind])}` : tagline(NOUN[kind]),
			url: site(q ? hubPath(kind) : canonical),
			image: image(address),
			alt: title,
		},
		breadcrumbs: [
			{ label: KIND_LABEL[kind], path: browsePath(hub(kind)) },
			{ label: "Tropes", path: hubPath(kind) },
			{ label: group ? name : title, path: canonical },
		],
		robots: !q && hubListIndexable(kind, view, list.total) ? undefined : "noindex, follow",
	}
	return {
		page: "tropes-hub" as const,
		address,
		data: start,
		meta,
		entry: null,
		country: atlas.viewer.country.toLowerCase(),
	}
}

export async function tropesRoute(atlas: Places, address: Address, search: URLSearchParams) {
	const kind = address.kind
	if (address.view === "family" && address.family === "trope")
		return tropesPageRoute(atlas, address, search)
	if (
		address.view === "place" &&
		address.parts.length === 1 &&
		address.parts[0].family === "trope"
	) {
		const slug = address.parts[0].slug
		const data = await loadTropePage(atlas, slug)
		if (!data) {
			const short = await uncataloguedTropeRoute(atlas, kind, slug)
			if (short) return short
			throw notFound()
		}
		const canonical = canonicalPath(address)
		const t = data.trope
		const crude = isCrudeTrope(t.id)
		const title = `${NOUN[kind].charAt(0).toUpperCase()}${NOUN[kind].slice(1)} ${t.say}`
		const meta: MetaOptions = {
			pageMeta: {
				title: crude ? `${title} | GoodWatch` : `${t.label}: ${title} | GoodWatch`,
				description: `${t.line} ${(!crude && t.opening) || ""}`.trim().slice(0, 300),
				url: site(canonical),
				image: image(address),
				alt: title,
			},
			breadcrumbs: [
				{ label: KIND_LABEL[kind], path: browsePath(hub(kind)) },
				{ label: "Tropes", path: browsePath(familyPage(kind, "trope")) },
				{ label: crude ? title : t.label, path: canonical },
			],
			robots:
				!data.copiedIntro &&
				(data.written
					? uncataloguedIndexable(kind, tropeCount(t.id, kind))
					: kind !== "all" && t.n >= MIN_PAGE)
					? undefined
					: "noindex, follow",
		}
		return {
			page: "trope" as const,
			address,
			data,
			meta,
			entry: await loadAddEntry(atlas, address),
			country: atlas.viewer.country.toLowerCase(),
		}
	}
	return null
}

/**
 * `/<kind>/tropes/<slug>` for a trope outside the catalog (the address parser only knows catalogued ones). Null when
 * no uncatalogued trope has that slug.
 */
export async function uncataloguedTropeRoute(atlas: Places, kind: Kind, slug: string) {
	const data = await loadUncataloguedTropePage(atlas, slug)
	if (!data) return null
	const address = place(kind, [ing("trope", slug)])
	const canonical = canonicalPath(address)
	const t = data.trope
	const crude = isCrudeTrope(t.id)
	const title = `${NOUN[kind].charAt(0).toUpperCase()}${NOUN[kind].slice(1)} ${t.say}`
	const meta: MetaOptions = {
		pageMeta: {
			title: crude ? `${title} | GoodWatch` : `${t.label}: ${title} | GoodWatch`,
			description:
				[t.line, crude ? null : t.opening].filter(Boolean).join(" ").slice(0, 300) ||
				`${title}, and how each one uses it.`,
			url: site(canonical),
			image: image(address),
			alt: title,
		},
		breadcrumbs: [
			{ label: KIND_LABEL[kind], path: browsePath(hub(kind)) },
			{ label: "Tropes", path: browsePath(familyPage(kind, "trope")) },
			{ label: crude ? title : t.label, path: canonical },
		],
		robots:
			!data.copiedIntro && uncataloguedIndexable(kind, t.count) ? undefined : "noindex, follow",
	}
	return {
		page: "trope-uncatalogued" as const,
		address,
		data,
		meta,
		entry: null,
		country: atlas.viewer.country.toLowerCase(),
	}
}

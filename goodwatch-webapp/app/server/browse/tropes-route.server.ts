// The splat route's part for tropes: the tropes index (`/<kind>/tropes`) and a single trope's page
// (`/<kind>/tropes/<slug>`). A trope blended with anything else is a place page and isn't handled here. Returns null
// for every other address.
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
import { uncataloguedIndexable } from "~/domain/tropes/uncatalogued"
import { notFound } from "~/domain/browse/not-found"
import type { MetaOptions } from "~/utils/meta"
import { loadAddEntry } from "./add-entry.server"
import { MIN_PAGE, type Places } from "./places.server"
import { tropeMembers } from "./trope-members.server"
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

export async function tropesRoute(atlas: Places, address: Address) {
	const kind = address.kind
	if (address.view === "family" && address.family === "trope") {
		const data = await loadTropesIndex(atlas)
		const canonical = canonicalPath(address)
		const title = `Tropes in ${NOUN[kind]}: the tricks stories play`
		const meta: MetaOptions = {
			pageMeta: {
				title: `${title} | GoodWatch`,
				description: `${data.groups.reduce((n, g) => n + g.tropes.length, 0)} storytelling tropes, from the Final Girl to Chekhov's Gun, and the ${NOUN[kind]} that play them straight or twist them.`,
				url: site(canonical),
				image: image(address),
				alt: title,
			},
			breadcrumbs: [
				{ label: KIND_LABEL[kind], path: browsePath(hub(kind)) },
				{ label: "Tropes", path: canonical },
			],
			robots: kind === "all" ? "noindex, follow" : undefined,
		}
		return {
			page: "tropes" as const,
			address,
			data,
			meta,
			entry: null,
			country: atlas.viewer.country.toLowerCase(),
		}
	}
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
			robots: (
				data.written
					? uncataloguedIndexable(kind, tropeCount(t.id, kind))
					: kind !== "all" && t.n >= MIN_PAGE
			)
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
		robots: uncataloguedIndexable(kind, t.count) ? undefined : "noindex, follow",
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

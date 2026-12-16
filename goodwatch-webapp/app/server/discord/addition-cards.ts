import {
	AMBER,
	countryName,
	streamLinks,
	titleListCard,
	type EmojiIds,
	container,
	separator,
	message,
	type GuestTitle,
	type Component,
	displayText,
} from "./cards.ts"
import { detailId, type ListRef } from "./custom-id.ts"
import { TROPES, tropeUrlOf, type Trope } from "../../domain/tropes/catalog.ts"
import brands from "../../domain/new-on-services-brands.json" with { type: "json" }

const text = (content: string) => ({ type: 10, content })
const row = (...components: Component[]) => ({ type: 1, components })
const button = (label: string, custom_id: string) => ({ type: 2, style: 2, label, custom_id })
const menu = (
	placeholder: string,
	custom_id: string,
	options: { label: string; value: string }[],
) => row({ type: 3, placeholder, custom_id, options })
const panel = (...parts: (Component | null)[]) => message([container(parts, AMBER)])
function navigation(page: number, more: boolean, target: (page: number) => string, back?: string) {
	const buttons = [
		...(page ? [button("Previous", target(page - 1))] : []),
		...(more ? [button("Next", target(page + 1))] : []),
		...(back ? [button("Back", back)] : []),
	]
	return buttons.length ? row(...buttons) : null
}
export type Rating = { number: number; score: number | null }
export function scorecard(
	title: GuestTitle,
	ratings: Rating[],
	page: number,
	season?: number,
	back?: ListRef,
	summaryPage = 0,
	country?: string,
) {
	const summary = season === undefined
	const target = (p: number) => detailId("scores", title.id, p, season, back, country)
	const shown = ratings.slice(page * 25, page * 25 + 25)
	const label = (n: number) =>
		summary ? (n < 0 ? "Additional episodes" : "Season " + n) : "Episode " + n
	return panel(
		text(
			"## " +
				displayText(title.name).slice(0, 200) +
				"\n-# " +
				(summary ? "Season scores" : season < 0 ? "Additional episodes" : "Season " + season) +
				" · IMDb out of 10",
		),
		separator(),
		text(
			shown
				.map((r) => label(r.number) + "   ·   **" + (r.score?.toFixed(1) ?? "Unrated") + "**")
				.join("\n") || "No ratings available.",
		),
		summary && shown.length
			? menu(
					"See episode scores",
					target(page),
					shown.map((r) => ({ label: label(r.number), value: String(r.number) })),
				)
			: null,
		navigation(
			page,
			ratings.length > (page + 1) * 25,
			target,
			summary
				? detailId("title", title.id, 0, undefined, back, country)
				: detailId("scores", title.id, summaryPage, undefined, back, country),
		),
	)
}

// Only labels reviewed for the Discord menu. Never derive labels from a write-up.
const approved = ["BrickJoke", "CoolCar", "RunningGag"]
export const reviewed = TROPES.filter(
	(t) => approved.includes(t.id) && t.group !== "endings" && !t.spoilersOff,
).sort((a, b) => a.label.localeCompare(b.label))
export const safeTags = (urls: string[]) => reviewed.filter((t) => urls.includes(tropeUrlOf(t.id)))
function side(title: GuestTitle, copy: string): Component {
	return title.poster_url
		? {
				type: 9,
				components: [text(copy)],
				accessory: {
					type: 11,
					media: { url: title.poster_url },
					description: displayText(title.name).slice(0, 200),
				},
			}
		: text(copy)
}
export function tropeMenu(title: GuestTitle, back?: ListRef, country?: string) {
	const tags = title.tags ?? []
	return panel(
		side(
			title,
			"## Trope trail\n" +
				displayText(title.name).slice(0, 200) +
				"\n-# " +
				(tags.length ? "Choose a trope to find three more examples." : "No tropes available."),
		),
		tags.length
			? menu(
					"Choose a trope",
					detailId("tags", title.id, 0, undefined, back, country),
					tags.map((t) => ({ label: t.label, value: t.id })),
				)
			: null,
		row(button("Back", detailId("title", title.id, 0, undefined, back, country))),
	)
}
export function trailCard(
	source: GuestTitle,
	tag: Trope,
	candidates: GuestTitle[],
	emojis: EmojiIds,
	back?: ListRef,
	country?: string,
) {
	const seen = new Set([source.id])
	const matches = candidates
		.filter((t) => {
			if (seen.has(t.id) || !t.tags?.some((x) => x.id === tag.id)) return false
			seen.add(t.id)
			return true
		})
		.slice(0, 3)
	const list = titleListCard(tag.label, matches, {
		subtitle: "More like " + displayText(source.name),
		emojis,
		ref: { kind: "trail", titleId: source.id, tag: tag.id, country, parent: back },
	})
	return panel(
		...list.components[0].components!,
		row(button("Back", detailId("tags", source.id, 0, undefined, back, country))),
	)
}

export const localBrands = (ids: number[]) =>
	brands.filter((b) => b.ids.some((id) => ids.includes(id)))
export function newCard(
	country: string,
	brand: (typeof brands)[number],
	titles: GuestTitle[],
	emojis: EmojiIds,
) {
	return titleListCard("New on " + brand.name, titles.slice(0, 3), {
		subtitle:
			countryName(country).replace(/^the /, "") +
			" · " +
			(titles.length
				? "Best scores in the last 14 days"
				: "No arrivals in the last 14 days. Choose another service with /new."),
		url: "https://goodwatch.app/new/" + country.toLowerCase() + "/" + brand.slug,
		ref: { kind: "new", slug: brand.slug },
		emojis,
	})
}

export type WishlistArrival = GuestTitle & { at: number; exact: boolean }
export function arrivalsCard(
	country: string,
	titles: WishlistArrival[],
	page: number,
	emojis: EmojiIds,
) {
	const shown = titles.slice(page * 3, page * 3 + 3)
	// Each entry is one block: its service button sits beside its own title (the section's accessory), and a divider
	// separates entries, so a button can never read as belonging to the next title.
	const entries = shown.flatMap((t) => {
		const watch = streamLinks(t, country, { emojis }).find(
			(r) => r.type === 1 && r.components?.[0].type === 2,
		)?.components?.[0]
		if (!watch) return []
		const date = t.exact
			? " since " +
				new Date(t.at).toLocaleDateString("en-GB", {
					timeZone: "UTC",
					day: "numeric",
					month: "long",
				})
			: ""
		return [
			{
				type: 9,
				components: [
					text(
						"### " +
							displayText(t.name).slice(0, 200) +
							"\n" +
							[t.year, t.id.startsWith("show:") ? "TV show" : "Movie"].filter(Boolean).join(" · ") +
							"\n-# Now on " +
							watch.label +
							date,
					),
				],
				accessory: watch,
			},
		]
	})
	const parts = entries.flatMap((entry, i) => (i ? [separator(), entry] : [entry]))
	return panel(
		text(
			"## New from your Wishlist\n-# " +
				countryName(country).replace(/^the /, "") +
				" · Last 14 days",
		),
		separator(),
		...parts,
		parts.length ? null : text("No new Wishlist titles on your saved services."),
		navigation(page, titles.length > (page + 1) * 3, (p) => "gw1:arrivals:" + p),
	)
}

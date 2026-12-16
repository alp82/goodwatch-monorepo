import { listShareId } from "./share-ids.ts"
import {
	AMBER,
	countryName,
	streamLinks,
	titleListCard,
	shareButton,
	type EmojiIds,
	container,
	separator,
	message,
	type GuestTitle,
	type Component,
	displayText,
} from "./cards.ts"
import { detailId, type ListRef } from "./custom-id.ts"
import { tropeUrlOf } from "../../domain/tropes/catalog.ts"
import { TRAIL_TROPES } from "./trope-trail.ts"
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

export const safeTags = (urls: string[]) =>
	TRAIL_TROPES.filter((t) => urls.includes(tropeUrlOf(t.id)))

export const localBrands = (ids: number[]) =>
	brands.filter((b) => b.ids.some((id) => ids.includes(id)))
export function newCard(
	country: string,
	brand: (typeof brands)[number],
	titles: GuestTitle[],
	emojis: EmojiIds,
	share = false,
) {
	return titleListCard("New on " + brand.name, titles.slice(0, 3), {
		subtitle:
			countryName(country).replace(/^the /, "") +
			" · " +
			(titles.length
				? "Best scores in the last 14 days"
				: "No arrivals in the last 14 days. Choose another service with /new."),
		url: "https://goodwatch.app/new/" + country.toLowerCase() + "/" + brand.slug,
		share,
		shareId:
			!share && titles.length
				? listShareId("new", country, titles.slice(0, 3), brand.slug)
				: undefined,
		ref: share ? undefined : { kind: "new", slug: brand.slug },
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
	const visible: GuestTitle[] = []
	const entries = shown.flatMap((t) => {
		const watch = streamLinks(t, country, { emojis }).find(
			(r) => r.type === 1 && r.components?.[0].type === 2,
		)?.components?.[0]
		if (!watch) return []
		visible.push(t)
		const date = t.exact
			? " since " +
				new Date(t.at).toLocaleDateString("en-GB", {
					timeZone: "UTC",
					day: "numeric",
					month: "long",
				})
			: ""
		// The title gets the full width (beside the button a long one wraps on a phone); the button sits right under it.
		return [
			[
				text("### " + displayText(t.name).slice(0, 200)),
				{
					type: 9,
					components: [
						text(
							[t.year, t.id.startsWith("show:") ? "TV show" : "Movie"].filter(Boolean).join(" · ") +
								"\n-# Now on " +
								watch.label +
								date,
						),
					],
					accessory: watch,
				},
			],
		]
	})
	const parts = entries.flatMap((entry, i) => (i ? [separator(), ...entry] : entry))
	return panel(
		text(
			"## New from your Wishlist\n-# " +
				countryName(country).replace(/^the /, "") +
				" · Last 14 days",
		),
		separator(),
		...parts,
		parts.length ? null : text("No new Wishlist titles on your saved services."),
		visible.length ? row(shareButton(listShareId("arrivals", country, visible))) : null,
		navigation(page, titles.length > (page + 1) * 3, (p) => "gw1:arrivals:" + p),
	)
}

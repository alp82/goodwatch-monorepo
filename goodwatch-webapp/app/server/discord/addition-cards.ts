import { arrivalDay, dayStart, listShareId, type Arrival } from "./share-ids.ts"
import { providerIdentity } from "./provider-aliases.ts"
import { PROVIDER_EMOJI_BY_ID, PROVIDER_EMOJIS } from "./provider-emojis.ts"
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
	backdropHero,
	posterRow,
	scoreLine,
	titleSelect,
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
	emojis: EmojiIds = {},
) {
	const summary = season === undefined
	const target = (p: number) => detailId("scores", title.id, p, season, back, country)
	const shown = ratings.slice(page * 25, page * 25 + 25)
	const label = (n: number) =>
		summary ? (n < 0 ? "Additional episodes" : "Season " + n) : "Episode " + n
	const heading = text(
		"## " +
			displayText(title.name).slice(0, 200) +
			(title.year ? " (" + title.year + ")" : "") +
			"\n" +
			scoreLine(title.goodwatch_score, emojis) +
			"\n-# " +
			(summary ? "Season scores" : season < 0 ? "Additional episodes" : "Season " + season) +
			" · IMDb out of 10",
	)
	return panel(
		backdropHero(title),
		title.poster_url
			? {
					type: 9,
					components: [heading],
					accessory: {
						type: 11,
						media: { url: title.poster_url },
						description: (displayText(title.name) + " poster").slice(0, 1024),
					},
				}
			: heading,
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
	const logo = PROVIDER_EMOJI_BY_ID[brand.logo]
	return titleListCard("New on " + brand.name, titles.slice(0, 3), {
		subtitle:
			(logo && emojis[logo] ? `<:${logo}:${emojis[logo]}> ` : "") +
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
const sinceDay = (at: number) =>
	new Date(at).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" })
/** "Now on <logo> Netflix since 4 December", with the brand alone while its logo isn't uploaded. */
function arrivedLine(
	service: number | undefined,
	at: number | undefined,
	emojis: EmojiIds,
	name?: string,
) {
	const identity = service ? providerIdentity(service, "") : null
	const emoji = identity?.id !== undefined ? PROVIDER_EMOJI_BY_ID[identity.id] : undefined
	// A known channel or tier has its brand; otherwise the logo's own brand names the service.
	// Unknown brands come from the service catalog, never from button text in a Share ID.
	// Dots keep names like "france.tv"; without ":" or "/" none of these characters can form a link or mention.
	const fallback = name && /^[\p{L}\p{M}\p{N} .&+’'!()-]{1,80}$/u.test(name) ? name : undefined
	const brand = identity?.name || PROVIDER_EMOJIS.find((p) => p.name === emoji)?.brand || fallback
	if (!brand) return at === undefined ? null : "-# Arrived " + sinceDay(at)
	return (
		"-# Now on " +
		(emoji && emojis[emoji] ? `<:${emoji}:${emojis[emoji]}> ` : "") +
		brand +
		(at === undefined ? "" : " since " + sinceDay(at))
	)
}
/**
 * Wishlist titles that arrived on the member's services: each with its poster, score, where and since when it
 * arrived, and its watch button right under it, so a button never reads as the next title's. Three a page.
 */
export function arrivalsCard(
	country: string,
	titles: WishlistArrival[],
	page: number,
	emojis: EmojiIds,
) {
	const shown = titles.slice(page * 3, page * 3 + 3)
	const visible: (GuestTitle & Arrival)[] = []
	const entries = shown.flatMap((t) => {
		const watch = streamLinks(t, country, { emojis }).find(
			(r) => r.type === 1 && r.components?.[0].type === 2,
		)?.components?.[0]
		if (!watch) return []
		// The arrivals reader supplies just the one verified offer for this stay.
		const service = t.availability?.offers[0]?.service_id
		visible.push({ ...t, service, ...(t.exact ? { day: arrivalDay(t.at) } : {}) })
		return [
			[
				posterRow(t, emojis, {
					services: false,
					lines: [arrivedLine(service, t.exact ? t.at : undefined, emojis, String(watch.label))],
				}),
				row(watch),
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

/**
 * The channel copy of /arrivals: the same titles with their posters, scores, and where and since when they arrived,
 * from the Share button's snapshot. Public catalog facts only; the title menu opens each one.
 */
export function sharedArrivalsCard(
	country: string,
	titles: GuestTitle[],
	arrivals: ReadonlyMap<string, Arrival>,
	emojis: EmojiIds,
	names: ReadonlyMap<number, string> = new Map(),
) {
	const shown = titles.slice(0, 3)
	return message(
		[
			container(
				[
					text(
						"## New arrivals\n-# " + countryName(country).replace(/^the /, "") + " · Last 14 days",
					),
					...shown.flatMap((t, i) => {
						const arrival = arrivals.get(t.id) ?? {}
						return [
							...(i ? [separator()] : []),
							posterRow(t, emojis, {
								services: false,
								lines: [
									arrivedLine(
										arrival.service,
										arrival.day === undefined ? undefined : dayStart(arrival.day),
										emojis,
										arrival.service ? names.get(arrival.service) : undefined,
									),
								],
							}),
						]
					}),
					...titleSelect(shown, true, emojis),
				],
				AMBER,
			),
		],
		false,
	)
}

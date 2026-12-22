// /twins: a random Taste twin and one of their 9–10 favorites the member hasn't scored, private until explicitly shared.
// Spec: docs/implementation/discord-bot/README.md (K · /twins). Pure.
import { SIMILAR_TASTE_PATH } from "../../domain/member-paths.ts"
import type { TasteTwins } from "../community/similar-taste.server.ts"
import {
	AMBER,
	backdropHero,
	shareButton,
	container,
	displayText,
	message,
	posterGallery,
	QUIET_GREY,
	scoreLine,
	separator,
	titlePageUrl,
	type Component,
	type EmojiIds,
} from "./cards.ts"
import { detailId } from "./custom-id.ts"

export type Twin = TasteTwins["twins"][number]
export type TwinPick = Twin["picks"][number]
export type TwinTitle = Twin["both"][number]
export interface Draw {
	twin: Twin
	title: TwinPick
	/** The pool holds exactly one twin with one favorite: Random can't change anything. */
	single: boolean
}
export interface Shown {
	handle: string
	titleId: string
}

const pick = <T>(items: T[], random: () => number) =>
	items[Math.min(items.length - 1, Math.floor(random() * items.length))]

/**
 * A twin uniformly, then one of their favorites uniformly, so a twin with more favorites isn't drawn more often.
 * Avoids the last twin and the last title when another one exists.
 */
export function drawTwin(twins: Twin[], last?: Shown, random = Math.random): Draw | null {
	const pool = twins.filter((t) => t.picks.length)
	if (!pool.length) return null
	const others = pool.filter((t) => t.handle !== last?.handle)
	const twin = pick(others.length ? others : pool, random)
	const fresh = twin.picks.filter((p) => p.id !== last?.titleId)
	const title = pick(fresh.length ? fresh : twin.picks, random)
	return { twin, title, single: pool.length === 1 && pool[0].picks.length === 1 }
}

/** The draw a Back button returns to, while that twin and title are still eligible. */
export function sameDraw(twins: Twin[], shown: Shown): Draw | null {
	const pool = twins.filter((t) => t.picks.length)
	const twin = pool.find((t) => t.handle === shown.handle)
	const title = twin?.picks.find((p) => p.id === shown.titleId)
	return twin && title
		? { twin, title, single: pool.length === 1 && pool[0].picks.length === 1 }
		: null
}

export const twinsRandomId = (shown: Shown) => `gw1:twins:${shown.handle}:${shown.titleId}`
export function parseTwinsId(id: string) {
	const m = /^gw1:twins(-share)?:([a-z][a-z0-9_]{2,29}):((?:movie|show):[1-9]\d{0,9})$/.exec(id)
	return m ? { handle: m[2], titleId: m[3], share: !!m[1] } : null
}

const text = (content: string): Component => ({ type: 10, content })
const escape = (value: string) => displayText(value).replace(/([\\*_~`|>#[\]])/g, "\\$1")
const named = (title: Pick<TwinPick, "name" | "year">) =>
	escape(title.name).slice(0, 200) + (title.year ? ` (${title.year})` : "")
const tmdb = (path: string | null | undefined, size: string) =>
	path ? "https://image.tmdb.org/t/p/" + size + path : null
/** A handle Discord copy shows intact; one with an underscore would turn into italics. */
const clean = (handle: string) => displayText(handle) === handle
/** A twin title in the shape the shared card pieces take. */
const asTitle = (t: TwinTitle) => ({
	id: t.id,
	name: t.name,
	year: t.year,
	poster_url: tmdb(t.poster, "w342"),
	backdrop_url: tmdb(t.backdrop, "w780"),
	goodwatch_score: t.gw,
})
/** The pick's poster beside its name and GoodWatch score, with `lines` under them. */
function pickSection(title: TwinPick, lines: string[], emojis: EmojiIds): Component {
	const content = [`### ${named(title)}`, scoreLine(title.gw, emojis), ...lines].join("\n")
	const poster = tmdb(title.poster, "w342")
	return poster
		? {
				type: 9,
				components: [text(content)],
				accessory: {
					type: 11,
					media: { url: poster },
					description: `${displayText(title.name)} poster`.slice(0, 200),
				},
			}
		: text(content)
}
const profileButton = (handle: string, origin: string, fallback: string): Component => ({
	type: 2,
	style: 5,
	label: clean(handle) ? "@" + handle : fallback,
	url: `${origin}/u/${handle}`,
})

/** The twin, then their 9–10 favorite as a title: its backdrop, poster and GoodWatch score. Private. */
export function twinCard(draw: Draw, origin = "https://goodwatch.app", emojis: EmojiIds = {}) {
	const { twin, title, single } = draw
	const shown = { handle: twin.handle, titleId: title.id }
	return message([
		container(
			[
				text(
					// Discord copy keeps underscores out, so a handle that can't show intact gets a neutral label.
					(clean(twin.handle) ? "## @" + twin.handle : "## A Taste twin") +
						"\n-# " +
						twin.tier +
						" · " +
						twin.shared.toLocaleString("en-US") +
						" ratings in common",
				),
				twin.both[0]
					? text("You both loved **" + escape(twin.both[0].name).slice(0, 200) + "**.")
					: null,
				backdropHero(asTitle(title)),
				pickSection(
					title,
					[`They gave it **${title.score}/10**. You haven’t scored it yet.`],
					emojis,
				),
				single ? text("-# This is your only Taste twin pick right now.") : null,
				{
					type: 1,
					components: [
						{
							type: 2,
							style: 1,
							label: "Random",
							custom_id: twinsRandomId(shown),
							disabled: single,
						},
						{
							type: 2,
							style: 2,
							label: "Open title",
							custom_id: detailId("title", title.id, 0, undefined, { kind: "twin", ...shown }),
						},
						shareButton(`gw1:twins-share:${shown.handle}:${shown.titleId}`),
						{ type: 2, style: 5, label: "View profile", url: `${origin}/u/${twin.handle}` },
					],
				},
			],
			AMBER,
		),
	])
}

/**
 * The public post. With `sharer` (the presser's handle, only when their profile and Taste are public) it names both
 * members, shows the titles they both loved as posters with their GoodWatch scores, and links both profiles. Without
 * it, only the twin's pick: its poster, score and the twin's profile. Never the presser's private data or navigation.
 */
export function sharedTwinCard(
	draw: Pick<Draw, "twin" | "title">,
	origin: string,
	options: { sharer?: string | null; emojis?: EmojiIds } = {},
) {
	const { twin, title } = draw
	const emojis = options.emojis ?? {}
	const sharer = options.sharer ?? null
	const them = clean(twin.handle) ? "@" + twin.handle : "A GoodWatch member"
	const loves = sharer ? twin.both.filter((t) => t.poster).slice(0, 4) : []
	const buttons: Component[] = [
		{ type: 2, style: 2, label: "Open title", custom_id: detailId("title", title.id, 0) },
		{
			type: 2,
			style: 5,
			label: "Open on GoodWatch",
			url: titlePageUrl({ id: title.id, name: title.name }),
		},
		...(sharer ? [profileButton(sharer, origin, "Sharer’s profile")] : []),
		profileButton(twin.handle, origin, "Twin’s profile"),
	]
	// Without the pair heading, the heading already says who gave it what.
	const pick = pickSection(title, sharer ? [`${them} gave it **${title.score}/10**`] : [], emojis)
	return message(
		[
			container(
				sharer
					? [
							text(
								`## ${clean(sharer) ? "@" + sharer : "A GoodWatch member"} and ${them} are Taste twins\n-# ${twin.shared.toLocaleString("en-US")} ratings in common`,
							),
							posterGallery(loves.map(asTitle)),
							loves.length
								? text(
										"**They both loved**\n" +
											loves.map((t) => `${named(t)}  ·  ${scoreLine(t.gw, emojis)}`).join("\n"),
									)
								: null,
							separator(),
							pick,
							{ type: 1, components: buttons },
						]
					: [
							text(`## ${them} gave this ${title.score}/10`),
							pick,
							{ type: 1, components: buttons },
						],
				AMBER,
			),
		],
		false,
	)
}

/** No twin with a favorite left to draw, said privately. */
export function noTwinsCard(starter: boolean, origin = "https://goodwatch.app") {
	return message([
		container(
			[
				text(
					starter
						? "### No Taste twins yet\nScore a few more titles you love, and GoodWatch can find members with taste like yours."
						: "### No Taste twin picks right now\nYour Taste twins’ favorites are all scored already, or you have no Taste twins yet. Similar taste in Community shows everyone close to you.",
				),
				{
					type: 1,
					components: [
						{
							type: 2,
							style: 5,
							label: "Open Similar taste",
							url: `${origin}${SIMILAR_TASTE_PATH}`,
						},
					],
				},
			],
			QUIET_GREY,
		),
	])
}

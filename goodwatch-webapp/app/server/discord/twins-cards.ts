// /twins: a random Taste twin and one of their 9–10 favorites the member hasn't scored, private until explicitly shared.
// Spec: docs/implementation/discord-bot/README.md (K · /twins, layout B "Twin first"). Pure.
import type { TasteTwins } from "../community/similar-taste.server.ts"
import {
	AMBER,
	shareButton,
	container,
	displayText,
	message,
	QUIET_GREY,
	type Component,
} from "./cards.ts"
import { detailId } from "./custom-id.ts"

export type Twin = TasteTwins["twins"][number]
export type TwinPick = Twin["picks"][number]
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

export function twinCard(draw: Draw, origin = "https://goodwatch.app") {
	const { twin, title, single } = draw
	const shown = { handle: twin.handle, titleId: title.id }
	const name = "### " + escape(title.name).slice(0, 200) + (title.year ? ` (${title.year})` : "")
	const why = `They gave it **${title.score}/10**. You haven’t scored it yet.`
	const poster = title.poster ? "https://image.tmdb.org/t/p/w342" + title.poster : null
	return message([
		container(
			[
				text(
					// Discord copy keeps underscores out, so a handle that can't show intact gets a neutral label.
					(displayText(twin.handle) === twin.handle ? "## @" + twin.handle : "## A Taste twin") +
						"\n-# " +
						twin.tier +
						" · " +
						twin.shared.toLocaleString("en-US") +
						" ratings in common",
				),
				twin.both ? text("You both loved **" + escape(twin.both.name).slice(0, 200) + "**.") : null,
				poster
					? {
							type: 9,
							components: [text(name + "\n" + why)],
							accessory: {
								type: 11,
								media: { url: poster },
								description: displayText(title.name).slice(0, 200),
							},
						}
					: text(name + "\n" + why),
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

/** No overlap, private navigation, shared favorite, or information about the presser. */
export function sharedTwinCard(handle: string, title: TwinPick, origin: string) {
	const heading = displayText(handle) === handle ? "@" + handle : "A GoodWatch member"
	const name = escape(title.name).slice(0, 200) + (title.year ? ` (${title.year})` : "")
	return message(
		[
			container(
				[
					text(`## ${heading} gave this ${title.score}/10\n### ${name}`),
					{
						type: 1,
						components: [
							{ type: 2, style: 2, label: "Open title", custom_id: detailId("title", title.id, 0) },
							{ type: 2, style: 5, label: "View profile", url: `${origin}/u/${handle}` },
						],
					},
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
						: "### No Taste twin picks right now\nYour Taste twins’ favorites are all scored already, or you have no Taste twins yet. Similar taste on your Taste page shows everyone close to you.",
				),
				{
					type: 1,
					components: [
						{
							type: 2,
							style: 5,
							label: "Open Similar taste",
							url: `${origin}/taste#similar-taste`,
						},
					],
				},
			],
			QUIET_GREY,
		),
	])
}

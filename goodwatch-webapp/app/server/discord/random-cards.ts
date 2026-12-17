// /random: one private draw per call, with Random to draw again in place. Cards and custom IDs only; the reads are in
// random.server.ts. Spec: docs/implementation/discord-bot/README.md ("Optional /random subcommands").
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import type { Trope } from "../../domain/tropes/catalog.ts"
import { TRAIL_TROPES, titleCode, titleOfCode } from "./trope-trail.ts"
import {
	AMBER,
	backdropHero,
	container,
	displayText,
	headingLines,
	message,
	posterGallery,
	scoreLine,
	shareButton,
	separator,
	streamLinks,
	titlePageUrl,
	type Component,
	type EmojiIds,
	type GuestTitle,
} from "./cards.ts"
import { formatCustomId } from "./custom-id.ts"

export const RANDOM_KINDS = ["title", "trope", "gem", "next", "frame"] as const
export type RandomKind = (typeof RANDOM_KINDS)[number]

/** Tropes a draw may show: the trope trail's safe set (no endings, no whole-spoiler write-ups, nothing sensitive or crude). */
export const RANDOM_TROPES: readonly Trope[] = TRAIL_TROPES
export { titleCode, titleOfCode }

const fallbackFrameKey = randomBytes(32)
function frameKey() {
	const secret = process.env.DISCORD_CLIENT_SECRET || process.env.DISCORD_BOT_TOKEN
	return secret
		? createHash("sha256").update("gw1:random:frame:v1:").update(secret).digest()
		: fallbackFrameKey
}
/** Seals a movie ID with a 6-byte nonce and 8-byte MAC (26 base64url chars), bound to its context. */
function sealFrame(titleId: string, context: string) {
	if (!/^movie:[1-9]\d{0,9}$/.test(titleId)) throw new Error("Invalid frame title ID")
	const plain = Buffer.alloc(5)
	plain.writeUIntBE(Number(titleId.slice(6)), 0, 5)
	const nonce = randomBytes(6)
	const key = frameKey()
	const mask = createHmac("sha256", key)
		.update("enc:")
		.update(nonce)
		.update(":")
		.update(context)
		.digest()
	const ct = Buffer.alloc(5)
	for (let i = 0; i < 5; i++) ct[i] = plain[i] ^ mask[i]
	const tag = createHmac("sha256", key)
		.update("mac:")
		.update(nonce)
		.update(ct)
		.update(":")
		.update(context)
		.digest()
		.subarray(0, 8)
	return Buffer.concat([nonce, ct, tag]).toString("base64url")
}
function unsealFrame(token: string, context: string) {
	if (!/^[A-Za-z0-9_-]{26}$/.test(token)) return null
	const raw = Buffer.from(token, "base64url")
	if (raw.length !== 19) return null
	const nonce = raw.subarray(0, 6)
	const ct = raw.subarray(6, 11)
	const tag = raw.subarray(11, 19)
	const key = frameKey()
	const expected = createHmac("sha256", key)
		.update("mac:")
		.update(nonce)
		.update(ct)
		.update(":")
		.update(context)
		.digest()
		.subarray(0, 8)
	if (!timingSafeEqual(tag, expected)) return null
	const mask = createHmac("sha256", key)
		.update("enc:")
		.update(nonce)
		.update(":")
		.update(context)
		.digest()
	const plain = Buffer.alloc(5)
	for (let i = 0; i < 5; i++) plain[i] = ct[i] ^ mask[i]
	const n = plain.readUIntBE(0, 5)
	return n >= 1 && n <= 9_999_999_999 ? "movie:" + n : null
}

/** `gw1:random:<kind>[:<last draw>][:s<service>]`, where the last draw is a title code, trope name, or sealed frame. */
export function randomId(kind: RandomKind, last?: string, service?: number) {
	const code = last
		? kind === "trope"
			? last
			: kind === "frame"
				? sealFrame(last, "frame")
				: titleCode(last)
		: "-"
	const id =
		"gw1:random:" + kind + (last || service ? ":" + code : "") + (service ? ":s" + service : "")
	if (!parseRandomId(id)) throw new Error("Invalid random custom ID")
	return id
}
/** The frame quiz's Reveal: sealed movie ID bound to the exact frame shown, so the answer stays out of custom_id. */
export function revealId(titleId: string, image: string) {
	if (!/^\/[A-Za-z0-9]{8,48}\.(?:jpg|png)$/.test(image)) throw new Error("Invalid reveal custom ID")
	const id = "gw1:random:reveal:" + sealFrame(titleId, "reveal:" + image) + ":" + image.slice(1)
	if (!parseRandomId(id)?.last) throw new Error("Invalid reveal custom ID")
	return id
}
// Keep the full image path within Discord's 100 characters. Separate contexts prevent
// switching a share into a reveal, swapping the still, or changing the market.
function frameAction(action: "fs" | "fr", titleId: string, image: string, country: string) {
	const token = sealFrame(titleId, action + ":" + country + ":" + image)
	const id = `gw1:${action}:${country}:${token}:${image.slice(1)}`
	if (!parseFrameAction(id)) throw new Error("Invalid reveal custom ID")
	return id
}
export function parseFrameAction(id: string) {
	const m = /^gw1:(fs|fr):([A-Z]{2}):([A-Za-z0-9_-]{26}):([A-Za-z0-9]{8,48}\.(?:jpg|png))$/.exec(id)
	if (!m) return null
	const image = "/" + m[4]
	const titleId = unsealFrame(m[3], m[1] + ":" + m[2] + ":" + image)
	return titleId ? { share: m[1] === "fs", country: m[2], titleId, image } : null
}
export function parseTropeShare(id: string) {
	const m = /^gw1:trope-share:([A-Za-z0-9]{1,60})$/.exec(id)
	return m ? RANDOM_TROPES.find((t) => t.id === m[1]) : undefined
}

export type RandomPress = {
	kind: RandomKind | "reveal"
	last?: string
	service?: number
	image?: string
}
export function parseRandomId(id: string): RandomPress | null {
	if (id.length > 100) return null
	const reveal = /^gw1:random:reveal:([A-Za-z0-9_-]{26}):([A-Za-z0-9]{8,48}\.(?:jpg|png))$/.exec(id)
	if (reveal) {
		const image = "/" + reveal[2]
		const last = unsealFrame(reveal[1], "reveal:" + image)
		return last ? { kind: "reveal", last, image } : { kind: "reveal" }
	}
	const frame = /^gw1:random:frame(?::(-|[A-Za-z0-9_-]{26}))?$/.exec(id)
	if (frame) {
		const last =
			frame[1] && frame[1] !== "-" ? (unsealFrame(frame[1], "frame") ?? undefined) : undefined
		return { kind: "frame", ...(last ? { last } : {}) }
	}
	const m =
		/^gw1:random:(title|trope|gem|next)(?::(-|[A-Za-z0-9]{1,60}))?(?::s([1-9]\d{0,8}))?$/.exec(id)
	if (!m) return null
	const kind = m[1] as RandomKind
	if (m[3] && kind !== "gem") return null
	let last: string | undefined
	if (m[2] && m[2] !== "-") {
		last =
			kind === "trope"
				? RANDOM_TROPES.find((t) => t.id === m[2])?.id
				: (titleOfCode(m[2]) ?? undefined)
		if (!last) return null
	}
	return { kind, ...(last ? { last } : {}), ...(m[3] ? { service: Number(m[3]) } : {}) }
}

/** One item, avoiding the previous draw when anything else is left. */
export function pickOne<T>(
	items: readonly T[],
	last: string | undefined,
	key: (item: T) => string,
	random: () => number,
): T | undefined {
	const rest = items.filter((item) => key(item) !== last)
	const pool = rest.length ? rest : items
	return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

const text = (content: string): Component => ({ type: 10, content })
const row = (...components: Component[]): Component => ({ type: 1, components })
const panel = (share: boolean, ...parts: (Component | null | undefined)[]) =>
	message([container(parts, AMBER)], !share)
const shareTitle = (title: GuestTitle, country: string) =>
	shareButton(formatCustomId("share", title.id, undefined, country))
const escape = (value: string) =>
	displayText(value)
		.replace(/[\\*~`|>#[\]]/g, "\\$&")
		.replace(/@/g, "＠")
const named = (title: Pick<GuestTitle, "name" | "year">) =>
	escape(title.name).slice(0, 200) + (title.year ? " (" + title.year + ")" : "")

/** Random redraws in place; with a single option there is nothing else to draw. */
const randomButton = (id: string, only: boolean): Component => ({
	type: 2,
	style: 1,
	label: "Random",
	custom_id: id,
	...(only ? { disabled: true } : {}),
})
/** Opens the private title card in place of the draw. */
const openButton = (title: GuestTitle, country: string): Component => ({
	type: 2,
	style: 2,
	label: "Open title",
	custom_id: formatCustomId("watch", title.id, undefined, country),
})
const linkButton = (label: string, url: string): Component => ({ type: 2, style: 5, label, url })
const side = (title: GuestTitle, copy: string): Component =>
	title.poster_url
		? {
				type: 9,
				components: [text(copy)],
				accessory: {
					type: 11,
					media: { url: title.poster_url },
					description: (displayText(title.name) + " poster").slice(0, 1024),
				},
			}
		: text(copy)
/** The title's service buttons (at most three, moving Share to a new row when full). */
function serviceButtons(title: GuestTitle, country: string, emojis: EmojiIds) {
	const links = streamLinks(title, country, { emojis }).find(
		(c) => c.type === 1 && c.components?.[0]?.type === 2,
	)
	return (links?.components ?? []).slice(0, 3)
}

function drawRows(
	title: GuestTitle,
	options: { country: string; emojis: EmojiIds; only: boolean },
	id: string,
) {
	const services = serviceButtons(title, options.country, options.emojis)
	const buttons = [randomButton(id, options.only), ...services, openButton(title, options.country)]
	const share = shareTitle(title, options.country)
	return buttons.length === 5 ? [row(...buttons), row(share)] : [row(...buttons, share)]
}

export type TitleSource = "similar" | "taste" | "popular"
/** A title you could like. Members see why it was drawn; nobody sees who loved it. */
export function randomTitleCard(
	title: GuestTitle,
	source: TitleSource,
	options: { country: string; only: boolean; emojis: EmojiIds; linkUrl: string },
) {
	const why = {
		similar: "Someone with similar taste loved this. You haven’t scored it yet.",
		taste: "Picked for your taste. You haven’t seen it yet.",
		popular: "Popular and well rated on GoodWatch. Link GoodWatch for picks from your own taste.",
	}[source]
	return panel(
		false,
		text(source === "popular" ? "## A crowd favorite" : "## A wildcard for your taste"),
		backdropHero(title),
		side(
			title,
			"### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis) + "\n" + why,
		),
		row(
			randomButton(randomId("title", title.id), options.only),
			openButton(title, options.country),
			...(source === "popular" ? [linkButton("Link GoodWatch", options.linkUrl)] : []),
			shareTitle(title, options.country),
		),
	)
}

/** The trope's first intro paragraph, then a few titles that define it as posters with their scores. */
export function randomTropeCard(
	trope: Trope,
	paragraph: string,
	titles: GuestTitle[],
	options: { only: boolean; url: string; share?: boolean; emojis?: EmojiIds },
) {
	const shown = titles.slice(0, 3)
	const emojis = options.emojis ?? {}
	return panel(
		!!options.share,
		text("## " + escape(trope.label.replace(/'/g, "’")) + "\n-# Random trope"),
		text(headingLines(paragraph.trim() || trope.line, 1500 + 4)),
		shown.length ? separator() : null,
		shown.length ? posterGallery(shown) : null,
		shown.length
			? text(
					"**Defining titles**\n" +
						shown
							.map(
								(t, i) =>
									"**" +
									(i + 1) +
									"**  [" +
									named(t) +
									"](" +
									titlePageUrl(t) +
									")  ·  " +
									scoreLine(t.goodwatch_score, emojis),
							)
							.join("\n"),
				)
			: null,
		row(
			...(options.share ? [] : [randomButton(randomId("trope", trope.id), options.only)]),
			linkButton("Open trope", options.url),
			...(options.share ? [] : [shareButton("gw1:trope-share:" + trope.id)]),
		),
	)
}

/** A well-scored title few people have rated, on the chosen services. */
export function randomGemCard(
	title: GuestTitle,
	options: {
		where: string
		ratings: number | null
		country: string
		service?: number
		only: boolean
		emojis: EmojiIds
	},
) {
	return panel(
		false,
		text("## Under the radar\n-# " + options.where),
		backdropHero(title),
		side(
			title,
			"### " +
				named(title) +
				"\n" +
				scoreLine(title.goodwatch_score, options.emojis) +
				(options.ratings ? "\n" + options.ratings.toLocaleString("en-US") + " ratings" : ""),
		),
		...drawRows(title, options, randomId("gem", title.id, options.service)),
	)
}

/** Random next spins the member's own Wishlist among titles on their services. */
export function randomNextCard(
	title: GuestTitle,
	options: { country: string; only: boolean; emojis: EmojiIds },
) {
	return panel(
		false,
		text("## Random next\n-# From your Wishlist, on your services"),
		backdropHero(title),
		side(title, "### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis)),
		...drawRows(title, options, randomId("next", title.id)),
	)
}

/** One textless frame. The title only appears after Reveal, and never in the picture's description. */
export function frameCard(
	title: GuestTitle,
	image: string,
	options: { country: string; share?: boolean; revealed: boolean; only: boolean; emojis: EmojiIds },
) {
	return panel(
		!!options.share,
		text("## Name the movie"),
		{
			type: 12,
			items: [
				{
					media: { url: "https://image.tmdb.org/t/p/w1280" + image },
					description: "Mystery movie frame",
				},
			],
		},
		options.revealed
			? side(title, "### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis))
			: text("One frame. What’s your guess?"),
		row(
			options.revealed
				? openButton(title, options.country)
				: {
						type: 2,
						style: 2,
						label: "Reveal title",
						custom_id: options.share
							? frameAction("fr", title.id, image, options.country)
							: revealId(title.id, image),
					},
			...(options.share
				? []
				: [
						randomButton(randomId("frame", title.id), options.only),
						shareButton(frameAction("fs", title.id, image, options.country)),
					]),
		),
	)
}

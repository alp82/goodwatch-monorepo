// /random: one private draw per call, with Random to draw again in place. Cards and custom IDs only; the reads are in
// random.server.ts. Spec: docs/implementation/discord-bot/README.md ("Optional /random subcommands").
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { TROPES, type Trope } from "../../domain/tropes/catalog.ts"
import { mayLead } from "../../domain/tropes/sensitive.ts"
import {
	AMBER,
	backdropHero,
	container,
	displayText,
	message,
	scoreLine,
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

/** Tropes a draw may show: no endings, no tropes whose write-ups are spoilers as a whole, nothing sensitive or crude. */
export const RANDOM_TROPES: readonly Trope[] = TROPES.filter(
	(t) => t.group !== "endings" && !t.spoilersOff && mayLead(t),
)

/** "movie:603" is "mgr", "show:1399" is "s12v". */
export const titleCode = (id: string) =>
	(id.startsWith("movie:") ? "m" : "s") + Number(id.split(":")[1]).toString(36)
export function titleOfCode(code: string) {
	const m = /^([ms])([0-9a-z]{1,7})$/.exec(code)
	const n = m ? parseInt(m[2], 36) : 0
	return m && n >= 1 && n <= 9_999_999_999 ? (m[1] === "m" ? "movie:" : "show:") + n : null
}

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
const panel = (...parts: (Component | null | undefined)[]) => message([container(parts, AMBER)])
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
const openButton = (title: GuestTitle): Component => ({
	type: 2,
	style: 2,
	label: "Open title",
	custom_id: formatCustomId("watch", title.id),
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
/** The title's service buttons (at most three, for one row with Random and Open title). */
function serviceButtons(title: GuestTitle, country: string, emojis: EmojiIds) {
	const links = streamLinks(title, country, { emojis }).find(
		(c) => c.type === 1 && c.components?.[0]?.type === 2,
	)
	return (links?.components ?? []).slice(0, 3)
}

export type TitleSource = "similar" | "taste" | "popular"
/** A: a title you could like. Members see why it was drawn; nobody sees who loved it. */
export function randomTitleCard(
	title: GuestTitle,
	source: TitleSource,
	options: { only: boolean; emojis: EmojiIds; linkUrl: string },
) {
	const why = {
		similar: "Someone with similar taste loved this. You haven’t scored it yet.",
		taste: "Picked for your taste. You haven’t seen it yet.",
		popular: "Popular and well rated on GoodWatch. Link GoodWatch for picks from your own taste.",
	}[source]
	return panel(
		text(source === "popular" ? "## A crowd favorite" : "## A wildcard for your taste"),
		backdropHero(title),
		side(
			title,
			"### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis) + "\n" + why,
		),
		row(
			randomButton(randomId("title", title.id), options.only),
			openButton(title),
			...(source === "popular" ? [linkButton("Link GoodWatch", options.linkUrl)] : []),
		),
	)
}

/** B: the trope's first intro paragraph, then a few titles that define it. */
export function randomTropeCard(
	trope: Trope,
	paragraph: string,
	titles: GuestTitle[],
	options: { only: boolean; url: string },
) {
	const shown = titles.slice(0, 3)
	return panel(
		text("## " + escape(trope.label.replace(/'/g, "’")) + "\n-# Random trope"),
		text(paragraph.slice(0, 1500)),
		shown.length ? separator() : null,
		shown.length
			? text(
					"**Defining titles**\n" +
						shown.map((t) => "- [" + named(t) + "](" + titlePageUrl(t) + ")").join("\n"),
				)
			: null,
		row(
			randomButton(randomId("trope", trope.id), options.only),
			linkButton("Open trope", options.url),
		),
	)
}

/** C: a well-scored title few people have rated, on the chosen services. */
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
		text("## Under the radar\n-# " + options.where),
		side(
			title,
			"### " +
				named(title) +
				"\n" +
				scoreLine(title.goodwatch_score, options.emojis) +
				(options.ratings ? "\n" + options.ratings.toLocaleString("en-US") + " ratings" : ""),
		),
		row(
			randomButton(randomId("gem", title.id, options.service), options.only),
			...serviceButtons(title, options.country, options.emojis),
			openButton(title),
		),
	)
}

/** E: Random next spins the member's own Wishlist among titles on their services. */
export function randomNextCard(
	title: GuestTitle,
	options: { country: string; only: boolean; emojis: EmojiIds },
) {
	return panel(
		text("## Random next\n-# From your Wishlist, on your services"),
		backdropHero(title),
		side(title, "### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis)),
		row(
			randomButton(randomId("next", title.id), options.only),
			...serviceButtons(title, options.country, options.emojis),
			openButton(title),
		),
	)
}

/** F: one textless frame. The title only appears after Reveal, and never in the picture's description. */
export function frameCard(
	title: GuestTitle,
	image: string,
	options: { revealed: boolean; only: boolean; emojis: EmojiIds },
) {
	return panel(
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
		text(
			options.revealed
				? "### " + named(title) + "\n" + scoreLine(title.goodwatch_score, options.emojis)
				: "One frame. What’s your guess?",
		),
		row(
			options.revealed
				? openButton(title)
				: { type: 2, style: 2, label: "Reveal title", custom_id: revealId(title.id, image) },
			randomButton(randomId("frame", title.id), options.only),
		),
	)
}

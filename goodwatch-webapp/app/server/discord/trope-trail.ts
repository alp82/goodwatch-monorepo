// The Trope trail: an endless private chain, title → its tropes → titles with one of them → that title's tropes …
// The whole chain lives in the buttons' custom IDs as short codes, so no store is needed. When a chain outgrows
// Discord's 100 characters, its oldest title and trope drop off; Back still walks every step that is left.
// Spec: docs/implementation/discord-bot/README.md (H · Trope trail). Pure.
import { TROPES, type Trope } from "../../domain/tropes/catalog.ts"
import { mayLead } from "../../domain/tropes/sensitive.ts"
import { sentencesOf } from "../../domain/tropes/opening.ts"
import {
	AMBER,
	container,
	displayText,
	headingLines,
	message,
	posterGallery,
	rankedLine,
	scoreLine,
	separator,
	type Component,
	type EmojiIds,
	type GuestTitle,
} from "./cards.ts"
import { CHAIN_STATE, detailId, formatListRef, parseListRef, type ListRef } from "./custom-id.ts"

/** Tropes the trail may show: every catalog trope except endings, ending-like karma, and sensitive or crude ones. */
export const TRAIL_TROPES: readonly Trope[] = TROPES.filter(
	(t) => t.group !== "endings" && !t.spoilersOff && mayLead(t),
)
	.slice()
	.sort((a, b) => a.label.localeCompare(b.label))

/** A trope's code: "t" and four base-36 characters of its page name's FNV-1a hash (stable when the catalog moves). */
export function tropeCode(id: string) {
	let hash = 0x811c9dc5
	for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0
	return "t" + (hash % 36 ** 4).toString(36).padStart(4, "0")
}
const BY_CODE = new Map(TRAIL_TROPES.map((t) => [tropeCode(t.id), t]))
export const tropeOfCode = (code: string) => BY_CODE.get(code)

/** "movie:603" is "mgr", "show:1399" is "s12v". */
export const titleCode = (id: string) =>
	(id.startsWith("movie:") ? "m" : "s") + Number(id.split(":")[1]).toString(36)
export function titleOfCode(code: string) {
	const m = /^([ms])([0-9a-z]{1,7})$/.exec(code)
	const n = m ? parseInt(m[2], 36) : 0
	return m && n >= 1 && n <= 9_999_999_999 ? (m[1] === "m" ? "movie:" : "show:") + n : null
}

export type Step = { kind: "title"; id: string } | { kind: "trope"; trope: Trope }
export interface Trail {
	/** Starts with a title and alternates. */
	steps: Step[]
	country?: string
	/** The list the first title was opened from, kept while it fits. */
	back?: ListRef
}

const codeOf = (s: Step) => (s.kind === "title" ? titleCode(s.id) : tropeCode(s.trope.id))
/** Room for the state in both gw1:trail:<state> and gw1:back:k:<state>. */
const STATE_MAX = 88

/** The trail's state for a custom ID, dropping the list it started from and then the oldest steps to fit. */
export function trailState(trail: Trail, max = STATE_MAX): string {
	let steps = trail.steps
	const country = trail.country ? ":c" + trail.country : ""
	for (;;) {
		const path = steps.map(codeOf).join(".")
		const back =
			trail.back && steps === trail.steps && trail.back.kind !== "chain"
				? ":" + formatListRef(trail.back)
				: ""
		if ((path + country + back).length <= max) return path + country + back
		if ((path + country).length <= max || steps.length <= 1) return path + country
		// Drop a title and its trope together, so the chain still starts with a title.
		steps = steps.slice(2)
	}
}
export const trailId = (trail: Trail) => "gw1:trail:" + trailState(trail)

export function parseTrailState(state: string): Trail | null {
	if (state.length > STATE_MAX + 2 || !CHAIN_STATE.test(state)) return null
	const [path, ...rest] = state.split(":")
	let country: string | undefined
	if (rest[0]?.startsWith("c") && /^c[A-Z]{2}$/.test(rest[0])) country = rest.shift()!.slice(1)
	let back: ListRef | undefined
	if (rest.length) {
		const ref = parseListRef(rest.join(":"))
		if (!ref || ref.kind === "chain" || ref.kind === "trail") return null
		back = ref
	}
	const steps: Step[] = []
	for (const [i, code] of path.split(".").entries()) {
		if (i % 2 === 0) {
			const id = titleOfCode(code)
			if (!id) return null
			steps.push({ kind: "title", id })
		} else {
			const trope = tropeOfCode(code)
			if (!trope) return null
			steps.push({ kind: "trope", trope })
		}
	}
	return { steps, country, back }
}
export function parseTrailId(customId: string) {
	return customId.startsWith("gw1:trail:") && customId.length <= 100
		? parseTrailState(customId.slice(10))
		: null
}

/** One step further: a trope code after a title, a title code after a trope. */
export function extend(trail: Trail, value: string | undefined): Trail | null {
	if (value === undefined) return trail
	const last = trail.steps.at(-1)
	if (last?.kind === "title") {
		const trope = tropeOfCode(value)
		return trope ? { ...trail, steps: [...trail.steps, { kind: "trope", trope }] } : null
	}
	const id = titleOfCode(value)
	return id ? { ...trail, steps: [...trail.steps, { kind: "title", id }] } : null
}

/** Back: the previous step, or the first title's card. */
function backId(trail: Trail) {
	if (trail.steps.length > 1) return trailId({ ...trail, steps: trail.steps.slice(0, -1) })
	const first = trail.steps[0] as { id: string }
	return detailId("title", first.id, 0, undefined, trail.back, trail.country)
}

/** The title's card, whose Back returns to this step: the state shrinks to fit the card's own custom IDs. */
export function openId(trail: Trail, id: string) {
	const base = detailId("title", id, 0, undefined, undefined, trail.country)
	return detailId(
		"title",
		id,
		0,
		undefined,
		{ kind: "chain", state: trailState(trail, 100 - base.length - 3) },
		trail.country,
	)
}

/** A paragraph cut at a sentence end within `max` characters (a word end when its first sentence is longer). */
export function clip(paragraph: string, max: number) {
	const text = paragraph.trim().replace(/[^\S\n]+/g, " ")
	if (text.length <= max) return text
	let end = 0
	for (const sentence of sentencesOf(text)) {
		const next = text.indexOf(sentence, end) + sentence.length
		if (next > max) break
		end = next
	}
	return text.slice(0, end) || text.slice(0, max - 1).replace(/\s+\S*$/, "") + "…"
}

const text = (content: string): Component => ({ type: 10, content })
const button = (label: string, custom_id: string): Component => ({
	type: 2,
	style: 2,
	label,
	custom_id,
})
const row = (...components: Component[]): Component => ({ type: 1, components })
type Option = { label: string; value: string; description?: string }
const menu = (placeholder: string, custom_id: string, options: Option[]) =>
	row({ type: 3, placeholder, custom_id, options })
const escape = (value: string) => displayText(value).replace(/([*_~`|>#-])/g, "\\$1")

/** How many tropes a title step describes; its menu offers all of them (25 at most). */
export const TROPES_SHOWN = 5
const PARAGRAPH = 520

function description(trope: Trope, intro?: string) {
	const copy = clip(intro?.trim() || trope.line, PARAGRAPH)
	return text("## " + escape(trope.label) + "\n" + headingLines(copy, PARAGRAPH + 4))
}

/** How many titles a trope step shows and offers. */
export const TITLES_SHOWN = 6

/**
 * A title's step: its tropes, each with the first paragraph of our intro (or its one-liner), and a menu to follow
 * one. The trope the trail arrived through comes last.
 */
export function titleStep(
	trail: Trail,
	title: GuestTitle,
	intros: ReadonlyMap<string, string>,
	emojis: EmojiIds = {},
): ReturnType<typeof message> {
	const arrived = trail.steps.at(-2)
	const through = arrived?.kind === "trope" ? arrived.trope : undefined
	const tags = (title.tags ?? []).filter((t) => TRAIL_TROPES.some((x) => x.id === t.id))
	const tropes = [
		...tags.filter((t) => t.id !== through?.id),
		...tags.filter((t) => t.id === through?.id),
	]
	const here = trailId(trail)
	const name = escape(title.name).slice(0, 200) + (title.year ? ` (${title.year})` : "")
	const heading =
		"## Trope trail\n### " +
		name +
		"\n" +
		scoreLine(title.goodwatch_score, emojis) +
		"\n-# " +
		(through
			? "Found through " + through.label + ". Pick a trope to keep going."
			: tropes.length
				? "Pick a trope to see other titles with it."
				: "No tropes to follow yet.")
	const header: Component = title.poster_url
		? {
				type: 9,
				components: [text(heading)],
				accessory: {
					type: 11,
					media: { url: title.poster_url },
					description: displayText(title.name).slice(0, 200),
				},
			}
		: text(heading)
	const described = tropes.slice(0, TROPES_SHOWN)
	return message([
		container(
			[
				header,
				described.length ? separator() : null,
				...described.map((t) => description(t, intros.get(t.id))),
				tropes.length
					? menu(
							"Follow a trope",
							here,
							tropes.slice(0, 25).map((t) => ({
								label: t.label.slice(0, 100),
								description: t.line.slice(0, 100),
								value: tropeCode(t.id),
							})),
						)
					: null,
				row(button("Back", backId(trail)), button("Open title", openId(trail, title.id))),
			],
			AMBER,
		),
	])
}

/** A trope's step: the first paragraph of its intro and titles with it that the trail hasn't visited, to continue. */
export function tropeStep(
	trail: Trail,
	trope: Trope,
	candidates: GuestTitle[],
	intro: string | undefined,
	emojis: EmojiIds,
): ReturnType<typeof message> {
	const visited = new Set(trail.steps.flatMap((s) => (s.kind === "title" ? [s.id] : [])))
	const seen = new Set<string>()
	const titles = candidates
		.filter((t) => {
			if (visited.has(t.id) || seen.has(t.id) || !t.tags?.some((x) => x.id === trope.id))
				return false
			seen.add(t.id)
			return true
		})
		.slice(0, TITLES_SHOWN)
	return message([
		container(
			[
				description(trope, intro),
				separator(),
				text("### Titles " + escape(trope.say)),
				posterGallery(titles),
				text(
					titles.length
						? titles.map((t, i) => rankedLine(t, i + 1, emojis)).join("\n")
						: "No other titles with this trope yet.",
				),
				titles.length
					? menu(
							"Continue the trail with a title",
							trailId(trail),
							titles.map((t) => ({
								label: (displayText(t.name) + (t.year ? ` (${t.year})` : "")).slice(0, 100),
								value: titleCode(t.id),
							})),
						)
					: null,
				row(button("Back", backId(trail))),
			],
			AMBER,
		),
	])
}

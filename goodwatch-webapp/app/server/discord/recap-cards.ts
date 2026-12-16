// /recap: private teaser card for a member's completed year on GoodWatch, plus two-step Share to channel.
// Spec: docs/implementation/discord-bot/README.md (F · /recap, owner pick Q232: Year in Numbers teaser OG card).
// Pure: never freezes a recap, never reveals the hidden #1 title in image URL, alt text or embed copy, and keeps
// teaser art and unfurls out of the public channel share.
import { canSee, PROFILE_PARTS, type ProfileVisibility } from "../../domain/profile.ts"
import { FIRST_RECAP_YEAR, type RecapData, recapFor, recapReadable } from "../recap/model.ts"
import { hasRecapTeaser } from "../../ui/og-image/recap-teaser-model.ts"
import { ogImageUrl } from "../../utils/og-image-url.ts"
import {
	AMBER,
	QUIET_GREY,
	container,
	displayText,
	message,
	separator,
	textCard,
	type Component,
} from "./cards.ts"
import { noProfileCard } from "./profile-cards.ts"

export interface RecapCommandData {
	user: string
	handle: string | null
	visibility: ProfileVisibility
	/** Someone on either side of one of the member's blocks is in this server, or the audience can't be verified. */
	blocked: boolean
	year: number
	/** The frozen recap stored on first web open, or null if the member hasn't opened it on GoodWatch yet. */
	saved: RecapData | null
}

export const RECAP_CANCEL = "gw1:recap-cancel"
export const recapPreviewId = (year: number) => `gw1:recap-preview:${year}`
export const recapPostId = (year: number) => `gw1:recap-post:${year}`

export type RecapAction =
	| { kind: "preview"; year: number }
	| { kind: "post"; year: number }
	| { kind: "cancel" }

export function parseRecapAction(id: string): RecapAction | null {
	if (id === RECAP_CANCEL) return { kind: "cancel" }
	const m = /^gw1:recap-(preview|post):(\d{4})$/.exec(id)
	if (!m) return null
	const year = Number(m[2])
	if (!Number.isInteger(year) || year < FIRST_RECAP_YEAR) return null
	return { kind: m[1] as "preview" | "post", year }
}

/** The latest completed recap year as of `now` (UTC), or null before January 1, 2027 UTC. */
export function latestCompletedRecapYear(now = Date.now()): number | null {
	const completed = new Date(now).getUTCFullYear() - 1
	return completed >= FIRST_RECAP_YEAR ? completed : null
}

const ORIGIN = "https://goodwatch.app"
const text = (content: string): Component => ({ type: 10, content })
const linkButton = (label: string, url: string): Component => ({
	type: 2,
	style: 5,
	label,
	url,
})
const actionButton = (label: string, custom_id: string, style = 2): Component => ({
	type: 2,
	style,
	label,
	custom_id,
})
const row = (...components: Component[]): Component => ({ type: 1, components })

/** The recap page URL on GoodWatch. */
export function recapPageUrl(handle: string, year: number, origin = ORIGIN) {
	return `${origin}/u/${handle}/recap/${year}`
}

/**
 * The Year-in-Numbers teaser OG image URL. Carries a per-minute + guest-visibility query token so Discord's media
 * proxy refetches when profile visibility changes; the OG route ignores query params and rechecks visibility itself.
 */
export function recapTeaserImage(
	handle: string,
	year: number,
	visibility: ProfileVisibility,
	now = Date.now(),
) {
	const seen = PROFILE_PARTS.map((part) => (canSee(visibility, part, "guest") ? 1 : 0)).join("")
	return `${ogImageUrl(`${ORIGIN}/u/${handle}/recap/${year}/teaser`)}&v=${Math.floor(now / 60_000).toString(36)}-${parseInt(seen, 2).toString(36)}`
}

/** Private hint for guests / unlinked Discord users: link GoodWatch or sign in on the web to open their recap. */
export function recapGuestCard(origin = ORIGIN) {
	return message([
		container(
			[
				text(
					"### Open your GoodWatch year recap\nLink your GoodWatch account to preview and share your recap in Discord, or sign in on GoodWatch to open yours on the web.",
				),
				row(
					linkButton("Link GoodWatch", new URL("/discord/link", origin).href),
					linkButton("Sign in on GoodWatch", new URL("/sign-in", origin).href),
				),
			],
			AMBER,
		),
	])
}

/** Private notice before January 1, 2027 UTC when the first completed year opens. */
export function recapClosedCard() {
	return message([
		container(
			[
				text(
					`### Your ${FIRST_RECAP_YEAR} recap opens on January 1, ${FIRST_RECAP_YEAR + 1}\nGoodWatch counts your full ${FIRST_RECAP_YEAR} once the year ends (UTC). Run /recap again on or after January 1, ${FIRST_RECAP_YEAR + 1}.`,
				),
			],
			QUIET_GREY,
		),
	])
}

function guestStory(data: RecapCommandData) {
	if (!data.saved || !data.saved.scored) return null
	const view = recapFor(data.saved, {
		viewer: "guest",
		visibility: data.visibility,
		twinVisible: false,
	})
	return view?.cards.length ? view : null
}

/** Private refusal when a recap cannot be shared in this channel, or null when eligible. */
export function recapShareRefusal(data: RecapCommandData, origin = ORIGIN) {
	if (!data.handle) return noProfileCard(origin)
	if (!data.saved)
		return textCard(
			`Open your ${data.year} recap on GoodWatch first so it is saved, then run /recap again to share it.`,
		)
	if (!data.saved.scored)
		return textCard(
			`You scored no titles in ${data.year} on GoodWatch, so there is nothing to share.`,
		)
	if (!recapReadable("guest", data.visibility) || data.blocked || !guestStory(data))
		return textCard(`Your ${data.year} recap can’t be shared here.`)
	return null
}

/**
 * The private /recap card for a linked member after opening day.
 * Shows the Year-in-Numbers teaser OG image only when the saved recap is public (not opted out) and non-empty.
 */
export function recapReply(
	data: RecapCommandData,
	options: { now?: number; origin?: string } = {},
) {
	const origin = options.origin ?? ORIGIN
	if (!data.handle) return noProfileCard(origin)
	const url = recapPageUrl(data.handle, data.year, origin)

	// Not frozen yet: first web open saves the story; Discord never freezes it.
	if (!data.saved) {
		return message([
			container(
				[
					text(
						`## Your ${data.year} on GoodWatch\nYour ${data.year} story is ready to open. Your first visit on GoodWatch saves it — run /recap again after opening to preview or share.`,
					),
					row(linkButton("Open my recap", url)),
				],
				AMBER,
			),
		])
	}

	if (!data.saved.scored) {
		return message([
			container(
				[
					text(
						`### Nothing to tell for ${data.year}\nYou scored no titles in ${data.year} on GoodWatch.`,
					),
				],
				QUIET_GREY,
			),
		])
	}

	const isPublic = recapReadable("guest", data.visibility)
	const shareableStory = guestStory(data)
	const showTeaser = isPublic && Boolean(shareableStory) && hasRecapTeaser(data.saved)
	const canShare = isPublic && !data.blocked && Boolean(shareableStory)
	const buttons: Component[] = [linkButton("Open my recap", url)]
	if (canShare) buttons.push(actionButton("Share to channel", recapPreviewId(data.year), 1))

	return message([
		container(
			[
				showTeaser
					? {
							type: 12,
							items: [
								{
									media: {
										url: recapTeaserImage(data.handle, data.year, data.visibility, options.now),
									},
									description: `@${data.handle}'s ${data.year} recap teaser on GoodWatch`,
								},
							],
						}
					: null,
				text(
					`## Your ${data.year} on GoodWatch\n${
						isPublic
							? "Your story is ready. Friends can only see the parts of your profile shared with everyone."
							: "Your story is ready on GoodWatch. Your profile is private, so no teaser picture or channel share is shown here."
					}`,
				),
				row(...buttons),
			],
			AMBER,
		),
	])
}

function publicRecapBody(handle: string, year: number, origin = ORIGIN): Component[] {
	const whose = displayText(handle) === handle ? `@${handle}’s` : "A member’s"
	return [
		text(`## ${whose} ${year} on GoodWatch\nExplore the year in movies and shows.`),
		row(linkButton("View recap", recapPageUrl(handle, year, origin))),
	]
}

/** Private confirmation preview before posting the neutral recap link to the channel. */
export function recapSharePreview(data: RecapCommandData, origin = ORIGIN) {
	return message([
		container(
			[
				...publicRecapBody(data.handle!, data.year, origin),
				separator(),
				text("-# Share this link with everyone in this channel?"),
				row(
					actionButton("Confirm share", recapPostId(data.year), 1),
					actionButton("Cancel", RECAP_CANCEL, 2),
				),
			],
			AMBER,
		),
	])
}

/** The public channel message: neutral title and link button only, no teaser image, no text URL unfurl. */
export function recapSharePost(data: RecapCommandData, origin = ORIGIN) {
	return message([container(publicRecapBody(data.handle!, data.year, origin), AMBER)], false)
}

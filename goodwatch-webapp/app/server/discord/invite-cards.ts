// "How similar is our taste?": the taste invitation from a private /profile preview. The member sees up to three
// variations (contrasting pairs of their own taste groups), picks one, and only that one is posted to the channel.
// Spec: docs/implementation/discord-bot/README.md (A · Taste invitation, variant B "Contrasts"). Pure.
import { canSee, PROFILE_PARTS, type ProfileVisibility } from "../../domain/profile.ts"
import { inviteQuestion, inviteVisible, parsePairCode } from "../../domain/taste-invite.ts"
import { ogImageUrl } from "../../utils/og-image-url.ts"
import {
	AMBER,
	container,
	displayText,
	message,
	separator,
	textCard,
	type Component,
} from "./cards.ts"
import { hiddenPartCard, noProfileCard } from "./profile-cards.ts"

export interface InviteVariant {
	/** The two groups as an address segment, "2-4". */
	code: string
	names: [string, string]
}
export interface InviteData {
	user: string
	handle: string | null
	visibility: ProfileVisibility
	/** Someone on either side of one of the member's blocks is here, or the audience can't be checked. */
	blocked: boolean
	/** The invitation deck has five scored titles to offer. */
	playable: boolean
	/** Up to three contrasting pairs; empty when no pair can be drawn (plain copy instead). */
	variants: InviteVariant[]
	/** The member's top genres, as everyone sees them on Taste. */
	genres: string[]
}

export const INVITE_OPEN = "gw1:invite"
export const INVITE_CANCEL = "gw1:invite-cancel"
/** "plain" posts the invitation without a picture. */
export const invitePostId = (code: string) => "gw1:invite-post:" + code
export function parseInvitePost(id: string) {
	const m = /^gw1:invite-post:(plain|[1-8]-[1-8])$/.exec(id)
	return m && (m[1] === "plain" || parsePairCode(m[1])) ? m[1] : null
}

const ORIGIN = "https://goodwatch.app"
const text = (content: string): Component => ({ type: 10, content })
const button = (label: string, custom_id: string, style = 2): Component => ({
	type: 2,
	style,
	label,
	custom_id,
})
const row = (...components: Component[]): Component => ({ type: 1, components })
const escape = (value: string) => displayText(value).replace(/([\\*_~`|>#[\]])/g, "\\$1")

/** A private answer when the invitation can't be posted here, or null when it can. */
export function inviteRefusal(data: InviteData, origin = ORIGIN) {
	if (!data.handle) return noProfileCard(origin)
	if (!canSee(data.visibility, "taste", "guest"))
		return hiddenPartCard("taste", data.visibility.taste === "members" ? "members" : "me", origin)
	if (!inviteVisible(data.visibility, data.blocked))
		return textCard("Your taste invitation can’t be posted here.")
	if (!data.playable)
		return textCard(
			"Score at least five titles on GoodWatch first, so others have titles to compare with yours.",
		)
	return null
}

/**
 * The picture's address. It changes every minute and with who sees which part, so Discord's media proxy fetches it
 * again instead of showing an older picture; the card route ignores the query.
 */
export function inviteImage(
	handle: string,
	code: string,
	visibility: ProfileVisibility,
	now: number,
) {
	const seen = PROFILE_PARTS.map((part) => (canSee(visibility, part, "guest") ? 1 : 0)).join("")
	return `${ogImageUrl(`${ORIGIN}/u/${handle}/stats/sides/${code}`)}&v=${Math.floor(now / 60_000).toString(36)}-${parseInt(seen, 2).toString(36)}`
}

const pairLine = (v: InviteVariant) => `**${escape(v.names[0])}** & **${escape(v.names[1])}**`
const gallery = (data: InviteData, v: InviteVariant, now: number): Component => ({
	type: 12,
	items: [
		{
			media: { url: inviteImage(data.handle!, v.code, data.visibility, now) },
			description: `${displayText(v.names[0])} and ${displayText(v.names[1])}`.slice(0, 1024),
		},
	],
})

/** Up to three variations, each with its own Post button directly under its picture. Private. */
export function invitePreview(data: InviteData, now = Date.now()) {
	const options = data.variants.slice(0, 3)
	return message([
		container(
			[
				text(
					"## " +
						inviteQuestion +
						"\n-# " +
						(options.length > 1
							? "Pick the picture to post in this channel. Only you can see these."
							: "Post this invitation in the channel? Only you can see this."),
				),
				...(options.length
					? options.flatMap((v, i) => [
							separator(),
							text(`### ${i + 1}  ·  ${pairLine(v)}`),
							gallery(data, v, now),
							row(
								button(
									options.length > 1 ? `Post ${i + 1}` : "Post to channel",
									invitePostId(v.code),
									1,
								),
							),
						])
					: [
							separator(),
							text("Your taste groups have no pictures yet, so the invitation is posted as text."),
							row(button("Post to channel", invitePostId("plain"), 1)),
						]),
				separator(),
				row(button("Cancel", INVITE_CANCEL)),
			],
			AMBER,
		),
	])
}

/** The public copy. The Start taste match link opens the web invitation, with no Discord link needed. */
export function invitePost(data: InviteData, code: string, now = Date.now(), origin = ORIGIN) {
	const handle = data.handle!
	const variant = data.variants.find((v) => v.code === code)
	// A handle Discord copy can't show intact gets a neutral label.
	const whose = displayText(handle) === handle ? `@${handle}’s taste groups` : "Their taste groups"
	return message(
		[
			container(
				[
					text("## " + inviteQuestion + "\n-# " + whose),
					variant ? gallery(data, variant, now) : null,
					// The pair and the genres each get their own line, so a phone never runs one into the other.
					variant || data.genres.length
						? text(
								[
									variant ? pairLine(variant) : null,
									data.genres.length ? "Genres · " + data.genres.map(escape).join(" · ") : null,
								]
									.filter(Boolean)
									.map((line) => "-# " + line)
									.join("\n"),
							)
						: null,
					text(
						"Choose from four titles at a time. See your match after five scores and keep going.",
					),
					row({
						type: 2,
						style: 5,
						label: "Start taste match",
						url: `${origin}/u/${handle}/taste/invite`,
					}),
				],
				AMBER,
			),
		],
		false,
	)
}

import { listShareId } from "./share-ids.ts"
import { episodeCode } from "../../domain/episode-label.ts"
import {
	type GuestTitle,
	type MemberMarks,
	type EmojiIds,
	container,
	titleHero,
	whereToWatch,
	watchProviders,
	streamLinks,
	titleButtons,
	shareButton,
	memberBlock,
	memberButtons,
	message,
	scoreAccent,
	titleSelect,
	displayText,
	countryName,
	posterRow,
	AMBER,
} from "./cards.ts"

/** Wide backdrop, with a small invitation to link beneath a guest's pick. */
export function watchCard(
	title: GuestTitle,
	country: string,
	options: {
		another: string
		origin: string
		member?: MemberMarks
		emojis?: EmojiIds
		episode?: { code: string; name: string | null } | null
	},
) {
	const buttons = titleButtons(title, false, undefined, country).components!.filter(
		(b) => b.label !== "Similar",
	)
	buttons.unshift({
		type: 2,
		style: 1,
		label: "Another",
		custom_id: options.another,
	})
	return message([
		container(
			[
				...titleHero(title, options.emojis, { eyebrow: "Your next pick" }),
				options.episode
					? {
							type: 10,
							content: displayText(
								`${options.episode.code}${options.episode.name ? ` · ${options.episode.name}` : ""}`,
							)
								.replace(/@/g, "＠")
								.slice(0, 300),
						}
					: null,
				...streamLinks(title, country, {
					emojis: options.emojis,
				}),
				{ type: 1, components: buttons },
				options.member === undefined
					? {
							type: 1,
							components: [
								{
									type: 2,
									style: 5,
									label: "Link GoodWatch for picks that fit your taste",
									url: new URL("/discord/link", options.origin).href,
								},
							],
						}
					: null,
			],
			title.backdrop_url ? undefined : scoreAccent(title.goodwatch_score),
		),
		...(options.member !== undefined
			? [memberBlock(title, options.member, memberButtons(title, options.member))]
			: []),
	])
}
export interface NextEpisode {
	displaySeason?: number
	displayNumber?: number
	season: number
	number: number
	name: string | null
}
/** With saved services, a show checked and found on none of them; unknown availability isn't this. */
const notOnServices = (title: GuestTitle, allServices: boolean) =>
	!allServices &&
	title.availability?.state === "no_match" &&
	!watchProviders(title.availability.offers).length

/**
 * The member's next episodes: each show with its poster, GoodWatch score, the episode, and where to watch it. The
 * channel copy (`share`) keeps the posters, scores and episodes and shows every service instead of the member's.
 */
export function nextCard(
	rows: { title: GuestTitle; episode?: NextEpisode | null }[],
	country: string,
	allServices: boolean,
	emojis: EmojiIds = {},
	share = false,
) {
	// Each entry costs three components (section, text, poster). Eight entries leave space for the heading and menu.
	const shown = rows.slice(0, 8)
	const clean = (value: string, max: number) =>
		displayText(value)
			.replace(/@/g, "＠")
			.replace(/[\\*_~`|>#[\]]/g, "\\$&")
			.slice(0, max)
	return message(
		[
			container(
				[
					{
						type: 10,
						content: share
							? "## Shows to watch\n-# " + countryName(country).replace(/^the /, "")
							: "## Watch next",
					},
					...shown.map(({ title, episode }) =>
						posterRow(title, emojis, {
							// Eight rows with long names, episodes and logos stay within Discord's 4000 characters.
							nameLimit: 100,
							services: share,
							lines: [
								episode
									? `${episodeCode(episode)}${episode.name ? ` · ${clean(episode.name, 80)}` : ""}`
									: null,
								share
									? null
									: notOnServices(title, allServices)
										? `-# Not on your services in ${countryName(country)}`
										: whereToWatch(title, country, { allServices, emojis, providerTextLimit: 160 }),
							],
						}),
					),
					// A title opened from here offers Back to this list.
					...titleSelect(
						shown.map((r) => r.title),
						share,
						emojis,
						share ? undefined : { kind: "next" },
					),
					shown.length && !share
						? {
								type: 1,
								components: [
									shareButton(
										listShareId(
											"next",
											country,
											shown.map((r) => r.title),
										),
									),
								],
							}
						: null,
					!shown.length
						? {
								type: 10,
								content: "No next episodes right now. Add shows on GoodWatch to start watching.",
							}
						: null,
				],
				AMBER,
			),
		],
		!share,
	)
}

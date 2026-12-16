import { MOODS } from "../../domain/moods.ts"
import { themeChoices, styleChoices, releasedChoices } from "./filter-options.ts"
import { profileCardChoices } from "./profile-cards.ts"
type Choice = { name: string; value: string }
/** Registration is static and can run offline under plain Node. */
export function defineCommands() {
	const option = (name: string, description: string, choices: Choice[]) => ({
		name,
		description,
		type: 3,
		choices: choices.slice(0, 25).map((choice) => ({
			name: choice.name.slice(0, 100),
			value: choice.value.slice(0, 100),
		})),
	})
	const moodChoices = MOODS.map((mood) => ({
		name: mood.name,
		value: mood.key,
	}))
	const title = {
		name: "title",
		description: "Movie or TV show title",
		type: 3,
		required: true,
		autocomplete: true,
	}
	const discovery = [
		...["rate", "seen"].map((name) => ({
			name,
			description: {
				rate: "Rate a title",
				seen: "Log a watch today",
			}[name]!,
			options: [
				title,
				...(name === "rate"
					? [
							{
								name: "score",
								description: "Your score from 1 to 10",
								type: 4,
								required: true,
								min_value: 1,
								max_value: 10,
							},
						]
					: []),
			],
		})),
		{
			name: "setup",
			description: "Set this server's country, services and monthly leaderboard",
			default_member_permissions: "32",
			options: [
				{
					name: "country",
					description: "Server country",
					type: 3,
					autocomplete: true,
				},
				{
					name: "service",
					description: "Add a streaming service",
					type: 3,
					autocomplete: true,
				},
				option("leaderboard", "Monthly public leaderboard for linked server members", [
					{ name: "Post in this channel", value: "here" },
					{ name: "Turn off", value: "off" },
				]),
			],
		},
		{
			name: "search",
			description: "Search movies and TV shows on GoodWatch",
			options: [
				{
					...title,
					name: "query",
					description: "A title, a person, or a mood like dark vibes",
				},
			],
		},
		{
			name: "similar",
			description: "Find titles similar to a movie or TV show",
			options: [title],
		},
		{
			name: "person",
			description: "Find a person and their known-for titles",
			options: [
				{
					name: "name",
					description: "Person's name",
					type: 3,
					required: true,
					autocomplete: true,
				},
			],
		},
		{
			name: "discover",
			description: "Discover movies and TV shows",
			options: [
				option("type", "Movie, show, or any", [
					{ name: "Movies", value: "movie" },
					{ name: "Shows", value: "show" },
					{ name: "Movies and shows", value: "any" },
				]),
				option("mood", "Kind of evening", moodChoices),
				option("theme", "What the story is about", themeChoices),
				option("style", "How the story is told", styleChoices),
				option("released", "Release period", releasedChoices),
				option(
					"score",
					"Minimum GoodWatch score",
					[60, 70, 80].map((score) => ({
						name: `${score}+`,
						value: String(score),
					})),
				),
				option("anime", "Anime preference", [
					{ name: "Include", value: "any" },
					{ name: "Only anime", value: "only" },
					{ name: "No anime", value: "none" },
				]),
				option("length", "Movie or usual episode length", [
					{ name: "Under 100 min", value: "short" },
					{ name: "Under 2 hours", value: "medium" },
					{ name: "Long (2 hours or more)", value: "long" },
				]),
				{ name: "genre", description: "Genre", type: 3, autocomplete: true },
				{
					name: "service",
					description: "Streaming service in your country",
					type: 3,
					autocomplete: true,
				},
				option("sort", "Result order", [
					{ name: "For you", value: "for_you" },
					{ name: "Popular", value: "popularity" },
					{ name: "Newest", value: "newest" },
					{ name: "Best score", value: "score" },
					{ name: "Best match", value: "match" },
				]),
			],
		},
		{
			name: "together",
			description: "Choose what to watch together with private votes",
			options: [
				option("type", "Movie, show, or any", [
					{ name: "Movies", value: "movie" },
					{ name: "Shows", value: "show" },
					{ name: "Movies and shows", value: "any" },
				]),
				option("mood", "Kind of evening", moodChoices),
				option("theme", "What the story is about", themeChoices),
			],
		},
		{
			name: "hot",
			description: "Titles hot on socials right now",
			options: [],
		},
		{ name: "link", description: "Link your GoodWatch account", options: [] },
		{
			name: "unlink",
			description: "Unlink your GoodWatch account",
			options: [],
		},
	]
	const discover = discovery.find((command) => command.name === "discover")!
	return [
		...discovery,
		{
			name: "new",
			description: "Best new arrivals on a streaming service",
			options: [
				{
					name: "service",
					description: "Streaming service in your country",
					type: 3,
					required: true,
					autocomplete: true,
				},
			],
		},
		{
			name: "arrivals",
			description: "New arrivals from your Wishlist on your saved services",
			options: [],
		},
		{
			name: "twins",
			description: "A favorite from one of your Taste twins that you haven't scored yet",
			options: [],
		},
		{
			name: "watch",
			description: "Get a pick to watch",
			options: discover.options.slice(0, 2),
		},
		{ name: "next", description: "Next episodes from Watch next", options: [] },
		{ name: "recap", description: "Open and share your GoodWatch year recap", options: [] },
		{ name: "badges", description: "Share your latest public GoodWatch badge", options: [] },
		{
			name: "profile",
			description: "Share your GoodWatch profile",
			options: [option("card", "Which part of your profile", profileCardChoices())],
		},
		{
			name: "random",
			description: "A random draw, just for you",
			options: [
				["title", "A title you could like"],
				["trope", "A trope and the titles that define it"],
				["gem", "A hidden gem on a streaming service"],
				["next", "Spin your Wishlist for what to watch next"],
				// ["frame", "Name the movie from a single frame"] returns with real stills (owner Q247).
			].map(([name, description]) => ({
				name,
				description,
				type: 1,
				options:
					name === "gem"
						? [
								{
									name: "service",
									description: "Streaming service in your country",
									type: 3,
									autocomplete: true,
								},
							]
						: [],
			})),
		},
	].map((command) => ({
		...command,
		type: 1,
		integration_types: ["setup", "together"].includes(command.name) ? [0] : [0, 1],
		contexts: ["setup", "together"].includes(command.name) ? [0] : [0, 1, 2],
	}))
}
export const commands = defineCommands()

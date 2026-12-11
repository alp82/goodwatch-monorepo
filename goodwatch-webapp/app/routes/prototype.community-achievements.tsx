// PROTOTYPE - throwaway (2026-12-11, round 2). Badges (no levels), the earned moment, the yearly recap as story cards
// and leaderboards with a date range (community brief Q14), behind one switcher, each with 0, 1, 3 or 30 people you
// follow.
//   /prototype/community-achievements?v=shelf|shelf-titles|moment|recap|boards-discovery|boards-shows|boards-voice|challenges&people=0|1|3|30
// Real catalog titles, invented members and numbers; nothing is read from or written to a database.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { PEOPLE, type People } from "~/prototype/community-achievements/data"
import { Switcher } from "~/prototype/community-achievements/Switcher"
import Boards from "~/prototype/community-achievements/variants/Boards"
import Challenges from "~/prototype/community-achievements/variants/Challenges"
import Moment from "~/prototype/community-achievements/variants/Moment"
import Recap from "~/prototype/community-achievements/variants/Recap"
import Shelf, { ShelfTitles } from "~/prototype/community-achievements/variants/Shelf"

export const meta: MetaFunction = () => [
	{ title: "Achievements and recap prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS = {
	shelf: "Badges: calm marks",
	"shelf-titles": "Badges: earned with titles",
	moment: "The moment you earn one",
	recap: "Year recap: story cards",
	"boards-discovery": "Leaderboards: Discovery",
	"boards-shows": "Leaderboards: Shows",
	"boards-voice": "Leaderboards: Words and taste",
	challenges: "Challenges (sketch)",
}
type Key = keyof typeof VARIANTS

const AMBER =
	"Amber only marks a badge step reached this week; press Got it and it turns quiet like the rest."
const BOARDS = [
	"Pick the range: this week, this month, this season (winter). Weeks are sparse at today's size, by design.",
	"Both boards stay: people you follow, and everyone. One person: a side-by-side. Nobody: Everyone's leaders, to follow.",
	"No category counts how many titles someone scored.",
]

const NOTES: Record<Key, string[]> = {
	shelf: [
		"Badges only, no levels. Every badge as a mark, grouped by what it rewards; press one for its titles, how it counts, who has it, and its card.",
		"Earned: a quiet light disc with a thin ring to the next step. Not yet: dim.",
		AMBER,
	],
	"shelf-titles": [
		"Earned badges as rows with the titles that earned them: the posters carry the color, not the badge.",
		"Badges not earned yet are folded away at the bottom.",
		AMBER,
	],
	moment: [
		"As picked: score the three titles; the third lands a badge step. The taste bar lights amber and a toast names it.",
		"This is the one place amber belongs: the moment itself.",
	],
	recap: [
		"Full screen on a phone, a story stage on a computer. Each card plays on its own; tap right for next, left for back, hold to pause.",
		"Colors are the share cards' own themes; posters are never tinted. Motion is transform and opacity only.",
		"The people card changes with the You follow count.",
	],
	"boards-discovery": [
		"Discovery: firsts, chances outside your usual, hidden gems, furthest back.",
		...BOARDS,
	],
	"boards-shows": [
		"Shows: shows finished, seasons finished, kept up with a show on air, back from hold.",
		...BOARDS,
	],
	"boards-voice": [
		"Words and taste: reviews, reactions on your reviews, good calls (titles you loved that a follower then liked), share lists.",
		...BOARDS,
	],
	challenges: ["Sketch only, unchanged: a goal with an end date, titles that fit it, who joined."],
}

export default function CommunityAchievementsPrototype() {
	const [params] = useSearchParams()
	const raw = params.get("v") ?? "shelf"
	const v: Key = raw in VARIANTS ? (raw as Key) : "shelf"
	const n = Number(params.get("people") ?? 3)
	const people: People = (PEOPLE as readonly number[]).includes(n) ? (n as People) : 3
	return (
		<div className="min-h-screen overflow-x-clip pb-48 text-white">
			<div key={`${v}-${people}`}>
				{v === "shelf" && <Shelf people={people} />}
				{v === "shelf-titles" && <ShelfTitles people={people} />}
				{v === "moment" && <Moment people={people} />}
				{v === "recap" && <Recap people={people} />}
				{v === "boards-discovery" && <Boards people={people} set="discovery" />}
				{v === "boards-shows" && <Boards people={people} set="shows" />}
				{v === "boards-voice" && <Boards people={people} set="voice" />}
				{v === "challenges" && <Challenges people={people} />}
			</div>
			<Switcher variants={VARIANTS} notes={NOTES} current={v} people={people} />
		</div>
	)
}

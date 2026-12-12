// PROTOTYPE - throwaway (2026-12-11, round 3). Badges in duotone colours, the earned moment, the yearly recap as story
// cards and one leaderboard set with a date range (community brief Q14), behind one switcher, each with 0, 1, 3 or 30 people you
// follow.
//   /prototype/community-achievements?v=shelf|moment|recap|boards|challenges&people=0|1|3|30
// Real catalog titles, invented members and numbers; nothing is read from or written to a database.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { PEOPLE, type People } from "~/prototype/community-achievements/data"
import { Switcher } from "~/prototype/community-achievements/Switcher"
import Boards from "~/prototype/community-achievements/variants/Boards"
import Challenges from "~/prototype/community-achievements/variants/Challenges"
import Moment from "~/prototype/community-achievements/variants/Moment"
import Recap from "~/prototype/community-achievements/variants/Recap"
import Shelf from "~/prototype/community-achievements/variants/Shelf"

export function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	return null
}

export const meta: MetaFunction = () => [
	{ title: "Achievements and recap prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS = {
	shelf: "Badges",
	moment: "The moment you earn one",
	recap: "Year recap: story cards",
	boards: "Leaderboards",
	challenges: "Challenges (sketch)",
}
type Key = keyof typeof VARIANTS

const NOTES: Record<Key, string[]> = {
	shelf: [
		"Calm marks, as picked. Each badge has its own colour pair: earned badges are muted duotone, never grey.",
		"Time traveler and In your words are new (not opened yet): full colour, a soft pulse and a New label, the one loud state. Open one and it settles into its muted colours.",
		"Badges not earned yet are empty outlined discs with their progress drawn in the badge's colour.",
	],
	moment: [
		"As picked: score the three titles; the third lands a badge step. The taste bar lights up and a toast names it.",
		"The badge inside shows at full colour, the same as a new badge on the Badges page.",
	],
	recap: [
		"Full screen on a phone, a story stage on a computer. Each card plays on its own; tap right for next, left for back, hold to pause.",
		"Badges on the badges card are in their muted duotone colours.",
	],
	boards: [
		"One category set, as picked: reviews, helpful reactions, good calls, share lists, shows finished, seasons finished, hidden gems.",
		"Opens on This month; This week and This season are one tap away. Both boards stay: people you follow, and everyone.",
		"No category counts how many titles someone scored.",
	],
	challenges: ["Sketch only, unchanged: a goal with an end date, titles that fit it, who joined."],
}

export default function CommunityAchievementsPrototype() {
	const [params] = useSearchParams()
	// Round 2 links (boards-discovery, boards-shows, boards-voice) open the one Leaderboards entry.
	const asked = params.get("v") ?? "shelf"
	const raw = asked.startsWith("boards") ? "boards" : asked
	const v: Key = raw in VARIANTS ? (raw as Key) : "shelf"
	const n = Number(params.get("people") ?? 3)
	const people: People = (PEOPLE as readonly number[]).includes(n) ? (n as People) : 3
	return (
		<div className="min-h-screen overflow-x-clip pb-48 text-white">
			<div key={`${v}-${people}`}>
				{v === "shelf" && <Shelf people={people} />}
				{v === "moment" && <Moment people={people} />}
				{v === "recap" && <Recap people={people} />}
				{v === "boards" && <Boards people={people} />}
				{v === "challenges" && <Challenges people={people} />}
			</div>
			<Switcher variants={VARIANTS} notes={NOTES} current={v} people={people} />
		</div>
	)
}

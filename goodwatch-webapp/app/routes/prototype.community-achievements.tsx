// PROTOTYPE - throwaway (2026-12-11). Achievements, levels, the yearly recap and leaderboards (community brief Q14),
// seven variants behind one switcher, each with 0, 1, 3 or 30 people you follow.
//   /prototype/community-achievements?v=shelf|levels|moment|recap-page|recap-cards|boards|challenges&people=0|1|3|30
// Real catalog titles, invented members and numbers; nothing is read from or written to a database.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { PEOPLE, type People } from "~/prototype/community-achievements/data"
import { Switcher } from "~/prototype/community-achievements/Switcher"
import Boards from "~/prototype/community-achievements/variants/Boards"
import Challenges from "~/prototype/community-achievements/variants/Challenges"
import Levels from "~/prototype/community-achievements/variants/Levels"
import Moment from "~/prototype/community-achievements/variants/Moment"
import RecapCards from "~/prototype/community-achievements/variants/RecapCards"
import RecapPage from "~/prototype/community-achievements/variants/RecapPage"
import Shelf from "~/prototype/community-achievements/variants/Shelf"

export const meta: MetaFunction = () => [
	{ title: "Achievements and recap prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS = {
	shelf: "Badges on your profile, no levels",
	levels: "Badges plus levels and XP",
	moment: "The moment you earn one",
	"recap-page": "Year recap as one page",
	"recap-cards": "Year recap as tap-through cards",
	boards: "Leaderboards",
	challenges: "Challenges (sketch)",
}
type Key = keyof typeof VARIANTS

const NOTES: Record<Key, string[]> = {
	shelf: [
		"A Badges tab on your profile: closest next steps first, then every badge grouped by what it rewards.",
		"Earned = the rating flow's amber disc. Not yet = quiet disc with a ring to the next step. Badges with steps show the step reached.",
		"Open a badge: the titles that earned it, how it counts (the guardrail), who else has it, and a share card.",
		"People you follow show as faces on each badge; with nobody, the member count instead.",
	],
	levels: [
		"Compare with the first variant: same badges, plus a level ring round your picture and an XP bar.",
		"Every XP source has a cap: 300 scores in an evening earn as much as 20. Imported scores earn none.",
		"Levels of people you follow sit beside the rules; with nobody, one quiet line.",
	],
	moment: [
		"Score the three titles: the third lands a badge step. The taste bar lights amber like a rating milestone, and a toast names it.",
		"Switch to “Bar only” to compare a quieter moment without the toast.",
		"Make a card: the share list card, filled with the titles that earned it (growth, Q16).",
		"Bottom: how people who follow you see it, as one line of activity, never a notification.",
	],
	"recap-page": [
		"Your 2026 in the /stats page's chapter frame: how much, what you loved, how your taste moved, shows, people, badges.",
		"Chapter 5 changes with the people count: nobody, one friend (agreed most / least), a few or many.",
		"Ends on a share card of your top 5 (the share list's podium design).",
	],
	"recap-cards": [
		"The same year as tap-through cards, one fact each. Tap the right side or Next; the left side goes back.",
		"Last card: the share card and Share your year.",
	],
	boards: [
		"This month's boards rank firsts, chances, finished shows and reviews. Never how many titles someone scored.",
		"People you follow: one sentence on where you stand, then the board. One person: a side-by-side, not a table of two.",
		"Nobody: Everyone's leaders, to follow. Everyone shows the top 10 plus your row, out of ~68 active members.",
	],
	challenges: [
		"Sketch only: a goal with an end date, titles that fit it, who joined. Finishing earns a badge step.",
	],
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
				{v === "levels" && <Levels people={people} />}
				{v === "moment" && <Moment people={people} />}
				{v === "recap-page" && <RecapPage people={people} />}
				{v === "recap-cards" && <RecapCards people={people} />}
				{v === "boards" && <Boards people={people} />}
				{v === "challenges" && <Challenges people={people} />}
			</div>
			<Switcher variants={VARIANTS} notes={NOTES} current={v} people={people} />
		</div>
	)
}

// PROTOTYPE - throwaway (2026-12-11). Member activity and the community pulse (community brief Q10): seven placements
// of the same idea, each at 0, 1, 3 or 30 people involved, behind one switcher.
//   /prototype/community-activity?v=start|page|feed|profile|drawer|title-beside|title-section&people=0|1|3|30
// Real catalog titles, invented members; nothing is read from or written to a database.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { PEOPLE, type People } from "~/ui/prototype-community-activity/data"
import { Switcher } from "~/ui/prototype-community-activity/Switcher"
import {
	ActivityDrawer,
	FollowingFeed,
	MembersPage,
	ProfileTab,
	StartSection,
	TitleBeside,
	TitleSection,
} from "~/ui/prototype-community-activity/variants"

export function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	return null
}

export const meta: MetaFunction = () => [
	{ title: "Member activity prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS = {
	start: "Start page section",
	page: "Members page in the nav",
	feed: "Following feed page",
	profile: "Profile tab",
	drawer: "Drawer from the header",
	"title-beside": "Title page: beside the score",
	"title-section": "Title page: own section",
}
type Key = keyof typeof VARIANTS

const NOTES: Record<Key, string[]> = {
	start: [
		"A calm weekly summary, not a firehose: one sentence, then at most 3 items (or 5 lines at 30 people).",
		"Most watched / most loved only appear when 10+ members are behind a title (the /stats minimum); averages would need 25.",
		"Nobody: the section shrinks to one line so the start page doesn't carry an empty block.",
	],
	page: [
		"People = members active this week. Works with zero follows: everything comes from public profiles.",
		"Bursts combine: six ratings in one evening become “rated 6 titles” with the posters.",
		"Follow buttons work locally. Nobody: share lists from members fill the page instead of an empty feed.",
	],
	feed: [
		"People = how many you follow. Try Follow on a suggestion in the empty state: the feed fills in.",
		"“What shows here”: Wishlist adds and single episodes are off by default; turn them on to compare.",
		"@noor hides scores (her ratings never appear, her share list does). @ren hides activity (never appears).",
	],
	profile: [
		"Grouped by person instead of by time: what each person you follow did lately.",
		"Lives on your own profile only; other visitors don't see whom you follow here.",
	],
	drawer: [
		"Opens from a new header icon on any page, so it doesn't need its own nav entry.",
		"Following uses the people count; All members is always a typical week at today's size.",
		"“Seen before” marks where you stopped last time (no notification needed).",
	],
	"title-beside": [
		"People you follow sit beside the GoodWatch score; tap them to read their reviews.",
		"Taste neighbors only as an aggregate chart (research: one neighbor's percentage backfires), and only from 10 neighbors.",
		"Nobody: one quiet line with a way to find people.",
	],
	"title-section": [
		"A section further down: reviews first, then the plain scores; neighbors as a chart beside them.",
		"Nobody you follow: “Members who loved it” as people to follow (finding members, Q11).",
		"Members rated it: count from 10 members, average from 25.",
	],
}

export default function CommunityActivityPrototype() {
	const [params] = useSearchParams()
	const raw = params.get("v") ?? "start"
	const v: Key = raw in VARIANTS ? (raw as Key) : "start"
	const n = Number(params.get("people") ?? 3)
	const people: People = (PEOPLE as readonly number[]).includes(n) ? (n as People) : 3
	return (
		<div className="min-h-screen text-white">
			<div className="mx-auto max-w-7xl px-4 pt-6 pb-48 sm:px-6 lg:px-8" key={`${v}-${people}`}>
				{v === "start" && <StartSection people={people} />}
				{v === "page" && <MembersPage people={people} />}
				{v === "feed" && <FollowingFeed people={people} />}
				{v === "profile" && <ProfileTab people={people} />}
				{v === "drawer" && <ActivityDrawer people={people} />}
				{v === "title-beside" && <TitleBeside people={people} />}
				{v === "title-section" && <TitleSection people={people} />}
			</div>
			<Switcher variants={VARIANTS} notes={NOTES} current={v} people={people} />
		</div>
	)
}

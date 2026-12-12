// PROTOTYPE - throwaway (2026-12-11). Shareable growth cards (community brief Q16): the compatibility link (send,
// land, reveal), the yearly recap, achievement cards, share-list social proof on title pages, invite links. One
// switcher: artifact, layout, people involved (0, 1, 3, 30), and the match result on the reveal.
//   /prototype/community-share?v=twins-send|twins-land|twins-reveal|recap|achievement|proof|invite&layout=…&people=…
// Real catalog titles, invented members; nothing is read from or written to a database.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { PEOPLE, type People, RESULTS, type ResultKey } from "~/ui/prototype-community-share/data"
import { Switcher, type View } from "~/ui/prototype-community-share/Switcher"
import { TwinsLanding, TwinsReveal, TwinsSend } from "~/ui/prototype-community-share/views-twins"
import { Achievements, Invite, Proof, Recap } from "~/ui/prototype-community-share/views-more"

export function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	return null
}

export const meta: MetaFunction = () => [
	{ title: "Shareable growth cards prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VIEWS: Record<string, View> = {
	"twins-send": {
		label: "Taste link: what you send",
		layouts: { question: "Card asks a question", ring: "Card shows the ring" },
		people: "friends who already compared through your link.",
		notes: [
			"One open link per member (/u/rosa/match), not one per friend: paste it anywhere.",
			"The card is the link preview. Two looks: your favorites and a question, or the empty match ring with the five tiers.",
			"Nobody yet: one line that says whom to send it to, no empty list.",
		],
	},
	"twins-land": {
		label: "Taste link: what your friend sees",
		layouts: { rate: "Score 5 here first", signup: "Sign up first" },
		people: "people who already compared with @rosa (shown as proof on the landing).",
		notes: [
			"Score 5 here first: a guest scores 5 of @rosa's favorites with just the numbers 1 to 10, sees @rosa's score after each one, then the match. Sign-up comes after the reveal.",
			"Haven't seen it swaps in a popular title, so nobody gets stuck.",
			"Sign up first: the match stays hidden behind an account, with scoring as a guest as the second choice.",
		],
	},
	"twins-reveal": {
		label: "Taste link: the reveal",
		layouts: { one: "All on one page", steps: "In four steps" },
		people: "others who compared with @rosa, for the “2nd closest of 4” line.",
		notes: [
			"Try the three results in the switcher: the card stays kind at Different worlds (it names the one title you agree on).",
			"The loop: your own match link sits right under the result, plus Follow (following each other makes you friends).",
			"The pair card is what either of you can share.",
		],
	},
	recap: {
		label: "Your year: recap",
		layouts: { story: "One story card", slides: "Five slides" },
		people:
			"people you follow. With nobody, the last part asks “Are you my Taste twin?” with your match link.",
		notes: [
			"Built only from things GoodWatch already knows: scores, finished shows, the taste identity, your score against everyone's.",
			"No minutes-watched brag; hours aren't reliable for movies scored without a watch date.",
			"/prototype/community-achievements has its own recap (a page and tap-through cards, top 5 on a share list design). This one is the share image: a story card in the profile card family.",
		],
	},
	achievement: {
		label: "Badge cards",
		layouts: { earned: "When you earn it", shelf: "On your profile" },
		people: "other members holding the badge (of about 68 active).",
		notes: [
			"Badge names and the amber disc follow /prototype/community-achievements; this view is only about sharing one.",
			"Two images per badge: a square for phones and Instagram, a wide link preview for chats.",
			"Rarity in words: “You're the first member to earn it” reads well at today's size.",
		],
	},
	proof: {
		label: "Share lists on title pages",
		layouts: { line: "Beside the score", section: "Own section", action: "On a Top 5 button" },
		people: "share lists that include Wildwood.",
		notes: [
			"Round 2: share lists can be about anything (“Most overrated of 2026”), so the proof names the lists and their titles and never says loved or best.",
			"Own section: lists grouped by title, with how many and where the title sits; pick a title to see its lists. One list still shows: it names the member and the list.",
			"Nobody: a quiet invitation to make the first list, never an empty block.",
		],
	},
	invite: {
		label: "Invite links",
		layouts: { match: "Invite is the taste link", plain: "Plain invite" },
		people: "friends who joined through your link.",
		notes: [
			"Light thank-you only: a Host badge at 3 friends, and you follow each other. Nothing locked behind invites, no contact upload.",
			"“Invite is the taste link” merges invites with compatibility: one link to remember.",
			"Plain invite: its own card and a gentler pitch, and the friend starts with your top 5 as suggestions.",
		],
	},
}

const MOTION = `
@keyframes cs-in { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
@keyframes cs-pop { from { opacity: 0; transform: scale(.85) } to { opacity: 1; transform: none } }
.cs-in { animation: cs-in .3s cubic-bezier(.16,1,.3,1) backwards }
.cs-pop { animation: cs-pop .4s cubic-bezier(.16,1,.3,1) .15s backwards }
@media (prefers-reduced-motion: reduce) { .cs-in, .cs-pop { animation: none } }
`

export default function CommunitySharePrototype() {
	const [params] = useSearchParams()
	const raw = params.get("v") ?? "twins-send"
	const v = raw in VIEWS ? raw : "twins-send"
	const view = VIEWS[v]
	const layoutKeys = Object.keys(view.layouts)
	const rawLayout = params.get("layout") ?? layoutKeys[0]
	const layout = layoutKeys.includes(rawLayout) ? rawLayout : layoutKeys[0]
	const n = Number(params.get("people") ?? 3)
	const people: People = (PEOPLE as readonly number[]).includes(n) ? (n as People) : 3
	const r = params.get("result") ?? "twins"
	const result: ResultKey = r in RESULTS ? (r as ResultKey) : "twins"
	const props = { people, layout, result }
	return (
		<div className="min-h-screen text-white">
			<style>{MOTION}</style>
			<CardFonts />
			<div
				className="mx-auto max-w-7xl px-4 pt-6 pb-56 sm:px-6 lg:px-8"
				key={`${v}-${layout}-${people}`}
			>
				{v === "twins-send" && <TwinsSend {...props} />}
				{v === "twins-land" && <TwinsLanding {...props} />}
				{v === "twins-reveal" && <TwinsReveal {...props} />}
				{v === "recap" && <Recap {...props} />}
				{v === "achievement" && <Achievements {...props} />}
				{v === "proof" && <Proof {...props} />}
				{v === "invite" && <Invite {...props} />}
			</div>
			<Switcher views={VIEWS} current={v} layout={layout} people={people} result={result} />
		</div>
	)
}

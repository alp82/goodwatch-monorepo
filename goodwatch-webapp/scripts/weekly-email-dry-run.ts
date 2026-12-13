// The Weekly email's dry run (Inbox spec, The owner's test first): renders one member's week, or a made-up week, to
// an HTML file and a text file. It never sends; this script has no way to. The owner's test send is the owner-only
// admin page /admin/weekly-email on the deployed site.
//
//   A made-up week, no database:
//     node scripts/weekly-email-dry-run.ts --fixture busy|quiet --out week.html
//   A member's week, through the Inbox reader (point CRATE_HOSTS at a read-only endpoint; it only reads):
//     npx vite-node --config scripts/arena-vite.config.mjs scripts/weekly-email-dry-run.ts -- --member <id> [--week 2026-W51] --out week.html
//
// Without --week it shows the last 7 days. The off link is signed with BETTER_AUTH_SECRET when it is set; otherwise
// with a stand-in, so the link in the file doesn't work.
import { writeFileSync } from "node:fs"
import type { InboxLineView } from "../app/domain/inbox.ts"
import { lastDays, weekWindow, weeklyContent } from "../app/domain/weekly-email.ts"
import { weeklyEmail } from "../app/server/inbox/weekly-email-html.ts"
import { WEEKLY_SITE } from "../app/server/inbox/weekly.server.ts"
import { weeklyOffUrl } from "../app/server/inbox/weekly-off.ts"

const args = process.argv.slice(2).filter((a) => a !== "--")
const arg = (name: string) => {
	const at = args.indexOf(`--${name}`)
	return at >= 0 ? args[at + 1] : undefined
}
const out = arg("out")
const fixture = arg("fixture")
const member = arg("member")
const week = arg("week")
if (!out || (!fixture && !member) || (fixture && !["busy", "quiet"].includes(fixture))) {
	console.error("Use --fixture busy|quiet or --member <id>, and --out <file.html>")
	process.exit(2)
}

const now = Date.now()
const window = week ? weekWindow(week) : lastDays(now)
if (!window) {
	console.error(`Not an ISO week: ${week}`)
	process.exit(2)
}
const secret = process.env.BETTER_AUTH_SECRET || "dry-run-stand-in-secret-the-link-does-not-work"
const H = 3_600_000

/** A made-up week on real catalog titles: every kind of line the email draws. */
function made(kind: "busy" | "quiet"): InboxLineView[] {
	const at = (hoursAgo: number) => Math.min(window!.end - 1, now) - hoursAgo * H
	const face = (handle: string, color: InboxLineView["actors"][number]["avatar"]["color"]) => ({
		handle,
		avatar: { url: null, color },
	})
	const base = { unread: false, total: 0, actors: [], handles: [] }
	const arrivals: InboxLineView[] = [
		{
			...base,
			id: "a1",
			kind: "available",
			at: at(5),
			href: "/movie/791523-wildwood",
			title: { name: "Wildwood", poster: "/snFM00mpNAfUzUtkdEW0uDEvXA0.jpg" },
			service: "Netflix",
		},
		{
			...base,
			id: "a2",
			kind: "available",
			at: at(33),
			href: "/movie/687163-project-hail-mary",
			title: { name: "Project Hail Mary", poster: "/iOb2fjXLbpJgyQXe46n1WtGCnaa.jpg" },
			service: "Prime Video",
		},
	]
	if (kind === "quiet") return arrivals
	return [
		{
			...base,
			id: "r1",
			kind: "reply",
			at: at(0.6),
			href: "/tv/95480-slow-horses",
			actors: [face("ana", "rose")],
			handles: ["ana"],
			total: 1,
			about: "your comment on",
			title: { name: "Slow Horses", poster: "/AdYr4DjOgXvDUMwu6vEhZy1Rnxk.jpg" },
			detail: "S5 E4",
			quote:
				"Same! Lamb's speech in the car park is the best thing this season. I rewound it twice.",
		},
		{
			...base,
			id: "x1",
			kind: "reaction",
			at: at(2),
			href: "/movie/693134-dune-part-two",
			actors: [face("lou", "violet"), face("theo", "sky")],
			handles: ["lou", "theo", "ines", "yara"],
			total: 4,
			about: "your review of",
			title: { name: "Dune: Part Two", poster: "/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg" },
			reactions: [
				["👍", 2],
				["🍿", 1],
				["🤯", 1],
			],
		},
		{
			...base,
			id: "f1",
			kind: "follow",
			at: at(3.5),
			href: "/u/juno",
			actors: [face("juno", "emerald")],
			handles: ["juno"],
			total: 1,
		},
		...arrivals,
		{
			...base,
			id: "b1",
			kind: "badge",
			at: at(8),
			href: "/u/me/badges",
			badge: { index: 4, label: "Took a chance: 25 titles" },
		},
		{
			...base,
			id: "f2",
			kind: "follow",
			at: at(19),
			href: "/u/me/follows?tab=followers",
			actors: [face("ravi", "amber"), face("noor", "slate")],
			handles: ["ravi", "noor", "sam", "bo", "kit", "felix"],
			total: 6,
		},
		{
			...base,
			id: "l1",
			kind: "list-comment",
			at: at(23),
			href: "/u/me/lists/brain",
			actors: [face("mika", "sky")],
			handles: ["mika"],
			total: 1,
			about: "your share list",
			detail: "Shows that rewired my brain",
			quote:
				"Adding FROM to my Wishlist because of this. The order you put them in is a story on its own.",
		},
		{
			...base,
			id: "x2",
			kind: "reaction",
			at: at(30),
			href: "/movie/1368337-the-odyssey",
			actors: [face("oona", "rose")],
			handles: ["oona"],
			total: 1,
			about: "your comment on",
			title: { name: "The Odyssey", poster: "/5rhTDKUhPYvpdQIijFIs5VoWsON.jpg" },
			reactions: [
				["🌊", 1],
				["👍", 1],
			],
		},
		{
			...base,
			id: "r2",
			kind: "reply",
			at: at(52),
			href: "/movie/872585-oppenheimer",
			actors: [face("lena", "violet"), face("pia", "emerald")],
			handles: ["lena", "pia"],
			total: 2,
			about: "your review of",
			title: { name: "Oppenheimer", poster: "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg" },
			covered: "Covered until you've watched it",
		},
		{
			...base,
			id: "b2",
			kind: "badge",
			at: at(70),
			href: "/u/me/badges",
			badge: { index: 9, label: "Night owl: 10 late titles" },
		},
	]
}

async function memberLines(userId: string) {
	const { appWeeklyDeps } = await import("../app/server/inbox/weekly.server.ts")
	return appWeeklyDeps.lines(userId, window!)
}

const lines = fixture ? made(fixture as "busy" | "quiet") : await memberLines(member as string)
const content = weeklyContent(lines, window)
if (!content) {
	console.log("Nothing worth sending in this week: no email.")
	process.exit(0)
}
const offUrl = weeklyOffUrl(WEEKLY_SITE, member ?? "dry-run-member", secret)
const email = weeklyEmail(content, { site: WEEKLY_SITE, offUrl })
writeFileSync(out, email.html)
writeFileSync(out.replace(/\.html?$/, "") + ".txt", email.text)
console.log(`Subject:   ${email.subject}`)
console.log(`Preheader: ${email.preheader}`)
console.log(`Wrote ${out} and its .txt`)
process.exit(0)

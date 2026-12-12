// PROTOTYPE - throwaway (2026-12-11). Notifications for the community (brief Q15): an in-app inbox in three
// arrangements, its settings, and a weekly email, each at 0, 1, 3 or 30 members involved this week.
//   /prototype/community-inbox?variant=bell|page|week&people=0|1|3|30&page=inbox|settings|email
// Real catalog titles, invented members and entries; nothing is read from or written to a database, nothing is sent.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { PEOPLE, type People } from "~/ui/prototype-community-inbox/data"
import { EmailDigest, InboxSettings } from "~/ui/prototype-community-inbox/settings"
import { InboxProvider } from "~/ui/prototype-community-inbox/store"
import { type Page, Switcher } from "~/ui/prototype-community-inbox/Switcher"
import { Bell, ProfileInbox, WeeklyInbox } from "~/ui/prototype-community-inbox/variants"

export function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	return null
}

export const meta: MetaFunction = () => [
	{ title: "Notifications inbox prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS = {
	bell: "Bell with a short list",
	page: "Profile tab, grouped by kind",
	week: "Menu row, a week at a time",
}
type Key = keyof typeof VARIANTS

const MOTION = `
@keyframes ib-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
@keyframes ib-pop { from { opacity: 0; transform: scale(.6) } to { opacity: 1; transform: none } }
.ib-in { animation: ib-in .28s ease-out backwards }
.ib-pop { animation: ib-pop .18s ease-out backwards }
@media (prefers-reduced-motion: reduce) { .ib-in, .ib-pop { animation: none } }
`

export default function CommunityInboxPrototype() {
	const [params] = useSearchParams()
	const v = params.get("variant") ?? "bell"
	const variant: Key = v in VARIANTS ? (v as Key) : "bell"
	const n = Number(params.get("people") ?? 3)
	const people: People = (PEOPLE as readonly number[]).includes(n) ? (n as People) : 3
	const pg = params.get("page")
	const page: Page = pg === "settings" || pg === "email" ? pg : "inbox"
	const Layout = variant === "bell" ? Bell : variant === "page" ? ProfileInbox : WeeklyInbox
	return (
		<div className="text-white">
			<style>{MOTION}</style>
			<InboxProvider key={people} people={people}>
				{page === "settings" ? (
					<InboxSettings />
				) : (
					<div className="mx-auto max-w-6xl px-4 pt-6 pb-10 md:px-8">
						{page === "email" ? <EmailDigest /> : <Layout />}
					</div>
				)}
				<p className="mx-auto max-w-6xl px-4 pb-40 text-center text-xs text-gray-500 lg:px-8">
					Prototype. The members and everything in the inbox are invented; nothing is saved or sent.
				</p>
				<Switcher variants={VARIANTS} variant={variant} people={people} page={page} />
			</InboxProvider>
		</div>
	)
}

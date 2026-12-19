// The Weekly email the Community Overview shows small: the real template (weekly-email-html.ts) on a quiet sample
// week, one Wishlist title that landed on a service and three badge steps, nothing about any member. Dated the last
// Wednesday the email went out, forced light the way the admin preview forces it, and rendered once per week.
import type { InboxLineView } from "~/domain/inbox"
import {
	WEEKLY_SEND_HOUR,
	type WeekWindow,
	weekKey,
	weekWindow,
	weeklyContent,
} from "~/domain/weekly-email"
import { weeklyEmail } from "~/server/inbox/weekly-email-html"
import { withScheme } from "~/ui/admin/email-scheme"

const SITE = "https://goodwatch.app"
const DAY = 86_400_000
const HOUR = 3_600_000

/** The window of the last email sent before `now`. */
function lastSent(now: number): WeekWindow {
	const window = weekWindow(weekKey(now))!
	return now >= window.end + WEEKLY_SEND_HOUR * HOUR
		? window
		: weekWindow(weekKey(window.end - 7 * DAY))!
}

function sample(window: WeekWindow) {
	const at = window.start + 3 * DAY
	const line = (
		over: Partial<InboxLineView> & Pick<InboxLineView, "kind" | "id">,
	): InboxLineView => ({
		at,
		unread: false,
		actors: [],
		handles: [],
		total: 1,
		href: "/inbox",
		...over,
	})
	const badge = (id: string, index: number, label: string, hours: number) =>
		line({
			kind: "badge",
			id,
			at: at - hours * HOUR,
			badge: { id, index, label },
			href: "/u/me/badges",
		})
	const content = weeklyContent(
		[
			line({
				kind: "available",
				id: "available:movie:1382406",
				href: "/movie/1382406",
				title: { name: "Striking Rescue", poster: "/nML8rOI4GOiiEsXgknuhZeUF8M7.jpg" },
				service: "Prime",
				onWishlist: true,
			}),
			badge("feature-wish-granted", 21, "Wish granted: 10 titles", 5),
			badge("scoring-season-by-season", 42, "Season by season: 5 shows", 30),
			badge("feature-once-more", 22, "Once more: 5 titles", 60),
		],
		window,
	)
	if (!content) return null
	const email = weeklyEmail(content, { site: SITE, offUrl: `${SITE}/email/weekly-off` })
	return {
		subject: email.subject,
		/** The Wednesday it went out, epoch ms. */
		sent: window.end + WEEKLY_SEND_HOUR * HOUR,
		html: withScheme(email.html, "light"),
	}
}

let memo: { end: number; email: ReturnType<typeof sample> } | null = null

/** The sample email of the last Wednesday, or null if the template had nothing to show. */
export function weeklyEmailSample(now = Date.now()) {
	const window = lastSent(now)
	if (memo?.end !== window.end) memo = { end: window.end, email: sample(window) }
	return memo.email
}

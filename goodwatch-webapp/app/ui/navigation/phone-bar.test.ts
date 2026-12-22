import assert from "node:assert/strict"
import { test } from "node:test"
// The phone's top bar for every kind of page: members and guests, each archetype of the B3 design.
import { CheckBadgeIcon, TrophyIcon } from "@heroicons/react/24/outline"
import { GUEST, member } from "../../domain/member-paths.ts"
import { phoneBarOf } from "./phone-bar.ts"

const me = member("alp")
const bar = (pathname: string, viewer = me, search = "") => phoneBarOf({ pathname, search, viewer })

test("area pages: area label over the current tab, siblings in the sheet", () => {
	const shows = bar("/watch/shows")
	assert.equal(shows.kind, "area")
	assert.equal(shows.eyebrow, "Watch")
	assert.equal(shows.title, "My shows")
	assert.deepEqual(
		shows.siblings.map((t) => t.key),
		["up-next", "ready", "for-you", "want", "seen"],
	)
	assert.equal(bar("/watch/shows/on-hold").title, "My shows")
	assert.equal(bar("/watch/want-to-see").title, "Want to See")
	assert.equal(bar("/watch/seen").title, "Seen")
	assert.equal(bar("/hot").title, "Hot")
	assert.equal(bar("/movies/top").title, "Top")
	assert.equal(bar("/movies/moods/cozy").title, "Browse")
	assert.equal(bar("/discover").title, "Discover")
	assert.equal(bar("/movies").eyebrow, "Explore")
	assert.equal(bar("/u/alp/reviews").title, "Reviews")
	assert.equal(bar("/u/bo/reviews", GUEST).title, "Reviews")
	const scores = bar("/u/alp/scores")
	assert.equal(scores.eyebrow, "Profile")
	assert.equal(scores.title, "Scores")
	assert.ok(!scores.siblings.some((t) => t.key === "rate" || t.key === "review"))
	assert.equal(bar("/u/alp/reviews/write").title, "Reviews")
	assert.equal(bar("/u/alp/scores/rate").title, "Scores")
	assert.equal(bar("/taste").title, "Taste")
	assert.equal(bar("/u/alp/taste/invite", GUEST).title, "Taste invitation")
})

test("the awards pages: Explore over Awards with the trophy; Top keeps the check badge", () => {
	const awards = bar("/awards/oscars/2024", GUEST)
	assert.equal(awards.eyebrow, "Explore")
	assert.equal(awards.title, "Awards")
	assert.equal(awards.icon, TrophyIcon)
	const keys = awards.siblings.map((t) => t.key)
	assert.equal(keys.indexOf("awards"), keys.indexOf("top") + 1)
	assert.equal(bar("/movies/top").icon, CheckBadgeIcon)
})

test("someone else's profile: @handle over the tab, visitors' tabs; settings home is Settings", () => {
	const other = bar("/u/epix/stats", GUEST)
	assert.equal(other.eyebrow, "@epix")
	assert.equal(other.title, "Stats")
	assert.ok(other.siblings.some((t) => t.key === "wishlist"))
	assert.equal(bar("/settings").title, "Settings")
})

test("search, detail, settings and plain pages", () => {
	// A search keeps Discover's own bar: its search field is right below.
	assert.deepEqual(bar("/discover", me, "?q=heist"), bar("/discover", me))
	for (const path of [
		"/movie/550-fight-club",
		"/show/1396-breaking-bad",
		"/person/287-brad-pitt",
		"/lists/abc",
		"/u/alp/lists/abc",
		"/u/alp/lists/abc/edit",
		"/blog/ghibli",
	])
		assert.equal(bar(path).kind, "detail", path)
	assert.equal(bar("/u/alp/lists/abc").back?.href, "/u/alp/lists")
	const services = bar("/settings/services")
	assert.equal(services.kind, "settings")
	assert.equal(services.title, "Streaming services")
	assert.deepEqual(services.back, { href: "/settings", label: "Settings" })
	assert.equal(services.pinned, true)
	assert.equal(bar("/how-it-works", GUEST).title, "How it works")
	assert.equal(bar("/for-you").kind, "page")
	assert.equal(bar("/").kind, "home")
})

test("Community names the active tab and offers only Overview, Activity and Find members to guests and members", () => {
	const labels = ["Overview", "Activity", "Find members"]
	for (const viewer of [me, GUEST]) {
		for (const [i, path] of ["/community", "/community/activity", "/community/find/"].entries()) {
			const page = bar(path, viewer)
			assert.equal(page.area, "community")
			assert.equal(page.eyebrow, "Community")
			assert.equal(page.title, labels[i])
			assert.deepEqual(
				page.siblings.map((t) => t.label),
				labels,
			)
			assert.deepEqual(
				page.siblings.filter((t) => t.here).map((t) => t.label),
				[labels[i]],
			)
		}
	}
})

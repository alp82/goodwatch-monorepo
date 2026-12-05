// A member's lists as the start page's tabs (tabs.ts): their order and their empty, sparse and unread states, for
// full, sparse and empty members.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const {
	dealTitles,
	dealtKey,
	inOrder,
	movable,
	orderTabs,
	shuffleOrder,
	tabsOf,
	tileText,
	withDeal,
} = await import("./tabs.ts")
const { reshuffled } = await import("../roll/roll-model.ts")
const { FEW, FULL, NEW, NO_SHOWS, NO_WISHLIST, card } =
	await import("./member-fixtures.test-support.ts")

const order = (data: typeof FULL) => orderTabs(tabsOf(data)).map((tab) => tab.key)
const tab = (data: typeof FULL, key: string) =>
	(() => {
		const found = tabsOf(data).find((candidate) => candidate.key === key)
		assert.ok(found, key)
		return found
	})()

test("full: the usual order, every list with its titles and no note", () => {
	assert.deepEqual(order(FULL), ["shows", "wishlist", "forYou", "popular"])
	for (const list of tabsOf(FULL)) {
		assert.equal(list.strip, null, list.key)
		assert.ok(list.titles.length > 0, list.key)
		assert.equal(list.pending, false)
	}
	assert.deepEqual(
		tabsOf(FULL).map((list) => list.label),
		["Your shows", "Wishlist", "For you", "Popular now"],
	)
})

test("a show's poster says its next episode or its news, a Wishlist show why it's there; Popular now each part its own line", () => {
	const shows = tab(FULL, "shows").titles
	assert.deepEqual(shows[0].line, { text: "S1 E1 · Pilot" })
	assert.deepEqual(shows[2].line, { text: "New season · S2 E1" })
	assert.deepEqual(shows[3].line, { text: "On your Wishlist", why: true })
	// The show watched most recently keeps its place under the dice; every other show moves.
	assert.deepEqual(
		shows.map((show) => !!show.fixed),
		[true, ...Array(15).fill(false)],
	)
	const popular = tab(FULL, "popular").titles
	assert.deepEqual(popular[0].line, { text: "New trailer · today", rank: 1 })
	assert.deepEqual(popular[10].line, { text: "Trending this week on Netflix", why: true })
	assert.equal(tab(FULL, "wishlist").titles[0].line, undefined)
})

test("few: every list has titles; For you says it is forming, with the ratings so far and the ways to more", () => {
	assert.deepEqual(order(FEW), ["shows", "wishlist", "forYou", "popular"])
	const forYou = tab(FEW, "forYou")
	assert.equal(forYou.strip?.title, "Picks get personal at 10 ratings")
	assert.equal(forYou.strip?.progress, 4)
	assert.deepEqual(
		forYou.strip?.ctas.map((cta) => cta.href),
		["/taste", "/settings/imports"],
	)
	assert.equal(tab(FEW, "shows").strip, null)
})

test("no shows: Your shows moves last and says how to start", () => {
	assert.deepEqual(order(NO_SHOWS), ["wishlist", "forYou", "popular", "shows"])
	const shows = tab(NO_SHOWS, "shows")
	assert.equal(shows.strip?.title, "No shows yet")
	assert.deepEqual(
		shows.strip?.ctas.map((cta) => cta.href),
		["/shows", "/settings/imports"],
	)
})

test("no wishlist: the Wishlist moves after the lists with titles and says how to fill it", () => {
	assert.deepEqual(order(NO_WISHLIST), ["shows", "forYou", "popular", "wishlist"])
	assert.equal(tab(NO_WISHLIST, "wishlist").strip?.title, "Your Wishlist is empty")
})

test("new: only Popular now has titles and comes first; For you needs ratings", () => {
	assert.deepEqual(order(NEW), ["popular", "shows", "wishlist", "forYou"])
	assert.equal(tab(NEW, "forYou").strip?.progress, 0)
	assert.deepEqual(order({ ...NEW, hotOn: false, popular: null }), ["shows", "wishlist", "forYou"])
})

test("lists on their way keep their place: the order doesn't change when they arrive", () => {
	for (const member of [FULL, FEW, NO_SHOWS, NO_WISHLIST]) {
		const { forYou: _f, popular: _p, ...waiting } = member
		assert.deepEqual(order(waiting), order(member))
		assert.ok(tab(waiting, "forYou").pending)
		assert.ok(tab(waiting, "popular").pending)
		assert.ok(!tab(member, "forYou").pending)
	}
	// On its way, a list has no error note; For you still says it is forming, Popular now waits quietly.
	const { forYou: _f, popular: _p, ...few } = FEW
	assert.equal(tab(few, "forYou").strip?.title, "Picks get personal at 10 ratings")
	assert.equal(tab(few, "popular").strip, null)
})

test("Popular now has no tab while the member doesn't see Hot on socials", () => {
	assert.ok(!tabsOf({ ...FULL, hotOn: false }).some((list) => list.key === "popular"))
})

test("a list that couldn't be read says so instead of an empty state", () => {
	const list = tab({ ...FULL, wishlist: null }, "wishlist")
	assert.equal(list.strip?.title, "Couldn't load this right now")
	assert.equal(list.titles.length, 0)
})

test("the end tile counts only what it can promise", () => {
	assert.deepEqual(tileText(tab(FULL, "wishlist"), 11), { top: "See all 40", sub: "in My movies" })
	assert.deepEqual(tileText(tab(FEW, "wishlist"), 2), { top: "Open", sub: "My movies" })
	assert.deepEqual(tileText(tab(FULL, "forYou"), 11), { top: "More", sub: "in For you" })
	assert.deepEqual(tileText(tab(FULL, "shows"), 16), { top: "See all 33", sub: "in My shows" })
	assert.deepEqual(tileText(tab(FULL, "popular"), 11), {
		top: "The ranking",
		sub: "on Hot on socials",
	})
})

test("the dice on a list: a real shuffle of every title the page has, each with its own line", () => {
	const list = tab(FULL, "popular")
	assert.ok(list.titles.length > 2)
	const order = reshuffled(list.titles).map((title) => title.card.key)
	const shuffled = inOrder(list, order)
	assert.deepEqual(
		shuffled.titles.map((title) => title.card.key),
		order,
	)
	assert.notDeepEqual(
		order,
		list.titles.map((title) => title.card.key),
	)
	// Every title keeps its line, and the list itself is the same.
	for (const title of shuffled.titles)
		assert.deepEqual(
			title,
			list.titles.find((other) => other.card.key === title.card.key),
		)
	assert.equal(shuffled.key, list.key)
	assert.equal(shuffled.total, list.total)
})

test("a shuffled list that grew keeps the shuffle and puts the new titles after it; no shuffle keeps its order", () => {
	const list = tab(FULL, "wishlist")
	const [first, second, ...rest] = list.titles
	assert.ok(first && second)
	const order = [second.card.key, first.card.key]
	assert.deepEqual(
		inOrder(list, order).titles.map((title) => title.card.key),
		[second.card.key, first.card.key, ...rest.map((title) => title.card.key)],
	)
	assert.equal(inOrder(list, undefined), list)
})

test("the dice deals Your shows, the Wishlist and For you anew while their pool has more; otherwise it reorders", () => {
	assert.equal(dealtKey(tab(FULL, "wishlist")), "wishlist")
	assert.equal(dealtKey(tab(FULL, "forYou")), "forYou")
	// Your shows: 16 of its 33 shows on screen, the first kept; the dice deals from the other 32.
	assert.equal(tab(FULL, "shows").dealFrom, 32)
	assert.equal(dealtKey(tab(FULL, "shows")), "shows")
	// Popular now keeps its shuffle of what the page has.
	assert.equal(dealtKey(tab(FULL, "popular")), null)
	// A Wishlist the page has whole, and a list still on its way.
	assert.equal(dealtKey(tab(FEW, "wishlist")), null)
	const { forYou: _f, ...waiting } = FULL
	assert.equal(dealtKey(tab(waiting, "forYou")), null)
	// Your shows with every show on screen, or only the one kept first: nothing to deal.
	const shows = tab(FULL, "shows")
	assert.equal(dealtKey({ ...shows, dealFrom: 15 }), null)
	assert.equal(dealtKey({ ...shows, titles: shows.titles.filter((title) => title.fixed) }), null)
})

test("a deal takes the list's titles' place; an empty deal leaves the list", () => {
	const list = tab(FULL, "wishlist")
	const dealt = withDeal(
		list,
		dealTitles("wishlist", { titles: [card("movie", 777), card("movie", 778)], total: 41 }),
	)
	assert.deepEqual(
		dealt.titles.map((title) => title.card.tmdb_id),
		[777, 778],
	)
	assert.equal(dealt.total, 41)
	assert.equal(dealt.key, "wishlist")
	assert.equal(withDeal(list, { titles: [], total: 0 }), list)
	assert.equal(withDeal(list, undefined), list)
	// Your shows' deal comes with its lines and its places.
	const shows = dealTitles("shows", {
		titles: [
			{ card: card("show", 1), part: "watching", line: "S1 E1", latest: true },
			{ card: card("show", 2), part: "new", line: "New · S2 E5" },
			{ card: card("show", 900), part: "wishlist", line: "On your Wishlist" },
		],
		total: 33,
	})
	assert.deepEqual(
		shows.titles.map((title) => [title.card.tmdb_id, title.line?.text, !!title.fixed]),
		[
			[1, "S1 E1", true],
			[2, "New · S2 E5", false],
			[900, "On your Wishlist", false],
		],
	)
})

test("the dice's reorder of Your shows keeps the show watched most recently first; a list with fewer than two to move stays", () => {
	const list = tab(FULL, "shows")
	const order = shuffleOrder(list)
	assert.ok(order)
	const keys = list.titles.map((title) => title.card.key)
	assert.equal(order[0], keys[0])
	assert.notDeepEqual(order, keys)
	assert.deepEqual([...order].sort(), [...keys].sort())
	assert.equal(movable(list).length, 15)
	const one = { ...list, titles: list.titles.slice(0, 2) }
	assert.equal(shuffleOrder(one), null)
	// Popular now moves every title.
	assert.equal(shuffleOrder(tab(FULL, "popular"))?.length, 16)
})

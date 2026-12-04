// A member's lists as the start page's tabs (tabs.ts): their order and their empty, sparse and unread states, for
// full, sparse and empty members.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const { dealtKey, inOrder, orderTabs, tabsOf, tileText, withDeal } = await import("./tabs.ts")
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
	assert.deepEqual(order(FULL), ["continue", "wishlist", "forYou", "hot"])
	for (const list of tabsOf(FULL)) {
		assert.equal(list.strip, null, list.key)
		assert.ok(list.titles.length > 0, list.key)
		assert.equal(list.pending, false)
	}
	assert.deepEqual(
		tabsOf(FULL).map((list) => list.label),
		["Continue watching", "Wishlist", "For you", "Hot"],
	)
})

test("a show's poster says its next episode; a hot title its place and why", () => {
	assert.match(tab(FULL, "continue").titles[0].line?.text ?? "", /^S\d+ E\d+/)
	assert.equal(tab(FULL, "continue").titles[0].line?.rank, undefined)
	const hot = tab(FULL, "hot").titles[0]
	assert.equal(hot.line?.rank, 1)
	assert.ok(hot.line?.text)
	assert.equal(tab(FULL, "wishlist").titles[0].line, undefined)
})

test("few: every list has titles; For you says it is forming, with the ratings so far and the ways to more", () => {
	assert.deepEqual(order(FEW), ["continue", "wishlist", "forYou", "hot"])
	const forYou = tab(FEW, "forYou")
	assert.equal(forYou.strip?.title, "Picks get personal at 10 ratings")
	assert.equal(forYou.strip?.progress, 4)
	assert.deepEqual(
		forYou.strip?.ctas.map((cta) => cta.href),
		["/taste", "/settings/imports"],
	)
	assert.equal(tab(FEW, "continue").strip, null)
})

test("no shows: Continue watching moves last and says how to start", () => {
	assert.deepEqual(order(NO_SHOWS), ["wishlist", "forYou", "hot", "continue"])
	const shows = tab(NO_SHOWS, "continue")
	assert.equal(shows.strip?.title, "No shows yet")
	assert.deepEqual(
		shows.strip?.ctas.map((cta) => cta.href),
		["/shows", "/settings/imports"],
	)
})

test("no wishlist: the Wishlist moves after the lists with titles and says how to fill it", () => {
	assert.deepEqual(order(NO_WISHLIST), ["continue", "forYou", "hot", "wishlist"])
	assert.equal(tab(NO_WISHLIST, "wishlist").strip?.title, "Your Wishlist is empty")
})

test("new: only Hot has titles and comes first; For you needs ratings", () => {
	assert.deepEqual(order(NEW), ["hot", "continue", "wishlist", "forYou"])
	assert.equal(tab(NEW, "forYou").strip?.progress, 0)
	assert.deepEqual(order({ ...NEW, hotOn: false, hot: null }), ["continue", "wishlist", "forYou"])
})

test("lists on their way keep their place: the order doesn't change when they arrive", () => {
	for (const member of [FULL, FEW, NO_SHOWS, NO_WISHLIST]) {
		const { forYou: _f, hot: _h, ...waiting } = member
		assert.deepEqual(order(waiting), order(member))
		assert.ok(tab(waiting, "forYou").pending)
		assert.ok(tab(waiting, "hot").pending)
		assert.ok(!tab(member, "forYou").pending)
	}
	// On its way, a list has no error note; For you still says it is forming, Hot waits quietly.
	const { forYou: _f, hot: _h, ...few } = FEW
	assert.equal(tab(few, "forYou").strip?.title, "Picks get personal at 10 ratings")
	assert.equal(tab(few, "hot").strip, null)
})

test("Hot has no tab while the member doesn't see it", () => {
	assert.ok(!tabsOf({ ...FULL, hotOn: false }).some((list) => list.key === "hot"))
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
	assert.deepEqual(tileText(tab(FULL, "hot"), 11), { top: "See all", sub: "on Hot" })
})

test("the dice on a list: a real shuffle of every title the page has, each with its own line", () => {
	const list = tab(FULL, "continue")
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
	// Every title keeps its next episode, and the list itself is the same.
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

test("the dice deals the Wishlist and For you anew while they have more than the page shows; otherwise it reorders", () => {
	assert.equal(dealtKey(tab(FULL, "wishlist")), "wishlist")
	assert.equal(dealtKey(tab(FULL, "forYou")), "forYou")
	// Continue watching and Hot keep their shuffle of what the page has.
	assert.equal(dealtKey(tab(FULL, "continue")), null)
	assert.equal(dealtKey(tab(FULL, "hot")), null)
	// A Wishlist the page has whole, and a list still on its way.
	assert.equal(dealtKey(tab(FEW, "wishlist")), null)
	const { forYou: _f, ...waiting } = FULL
	assert.equal(dealtKey(tab(waiting, "forYou")), null)
})

test("a deal takes the list's titles' place; an empty deal leaves the list", () => {
	const list = tab(FULL, "wishlist")
	const dealt = withDeal(list, { titles: [card("movie", 777), card("movie", 778)], total: 41 })
	assert.deepEqual(
		dealt.titles.map((title) => title.card.tmdb_id),
		[777, 778],
	)
	assert.equal(dealt.total, 41)
	assert.equal(dealt.key, "wishlist")
	assert.equal(withDeal(list, { titles: [], total: 0 }), list)
	assert.equal(withDeal(list, undefined), list)
})

// The conversation badges (#827): replies and reactions credited once, from the launch of this tracking, with blocks
// applied. Pure: history.server.ts loads the rows.
import test from "node:test"
import assert from "node:assert/strict"
import { type TalkFacts, type TalkPost, talkCounts } from "./talk.ts"

const LAUNCH = 1_000
const facts = (over: Partial<TalkFacts> = {}): TalkFacts => ({
	me: "me",
	since: LAUNCH,
	posts: [],
	reactions: [],
	hidden: new Set(),
	firstOnTitle: new Set(),
	gems: new Set(),
	episodeFirsts: new Set(),
	firstWords: new Map(),
	scores: new Map(),
	follows: [],
	...over,
})
const review = (author: string, title: string, at = 2_000): TalkPost => ({
	target: `review:${author}:${title}`,
	author,
	kind: "review",
	parent: null,
	at,
	place: "title",
	title,
	show: null,
	live: true,
})
const comment = (
	id: string,
	author: string,
	at = 2_000,
	over: Partial<TalkPost> = {},
): TalkPost => ({
	target: `post:${id}`,
	author,
	kind: "comment",
	parent: null,
	at,
	place: "title",
	title: "movie:1",
	show: null,
	live: true,
	...over,
})
const reply = (
	id: string,
	author: string,
	parent: string,
	at = 3_000,
	over: Partial<TalkPost> = {},
) => comment(id, author, at, { kind: "reply", parent, ...over })
const react = (target: string, reactor: string, emoji = "👍", at = 3_000) => ({
	target,
	reactor,
	emoji,
	at,
})
const have = (counts: ReturnType<typeof talkCounts>, id: string) => counts[id]?.have ?? 0

test("Helpful words, Worth discovering and Trendsetter count reviews with another member's helpful reaction", () => {
	const dune = review("me", "movie:1")
	const gem = review("me", "movie:2")
	const first = review("me", "movie:3")
	const counts = talkCounts(
		facts({
			posts: [dune, gem, first, review("me", "movie:4")],
			reactions: [
				react(dune.target, "ana", "👍🏽"),
				react(dune.target, "bo", "❤️"),
				react(gem.target, "ana"),
				react(first.target, "bo", "😂"),
				// Your own reaction, a reaction before launch and a blocked member's never count.
				react("review:me:movie:4", "me"),
				react("review:me:movie:4", "ana", "👍", LAUNCH - 1),
				react("review:me:movie:4", "zed"),
			],
			hidden: new Set(["zed"]),
			gems: new Set([gem.target]),
			firstOnTitle: new Set([first.target, dune.target]),
		}),
	)
	assert.equal(have(counts, "words-helpful-words"), 2)
	assert.equal(have(counts, "words-worth-discovering"), 1)
	// The first review that got a helpful reaction: dune, not the 😂 one.
	assert.equal(have(counts, "words-first-impressions"), 1)
	assert.deepEqual(counts["words-helpful-words"].titles, ["movie:2", "movie:1"])
	assert.equal(have(counts, "milestone-widely-appreciated"), 2)
	assert.equal(have(counts, "community-good-to-hear"), 2)
})

test("a deleted or hidden review keeps nothing new", () => {
	const gone = { ...review("me", "movie:1"), live: false }
	const counts = talkCounts(facts({ posts: [gone], reactions: [react(gone.target, "ana")] }))
	assert.equal(have(counts, "words-helpful-words"), 0)
	assert.equal(have(counts, "community-good-to-hear"), 0)
})

test("Thanks for the fish counts different members reacting to your replies in title and episode talk", () => {
	const root = comment("A", "ana")
	const mine = reply("R1", "me", root.target)
	const onList = reply("R2", "me", "post:L", 3_000, { place: "list", title: null })
	const counts = talkCounts(
		facts({
			posts: [root, mine, onList],
			reactions: [
				react(mine.target, "ana"),
				react(mine.target, "bo", "🤔"),
				react(onList.target, "cy"),
			],
		}),
	)
	assert.equal(have(counts, "community-helpful-reply"), 2)
	assert.equal(have(counts, "community-good-to-hear"), 3)
})

test("New perspective: a reactor whose score on the title is four or more away from yours", () => {
	const mine = review("me", "movie:1")
	const counts = talkCounts(
		facts({
			posts: [mine],
			reactions: [react(mine.target, "ana"), react(mine.target, "bo"), react(mine.target, "cy")],
			scores: new Map([
				["me|movie:1", 9],
				["ana|movie:1", 5],
				["bo|movie:1", 6],
			]),
		}),
	)
	assert.equal(have(counts, "community-new-perspective"), 1)
})

test("Conversation starter needs replies from two different members; First thoughts one on an episode's first", () => {
	const title = comment("T", "me")
	const episode = comment("E", "me", 2_000, { place: "episode", title: "show:9", show: 9 })
	const later = comment("F", "me", 2_000, { place: "episode", title: "show:8", show: 8 })
	const counts = talkCounts(
		facts({
			posts: [
				title,
				episode,
				later,
				reply("a1", "ana", title.target),
				reply("a2", "ana", title.target),
				reply("m1", "me", title.target),
				reply("b1", "bo", episode.target),
				reply("c1", "cy", later.target),
			],
			episodeFirsts: new Set([episode.target]),
		}),
	)
	assert.equal(have(counts, "community-conversation-starter"), 0)
	assert.equal(have(counts, "community-first-thoughts"), 1)
	const two = talkCounts(
		facts({
			posts: [title, reply("a1", "ana", title.target), reply("b1", "bo", title.target)],
		}),
	)
	assert.equal(have(two, "community-conversation-starter"), 1)
	// Replies from before launch don't start anything.
	const early = talkCounts(
		facts({
			posts: [title, reply("a1", "ana", title.target, LAUNCH - 5), reply("b1", "bo", title.target)],
		}),
	)
	assert.equal(have(early, "community-conversation-starter"), 0)
})

test("Back and forth: you and one other member each reply twice and both get a reaction", () => {
	const root = comment("A", "cy")
	const posts = [
		root,
		reply("m1", "me", root.target, 3_000),
		reply("a1", "ana", root.target, 3_100),
		reply("m2", "me", root.target, 3_200),
		reply("a2", "ana", root.target, 3_300),
	]
	const both = [react("post:m1", "cy"), react("post:a2", "me")]
	assert.equal(have(talkCounts(facts({ posts, reactions: both })), "community-back-and-forth"), 1)
	// Ana reacting to her own reply isn't a reaction she received.
	assert.equal(
		have(
			talkCounts(facts({ posts, reactions: [react("post:m1", "cy"), react("post:a2", "ana")] })),
			"community-back-and-forth",
		),
		0,
	)
	assert.equal(
		have(
			talkCounts(facts({ posts: posts.slice(0, 4), reactions: both })),
			"community-back-and-forth",
		),
		0,
	)
})

test("Warm welcome: reply to a new member's first words and hear back from them", () => {
	const first = comment("N", "nova")
	const mine = reply("m1", "me", first.target)
	const welcome = (extra: TalkFacts["posts"], reactions: TalkFacts["reactions"], firsts = true) =>
		have(
			talkCounts(
				facts({
					posts: [first, mine, ...extra],
					reactions,
					firstWords: new Map(firsts ? [["nova", first.target]] : []),
				}),
			),
			"community-warm-welcome",
		)
	assert.equal(welcome([], [react(mine.target, "nova")]), 1)
	assert.equal(welcome([reply("n1", "nova", first.target, 3_500)], []), 1)
	// A reply of theirs from before yours isn't hearing back.
	assert.equal(welcome([reply("n1", "nova", first.target, 2_500)], []), 0)
	assert.equal(welcome([], [react(mine.target, "nova")], false), 0)
	assert.equal(welcome([], [react(mine.target, "ana")]), 0)
})

test("Made a friend: a mutual follow that came after you first met in title or episode talk", () => {
	const root = comment("A", "ana")
	const posts = [root, reply("m1", "me", root.target, 3_000)]
	const friends = (follows: TalkFacts["follows"], hidden = new Set<string>()) =>
		have(talkCounts(facts({ posts, follows, hidden })), "community-made-a-friend")
	const mutual = [
		{ follower: "me", followee: "ana", at: 4_000 },
		{ follower: "ana", followee: "me", at: 5_000 },
	]
	assert.equal(friends(mutual), 1)
	assert.equal(friends([mutual[0]]), 0)
	assert.equal(friends([{ ...mutual[0], at: 2_500 }, mutual[1]]), 0)
	assert.equal(friends(mutual, new Set(["ana"])), 0)
})

test("activity and Talk share distinct reactors, including for score gaps, never replies", () => {
	const mine = review("me", "movie:1")
	const counts = talkCounts(
		facts({
			posts: [mine],
			reactions: [react(mine.target, "ana")],
			hidden: new Set(["zed"]),
			activity: ["ana", "ana", "bo", "me", "zed"].map((reactor) => ({
				reactor,
				apart: reactor !== "bo",
			})),
		}),
	)
	assert.equal(have(counts, "community-good-to-hear"), 2)
	assert.equal(have(counts, "community-new-perspective"), 1)
	assert.equal(have(counts, "community-helpful-reply"), 0)
	assert.equal(have(counts, "milestone-widely-appreciated"), 1)
})

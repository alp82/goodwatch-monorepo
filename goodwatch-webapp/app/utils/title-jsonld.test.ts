import test from "node:test"
import assert from "node:assert/strict"
import type { Card } from "../domain/talk-stream.ts"
import { reviewJsonLd } from "./title-jsonld.ts"

const card = (over: Partial<Card>): Card => ({
	target: "review:u:movie:1",
	kind: "review",
	author: { handle: "ana", avatar: null, you: false, following: false, friend: false },
	at: Date.parse("2026-12-14T10:00:00Z"),
	edited: false,
	score: 9,
	text: "A huge film on a huge screen, loved it.",
	cover: null,
	spoiler: false,
	checkCover: false,
	note: null,
	deleted: false,
	source: "web",
	writtenAt: null,
	why: null,
	reactions: [],
	replies: [],
	replyCount: 0,
	canReply: false,
	...over,
})

test("Review items carry the handle, the score out of 10 and the publish day; comments and covers stay out", () => {
	const review = reviewJsonLd([
		card({}),
		card({ target: "post:X", kind: "comment", score: null }),
		card({ target: "review:b:movie:1", text: null, cover: "Covered until you've seen Dune" }),
	])
	assert.deepEqual(review, [
		{
			"@type": "Review",
			author: { "@type": "Person", name: "@ana", url: "https://goodwatch.app/u/ana" },
			reviewRating: { "@type": "Rating", ratingValue: 9, bestRating: 10, worstRating: 1 },
			reviewBody: "A huge film on a huge screen, loved it.",
			datePublished: "2026-12-14",
		},
	])
	assert.equal(reviewJsonLd(Array.from({ length: 8 }, () => card({}))).length, 5)
})

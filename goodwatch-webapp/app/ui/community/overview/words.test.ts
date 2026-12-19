// How the Overview says its numbers.
import assert from "node:assert/strict"
import { test } from "node:test"
import { Say, countOf, lovedBy, say, share, sinceMonday } from "./words.ts"

test("small numbers in words, larger ones as figures", () => {
	assert.equal(say(0), "no")
	assert.equal(Say(7), "Seven")
	assert.equal(say(1204), "1,204")
})

test("a score's count: 'no fours', 'a single 2', '254 eights'", () => {
	assert.equal(countOf(4, 0), "no fours")
	assert.equal(countOf(2, 1), "a single 2")
	assert.equal(countOf(8, 254), "254 eights")
	assert.equal(countOf(10, 1098), "1,098 tens")
})

test("shares as people say them", () => {
	assert.equal(share(0.5), "half")
	assert.equal(share(0.66), "two in three")
	assert.equal(share(0.7), "seven in ten")
	assert.equal(share(0.02), "hardly any")
	assert.equal(share(0.98), "nearly all")
})

test("loved by: two names, then how many more", () => {
	assert.equal(lovedBy(["ana", "bo"], 2), "Loved by @ana and @bo")
	assert.equal(lovedBy(["ana", "bo", "cy"], 5), "Loved by @ana, @bo and three more")
})

test("the kicker's Monday is the UTC day", () => {
	assert.equal(sinceMonday(Date.UTC(2026, 11, 14)), "Monday, December 14")
})

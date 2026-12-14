// From the people you follow beside the score to one review's card in Talk: lay the page out, land on the card (or on
// Talk while the card loads), follow it while Talk fills in, and light it up once the page stops.
import assert from "node:assert/strict"
import { test } from "node:test"
import { FOLLOW_MS, type TalkPage, toReview } from "./talk-jump.ts"

/** A page with a viewport at `y`; elements sit at fixed page offsets and carry their own scroll margin. */
function page(els: Record<string, { at: number; margin: number }>) {
	const log: string[] = []
	let y = 0
	let changed: (() => void) | null = null
	let input: (() => void) | null = null
	let stopped: (() => void) | null = null
	const timers: { at: number; cb: () => void }[] = []
	let now = 0
	const p: TalkPage = {
		layOutAll: () => void log.push("layout"),
		find: (id) => {
			const el = els[id]
			return el ? { top: () => el.at - y, margin: () => el.margin } : null
		},
		scrollY: () => y,
		scrollTo: (top) => {
			y = top
			log.push(`scroll ${top}`)
		},
		watch: (cb) => {
			changed = cb
			return () => {
				changed = null
			}
		},
		onInput: (cb) => {
			input = cb
			return () => {
				input = null
			}
		},
		afterScroll: (cb) => {
			stopped = cb
			return () => {
				stopped = null
			}
		},
		later: (cb, ms) => {
			const t = { at: now + ms, cb }
			timers.push(t)
			return () => void timers.splice(timers.indexOf(t), 1)
		},
	}
	return {
		p,
		log,
		els,
		change: () => changed?.(),
		input: () => input?.(),
		stop: () => {
			const cb = stopped
			stopped = null
			cb?.()
		},
		tick: (ms: number) => {
			now += ms
			for (const t of timers.filter((t) => t.at <= now)) {
				timers.splice(timers.indexOf(t), 1)
				t.cb()
			}
		},
		watching: () => changed !== null,
	}
}

const anchor = "review-ana-movie-603"

test("a review already in Talk: lays the page out, lands on its card at the card's margin, marks it once stopped", () => {
	const s = page({ talk: { at: 4000, margin: 176 }, [anchor]: { at: 4600, margin: 176 } })
	const marked: string[] = []
	toReview(s.p, anchor, (a) => marked.push(a))
	assert.deepEqual(s.log, ["layout", "scroll 4424"])
	assert.deepEqual(
		marked,
		[],
		"the highlight waits until the page stops, so the hash doesn't jump it",
	)
	s.stop()
	assert.deepEqual(marked, [anchor])
})

test("a review that hasn't loaded: lands on Talk, then on the card when it shows, then marks it", () => {
	const s = page({ talk: { at: 4000, margin: 128 } })
	const marked: string[] = []
	toReview(s.p, anchor, (a) => marked.push(a))
	assert.deepEqual(s.log, ["layout", "scroll 3872"])
	s.stop()
	assert.deepEqual(marked, [], "no card, no mark")
	s.els[anchor] = { at: 5000, margin: 128 }
	s.change()
	assert.deepEqual(s.log.slice(2), ["scroll 4872"])
	s.stop()
	assert.deepEqual(marked, [anchor])
})

test("the card moving while Talk fills in brings the page along; a card in place stays put", () => {
	const s = page({ talk: { at: 4000, margin: 176 }, [anchor]: { at: 4600, margin: 176 } })
	toReview(s.p, anchor, () => {})
	s.stop()
	s.change()
	assert.equal(s.log.length, 2, "nothing moved, nothing scrolls")
	s.els[anchor].at = 4900
	s.change()
	assert.deepEqual(s.log.slice(2), ["scroll 4724"])
})

test("the reader's own scrolling ends the follow", () => {
	const s = page({ talk: { at: 4000, margin: 128 } })
	toReview(s.p, anchor, () => {})
	s.input()
	assert.equal(s.watching(), false)
	s.els[anchor] = { at: 5000, margin: 128 }
	s.change()
	assert.deepEqual(s.log, ["layout", "scroll 3872"])
})

test("the follow gives up after FOLLOW_MS", () => {
	const s = page({ talk: { at: 4000, margin: 128 } })
	toReview(s.p, anchor, () => {})
	s.tick(FOLLOW_MS)
	assert.equal(s.watching(), false)
})

test("the returned stop ends everything, and a page without Talk does nothing", () => {
	const s = page({ talk: { at: 4000, margin: 128 } })
	const stop = toReview(s.p, anchor, () => {})
	stop()
	assert.equal(s.watching(), false)
	const none = page({})
	toReview(none.p, anchor, () => {})
	assert.deepEqual(none.log, ["layout"])
	assert.equal(none.watching(), false)
})

test("scrolling away before the page stops drops the mark, so the hash never pulls the page back", () => {
	const s = page({ talk: { at: 4000, margin: 176 }, [anchor]: { at: 4600, margin: 176 } })
	const marked: string[] = []
	toReview(s.p, anchor, (a) => marked.push(a))
	s.input()
	s.stop()
	assert.deepEqual(marked, [])
})

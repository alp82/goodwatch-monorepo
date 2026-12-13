import test from "node:test"
import assert from "node:assert/strict"
import { evaluate, type Title } from "./rules.ts"
import type { Change } from "./activity.ts"

const show: Title = {
	key: "show:2",
	at: 0,
	episodes: [{ s: 1, e: 1, day: 1 }],
	watches: [{ s: 1, e: 1, day: 2, pass: 1, source: "single", at: 4 }],
}
const finish: Change = {
	type: "show",
	id: 2,
	at: 4,
	source: "watch",
	kind: "transition",
	transition: {
		from: "watching",
		to: "seen",
		rule: "2",
		aired: 100,
		lastSeason: 3,
		waiting: true,
		started: true,
	},
}
test("rule 2 survives later broadcasts, press Seen and unknown returns do not qualify", () => {
	const count = (actions: Change[]) => evaluate([{ ...show, actions }], 0)
	const c = count([finish])
	assert.equal(c["shows-the-long-haul"].have, 1)
	assert.equal(c["shows-caught-up"].have, 1)
	assert.ok(!c["shows-back-on-track"]?.have)
	assert.ok(
		!count([{ ...finish, transition: { ...finish.transition!, rule: "6" } }])[
			"shows-saw-it-through"
		]?.have,
	)
	assert.equal(
		count([{ ...finish, transition: { ...finish.transition!, from: "on_hold" } }])[
			"shows-back-on-track"
		].have,
		1,
	)
	assert.equal(
		evaluate([{ ...show, actions: [finish], watches: [{ ...show.watches![0], s: 4, at: 6 }] }], 0)[
			"shows-welcome-back"
		].have,
		1,
	)
})
test("removed wishes count before first watch, later marks and imported actions do not", () => {
	const wish: Change = { kind: "mark", source: "wishlist", added: true, type: "show", id: 2, at: 1 }
	const count = (mark: Change) =>
		evaluate([{ ...show, actions: [mark, { ...wish, added: false, at: 2 }] }], 0)[
			"feature-wish-granted"
		]?.have ?? 0
	assert.equal(count(wish), 1)
	assert.equal(count({ ...wish, at: 5 }), 0)
	assert.equal(count({ ...wish, imported: true }), 0)
})
test("imported and bulk watches count toward steps but never toward tracking-path credits", () => {
	const quiet = { ...show.watches![0], s: 4, at: 6, quiet: true }
	const c = evaluate([{ ...show, actions: [finish], watches: [show.watches![0], quiet] }], 0)
	assert.ok(!c["shows-welcome-back"]?.have)
	const wished = evaluate(
		[{ ...show, wish: 1, watches: [{ ...show.watches![0], quiet: true }] }],
		0,
	)
	assert.ok(!wished["feature-wish-granted"]?.have)
	// The calendar still reads the imported watch.
	assert.equal(evaluate([{ ...show, watches: [quiet] }], 0)["time-week-by-week"].have, 1)
})
test("a Wishlist row from before mark history credits Wish granted as already seen", () => {
	const old = evaluate([{ ...show, wish: 1 }], 0)["feature-wish-granted"]
	assert.equal(old.have, 1)
	assert.equal(old.historicalHave, 1)
	const wish: Change = { kind: "mark", source: "wishlist", added: true, type: "show", id: 2, at: 1 }
	const live = evaluate([{ ...show, wish: 1, actions: [wish] }], 0)["feature-wish-granted"]
	assert.equal(live.have, 1)
	assert.ok(!live.historicalHave)
})

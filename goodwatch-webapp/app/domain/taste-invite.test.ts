import assert from "node:assert/strict"
import "../server/title-filter/test-alias.ts"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "./profile.ts"
import {
	inviteVisible,
	inviteDeck,
	firstLook,
	advanceInvite,
	refillInvite,
	inviteMatch,
	inviteFull,
} from "./taste-invite.ts"

test("even members need guest-visible Taste, no opt-out and no block in either direction", () => {
	assert.ok(inviteVisible(DEFAULT_VISIBILITY, false))
	assert.ok(!inviteVisible({ ...DEFAULT_VISIBILITY, taste: "members" }, false))
	assert.ok(!inviteVisible({ ...DEFAULT_VISIBILITY, taste: "me" }, false))
	assert.ok(!inviteVisible(setOptOut(DEFAULT_VISIBILITY, true), false))
	assert.ok(!inviteVisible(DEFAULT_VISIBILITY, true))
})
test("take the most voted scored titles, deterministic on ties, without trimming later choices", () => {
	const titles = Array.from({ length: 50 }, (_, i) => ({ key: "movie-" + i, score: 8, votes: i }))
	const deck = inviteDeck([
		...titles,
		{ key: "movie-51", score: 0, votes: 1000 },
		{ key: "show-1", score: 1, votes: 49 },
	])
	assert.equal(deck.length, 51)
	assert.deepEqual(
		deck.slice(0, 5).map((t) => t.key),
		["movie-49", "show-1", "movie-48", "movie-47", "movie-46"],
	)
	const swapped = advanceInvite(deck, 2, true)
	assert.equal(swapped[2], deck[4])
	assert.equal(swapped[3], deck[3])
	assert.equal(swapped.at(-1), deck[2])
	assert.equal(new Set(swapped).size, 51)
	let remaining = deck
	for (let n = 0; n < 51; n++) {
		const index = Math.min(1, remaining.length - 1)
		const scored = remaining[index]
		remaining = advanceInvite(remaining, index, false)
		assert.ok(!remaining.includes(scored))
		assert.equal(remaining.length, 50 - n)
	}
})
test("agreement uses all shared scores and confidence keeps growing past the guest stop", () => {
	const pairs = Array.from({ length: 51 }, () => ({ score: 10, yours: 10 }))
	assert.equal(inviteMatch(pairs.slice(0, 4)), null)
	assert.equal(inviteMatch(pairs.slice(0, 5))?.tier, "Taste twins")
	pairs[5].yours = 1
	assert.equal(inviteMatch(pairs.slice(0, 6))?.close, 5)
	assert.equal(inviteMatch(pairs.slice(0, 6))?.tier, "Like-minded")
	assert.equal(inviteMatch(pairs)?.close, 50)
	assert.ok(!inviteFull(false, 19))
	assert.ok(inviteFull(false, 20))
	assert.ok(!inviteFull(true, 51))
})
test("first look only counts five valid pairs and describes closeness without a match percentage", () => {
	const theirs = [1, 3, 7, 9, 10]
	assert.equal(firstLook(theirs, [1, 3, 7, 9]), null)
	assert.equal(firstLook(theirs, [1, 3, 7, 9, 11]), null)
	assert.deepEqual(firstLook(theirs, [1, 4, 7, 9, 10]), { tier: "Taste twins", close: 5 })
	assert.deepEqual(firstLook(theirs, [10, 10, 1, 1, 1]), { tier: "Different worlds", close: 0 })
})
test("signup transfers the final five even with a full browser, leaving unrelated signups alone", async () => {
	const { beginAuthentication, attachTransfer, pendingTransfer, transferRequests } =
		await import("../utils/account-transfer.ts")
	const { keepInviteScores } = await import("../utils/invite-progress.ts")
	const { updateGuestInteraction, readGuestInteractions } =
		await import("../utils/guest-progress.ts")
	const storage = new Map<string, string>()
	const store = {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => storage.set(k, v),
		removeItem: (k: string) => storage.delete(k),
	}
	for (const [key, value] of Object.entries({
		window: new EventTarget(),
		document: { cookie: "" },
		localStorage: store,
		sessionStorage: store,
	}))
		Object.defineProperty(globalThis, key, { value, configurable: true })
	for (let i = 1; i <= 20; i++) updateGuestInteraction("movie", i, "score", 2)
	const five = [1, 21, 22, 23, 24].map((id, i) => ({
		mediaType: "movie" as const,
		id,
		score: i + 5,
	}))
	const back = "/u/alice#compare"
	assert.ok(keepInviteScores(back, "body." + "x".repeat(43), five))
	beginAuthentication("sign-in", back)
	assert.equal(
		JSON.parse(storage.get("goodwatch_account_transfers") ?? "[]")[0].snapshot.interactions.length,
		20,
	)
	assert.equal(readGuestInteractions().length, 20)
	beginAuthentication("sign-up", "/")
	const attempt = () => JSON.parse(storage.get("goodwatch_account_transfers") ?? "[]")[0]
	assert.equal(attempt().snapshot.interactions.length, 20)
	beginAuthentication("oauth", back)
	attachTransfer({ id: "old", created_at: new Date(0).toISOString() } as Parameters<
		typeof attachTransfer
	>[0])
	assert.ok(!pendingTransfer("old")?.invite)
	storage.delete("goodwatch_account_transfers")
	beginAuthentication("sign-up", back)
	attachTransfer({ id: "new", created_at: new Date().toISOString() } as Parameters<
		typeof attachTransfer
	>[0])
	const saved = pendingTransfer("new")
	assert.ok(saved?.automatic)
	assert.equal(saved.snapshot.interactions.length, 24)
	const selected = five.map((p) => ({ id: "movie-" + p.id, kind: "score" })) as Parameters<
		typeof transferRequests
	>[1]
	assert.deepEqual(transferRequests(saved, selected), [
		{ accountId: "new", invite: "body." + "x".repeat(43), omit: [] },
	])
	for (const pick of five)
		assert.equal(saved.snapshot.interactions.find((i) => i.tmdb_id === pick.id)?.score, pick.score)

	storage.delete("goodwatch_account_transfers")
	await new Promise((resolve) => setTimeout(resolve, 5))
	updateGuestInteraction("movie", 1, "score", 10)
	beginAuthentication("sign-up", back)
	attachTransfer({ id: "later", created_at: new Date().toISOString() } as Parameters<
		typeof attachTransfer
	>[0])
	const latest = pendingTransfer("later")!
	assert.equal(latest.snapshot.interactions.find((i) => i.tmdb_id === 1)?.score, 10)
	assert.deepEqual(transferRequests(latest, selected), [
		{ accountId: "later", invite: "body." + "x".repeat(43), omit: ["movie-1"] },
		{ id: latest.id, accountId: "later", changes: [selected[0]] },
	])
})

test("the invite asks about similarity without promising a tier", async () => {
	const { inviteQuestion, inviteMessage } = await import("./taste-invite.ts")
	assert.equal(inviteQuestion, "How similar is our taste?")
	assert.equal(
		inviteMessage("alice"),
		"@alice wants to know how similar your taste is. Score five titles to find out.",
	)
})

test("sharing a first look sends the tier and a clean invitation without individual scores", async () => {
	const { resultShare } = await import("./taste-invite.ts")
	assert.match(resultShare("alice", "Like-minded", 51).text, /compared 51 scores/)
	assert.deepEqual(resultShare("alice", "Like-minded"), {
		title: "How similar is our taste?",
		text: "My first look with @alice on five titles — Like-minded. Compare your taste with @alice.",
		url: "https://goodwatch.app/u/alice/taste/invite",
	})
})

test("invite ratings use onboarding's shared limit and transfer all twenty on signup, including edits", async () => {
	const { updateGuestInteraction, readGuestInteractions } =
		await import("../utils/guest-progress.ts")
	const { beginAuthentication, attachTransfer, pendingTransfer } =
		await import("../utils/account-transfer.ts")
	const storage = new Map<string, string>()
	const store = {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => storage.set(k, v),
		removeItem: (k: string) => storage.delete(k),
	}
	for (const [key, value] of Object.entries({
		window: new EventTarget(),
		document: { cookie: "" },
		localStorage: store,
		sessionStorage: store,
	}))
		Object.defineProperty(globalThis, key, { value, configurable: true })
	for (let i = 1; i <= 20; i++) assert.ok(updateGuestInteraction("movie", i, "score", 7))
	assert.ok(inviteFull(false, readGuestInteractions().length))
	assert.equal(updateGuestInteraction("movie", 21, "score", 8), false)
	assert.ok(updateGuestInteraction("movie", 1, "score", 10))
	beginAuthentication("sign-up", "/u/alice/taste/invite")
	attachTransfer({ id: "created", created_at: new Date().toISOString() } as Parameters<
		typeof attachTransfer
	>[0])
	const transfer = pendingTransfer("created")
	assert.ok(transfer?.automatic)
	assert.equal(transfer.snapshot.interactions.length, 20)
	assert.equal(transfer.snapshot.interactions.find((t) => t.tmdb_id === 1)?.score, 10)
	assert.equal(transfer.returnTo, "/u/alice/taste/invite")
})

test("later pages arrive before skipped titles and leave the visible four in place", () => {
	const remaining = advanceInvite([1, 2, 3, 4, 5, 6], 1, true)
	assert.deepEqual(refillInvite(remaining, 1, [7, 8]), [1, 5, 3, 4, 6, 7, 8, 2])
	assert.deepEqual(refillInvite([1, 2, 3], 0, [4, 5]), [1, 2, 3, 4, 5])
})

test("Invite variations: the least alike pair first, then distinct pairs that share the fewest traits", async () => {
	const { contrastPairs, pairCode, parsePairCode } = await import("./taste-invite.ts")
	const side = (n: number, keys: string[], image: number | null = n) => ({
		id: "side-" + n,
		attributes: keys.map((key) => ({ key })),
		image,
	})
	const sides = [side(1, ["a", "b"]), side(2, ["a", "c"]), side(3, ["d", "e"]), side(4, ["b", "c"])]
	const pairs = contrastPairs(sides, { first: "side-2", second: "side-4" })
	assert.equal(pairs.length, 3)
	assert.deepEqual(
		pairs[0].map((s) => s.id),
		["side-2", "side-4"],
	)
	// Every pair is distinct, and none repeats the same two groups.
	const codes = pairs.map(([a, b]) => pairCode(a, b))
	assert.equal(new Set(codes).size, 3)
	for (const [a, b] of pairs) assert.notEqual(a.id, b.id)
	// Pairs that share no trait come before pairs that share one.
	assert.ok(
		pairs
			.slice(1)
			.every(([a, b]) => a.attributes.every((x) => !b.attributes.some((y) => y.key === x.key))),
	)
	// A group with no picture can't be drawn, so it isn't offered.
	assert.ok(contrastPairs([side(1, ["a"]), side(2, ["b"], null)], null).length === 0)
	assert.deepEqual(contrastPairs([side(1, ["a"])], null), [])
	assert.deepEqual(parsePairCode(codes[0]), [2, 4])
	for (const bad of ["2-2", "0-1", "1-", "9-1", "12-3", "1-2-3"])
		assert.equal(parsePairCode(bad), null)
})

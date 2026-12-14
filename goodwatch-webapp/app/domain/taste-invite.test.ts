import assert from "node:assert/strict"
import "../server/title-filter/test-alias.ts"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "./profile.ts"
import { inviteVisible, inviteDeck, firstLook, swapTitle } from "./taste-invite.ts"

test("even members need guest-visible Taste, no opt-out and no block in either direction", () => {
	assert.ok(inviteVisible(DEFAULT_VISIBILITY, false))
	assert.ok(!inviteVisible({ ...DEFAULT_VISIBILITY, taste: "members" }, false))
	assert.ok(!inviteVisible({ ...DEFAULT_VISIBILITY, taste: "me" }, false))
	assert.ok(!inviteVisible(setOptOut(DEFAULT_VISIBILITY, true), false))
	assert.ok(!inviteVisible(DEFAULT_VISIBILITY, true))
})
test("take the most voted scored titles, deterministic on ties, with bounded replacements", () => {
	const titles = Array.from({ length: 50 }, (_, i) => ({ key: "movie-" + i, score: 8, votes: i }))
	const deck = inviteDeck([
		...titles,
		{ key: "movie-51", score: 0, votes: 1000 },
		{ key: "show-1", score: 1, votes: 49 },
	])
	assert.equal(deck.length, 20)
	assert.deepEqual(
		deck.slice(0, 5).map((t) => t.key),
		["movie-49", "show-1", "movie-48", "movie-47", "movie-46"],
	)
	const swapped = swapTitle(deck, 2)
	assert.equal(swapped[2], deck[5])
	assert.equal(swapped[4], deck[4])
	assert.equal(swapped.at(-1), deck[2])
	assert.equal(new Set(swapped).size, 20)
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
	assert.deepEqual(resultShare("alice", "Like-minded"), {
		title: "How similar is our taste?",
		text: "My first look with @alice on five titles — Like-minded. Compare your taste with @alice.",
		url: "https://goodwatch.app/u/alice/taste/invite",
	})
})

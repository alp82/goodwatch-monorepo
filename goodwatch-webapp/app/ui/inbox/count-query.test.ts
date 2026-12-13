// The bell's number on the client: viewed lines lower it at once, and a count read that was already on its way when
// they were viewed never puts the old number back.
import assert from "node:assert/strict"
import { test } from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { type InboxCount, countKey, dropViewed, readAllNow, settleCount } from "./count-query.ts"

const six: InboxCount = { count: 6, fresh: { people: 2, talk: 3, badges: 1 } }

function inFlight(client: QueryClient) {
	let answer: (value: InboxCount) => void = () => {}
	const read = client
		.fetchQuery({
			queryKey: countKey("me"),
			queryFn: () => new Promise<InboxCount>((resolve) => (answer = resolve)),
			staleTime: 0,
		})
		.catch(() => null)
	return { answer: (value: InboxCount) => answer(value), read }
}

test("a count read already on its way doesn't undo lines viewed meanwhile", async () => {
	const client = new QueryClient()
	client.setQueryData(countKey("me"), six)
	// The page load's or the window focus's read, sent before the lines came on screen.
	const late = inFlight(client)
	await dropViewed(client, "me", "people")
	await dropViewed(client, "me", "talk")
	late.answer(six)
	await late.read
	assert.deepEqual(client.getQueryData(countKey("me")), {
		count: 4,
		fresh: { people: 1, talk: 2, badges: 1 },
	})
	// The viewed answer is the server's word.
	settleCount(client, "me", { count: 4, fresh: { people: 1, talk: 2, badges: 1 } })
	assert.equal(client.getQueryData<InboxCount>(countKey("me"))?.count, 4)
})

test("Mark all read clears the number even with a read on its way", async () => {
	const client = new QueryClient()
	client.setQueryData(countKey("me"), six)
	const late = inFlight(client)
	await readAllNow(client, "me")
	late.answer(six)
	await late.read
	assert.equal(client.getQueryData<InboxCount>(countKey("me"))?.count, 0)
})

test("a viewed line before the number has loaded doesn't invent one", async () => {
	const client = new QueryClient()
	await dropViewed(client, "me", "people")
	assert.equal(client.getQueryData(countKey("me")), undefined)
})

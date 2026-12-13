import assert from "node:assert/strict"
import { test } from "node:test"
import { unsubscribeHeaders, weeklyOffToken, weeklyOffUrl, weeklyOffValid } from "./weekly-off.ts"

const secret = "a-test-secret-that-is-long-enough-000"

test("the off link is signed for one member and one purpose", () => {
	const token = weeklyOffToken("member-1", secret)
	assert.match(token, /^[A-Za-z0-9_-]{43}$/)
	assert.equal(weeklyOffValid("member-1", token, secret), true)
	assert.equal(weeklyOffValid("member-2", token, secret), false)
	assert.equal(weeklyOffValid("member-1", token, "another-secret-another-secret-000"), false)
	assert.equal(weeklyOffValid("member-1", token.slice(0, -1), secret), false)
	assert.equal(weeklyOffValid("member-1", null, secret), false)
	assert.equal(weeklyOffValid(null, token, secret), false)
	assert.equal(weeklyOffValid("member-1", token, ""), false)
})

test("the off link and the List-Unsubscribe headers point at the one-button page", () => {
	const url = weeklyOffUrl("https://goodwatch.app", "member 1", secret)
	const parsed = new URL(url)
	assert.equal(parsed.pathname, "/email/weekly-off")
	assert.equal(parsed.searchParams.get("u"), "member 1")
	assert.equal(weeklyOffValid("member 1", parsed.searchParams.get("t"), secret), true)
	const headers = unsubscribeHeaders(url, "hello@goodwatch.app")
	assert.equal(
		headers["List-Unsubscribe"],
		`<${url}>, <mailto:hello@goodwatch.app?subject=Turn%20off%20the%20weekly%20email>`,
	)
	assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
})

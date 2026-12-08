// An app that registered itself is known when it gives a known app's name and its sign-in returns to that app's domain.
import assert from "node:assert/strict"
import { test } from "node:test"
import { describeApp } from "./mcp-flow.server.ts"

const selfRegistered = (name: string, redirectUri: string) =>
	describeApp({ clientId: "a1b2c3", name, verified: false, redirectUri })

test("Cursor returning to www.cursor.com is known by its return address", () => {
	assert.deepEqual(selfRegistered("Cursor", "https://www.cursor.com/agents/mcp/oauth/callback"), {
		name: "Cursor",
		host: "www.cursor.com",
		returnsTo: "www.cursor.com",
		verified: true,
		knownBy: "return",
		kind: "cursor",
	})
})

test("the known name alone, or the known domain alone, stays unverified", () => {
	assert.equal(selfRegistered("Cursor", "https://cursor.example.net/callback").verified, false)
	assert.equal(
		selfRegistered("Movie Helper", "https://www.cursor.com/agents/mcp/oauth/callback").verified,
		false,
	)
})

test("a lookalike domain or a plain-http return stays unverified", () => {
	assert.equal(selfRegistered("Cursor", "https://evilcursor.com/callback").verified, false)
	assert.equal(selfRegistered("Cursor", "http://www.cursor.com/callback").verified, false)
	assert.equal(
		selfRegistered("Cursor", "cursor://anysphere.cursor-mcp/oauth/callback").verified,
		false,
	)
})

test("an app with published details keeps its published host", () => {
	const app = describeApp({
		clientId: "https://claude.ai/oauth/mcp-client-metadata",
		name: "Claude",
		verified: true,
		redirectUri: "https://claude.ai/api/mcp/auth_callback",
	})
	assert.equal(app.host, "claude.ai")
	assert.equal(app.knownBy, "published")
	assert.equal(app.kind, "claude")
})

test("Claude Code on this computer stays unverified when it registered itself", () => {
	const app = selfRegistered("Claude Code", "http://localhost:33418/callback")
	assert.equal(app.verified, false)
	assert.equal(app.returnsTo, "this computer")
})

// The consent page's form-action must let the browser follow the app's callback wherever it redirects next.
import assert from "node:assert/strict"
import { test } from "node:test"
import { consentHeaders } from "./mcp-flow.server.ts"

const formAction = (redirectUri: string) =>
	consentHeaders(
		new Request(
			`https://goodwatch.app/auth/mcp/consent?redirect_uri=${encodeURIComponent(redirectUri)}`,
		),
	)
		.get("Content-Security-Policy")
		?.match(/form-action ([^;]*)/)?.[1]

test("an https callback may redirect on to another https host (Cursor: www.cursor.com to cursor.com)", () => {
	assert.equal(formAction("https://www.cursor.com/agents/mcp/oauth/callback"), "'self' https:")
})

test("a loopback callback is allowed by its origin", () => {
	assert.equal(
		formAction("http://127.0.0.1:33418/callback"),
		"'self' https: http://127.0.0.1:33418",
	)
})

test("a custom-scheme callback is allowed by its scheme", () => {
	assert.equal(formAction("cursor://anysphere.cursor-mcp/oauth/callback"), "'self' https: cursor:")
})

test("a missing callback still allows the page itself", () => {
	assert.equal(
		consentHeaders(new Request("https://goodwatch.app/auth/mcp/consent"))
			.get("Content-Security-Policy")
			?.match(/form-action ([^;]*)/)?.[1],
		"'self' https:",
	)
})

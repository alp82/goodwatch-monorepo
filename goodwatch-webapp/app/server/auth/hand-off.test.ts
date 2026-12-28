// The consent form's post ends on GoodWatch's own page, which sends the browser on to the app (handOffToApp).
import assert from "node:assert/strict"
import { test } from "node:test"
import { handOffToApp } from "./mcp-flow.server.ts"

const request = new Request("https://goodwatch.app/auth/mcp/answer?client_id=x&sig=y", {
	method: "POST",
})
const redirect = (location: string, cookies: string[] = []) => {
	const headers = new Headers({ Location: location })
	for (const cookie of cookies) headers.append("Set-Cookie", cookie)
	return new Response(null, { status: 302, headers })
}

test("a redirect to the app becomes a page that sends the browser on", async () => {
	const callback = "https://www.cursor.com/agents/mcp/oauth/callback?code=abc&state=d<e"
	const page = handOffToApp(redirect(callback, ["a=1; Path=/", "b=2; Path=/"]), request)
	assert.equal(page.status, 200)
	assert.equal(page.headers.get("Location"), null)
	assert.deepEqual(page.headers.getSetCookie(), ["a=1; Path=/", "b=2; Path=/"])
	assert.match(page.headers.get("Content-Security-Policy") ?? "", /form-action 'none'/)
	assert.equal(page.headers.get("Referrer-Policy"), "no-referrer")
	const html = await page.text()
	assert.match(html, /Taking you back to www\.cursor\.com/)
	// The address is escaped in markup (URL parsing already encodes "<") and can't close the script.
	assert.ok(
		html.includes(
			'href="https://www.cursor.com/agents/mcp/oauth/callback?code=abc&amp;state=d%3Ce"',
		),
	)
	assert.ok(
		html.includes(
			'location.replace("https://www.cursor.com/agents/mcp/oauth/callback?code=abc&state=d%3Ce")',
		),
	)
	const nonce = page.headers.get("Content-Security-Policy")?.match(/'nonce-([a-f0-9]+)'/)?.[1]
	assert.ok(nonce && html.includes(`<script nonce="${nonce}">`))
})

test("a loopback or custom-scheme app is named as the app", async () => {
	assert.match(
		await handOffToApp(redirect("http://127.0.0.1:33418/cb?code=a"), request).text(),
		/back to the app/,
	)
	assert.match(
		await handOffToApp(redirect("cursor://anysphere/cb?code=a"), request).text(),
		/back to the app/,
	)
})

test("a redirect within GoodWatch and any other answer pass through", () => {
	const signIn = redirect("/sign-in?x=1")
	assert.equal(handOffToApp(signIn, request), signIn)
	const error = new Response("Invalid or expired connection request", { status: 400 })
	assert.equal(handOffToApp(error, request), error)
})

for (const decision of ["allow", "deny"]) {
	test(`the ${decision} handoff keeps separate cookies on Remix headers without getSetCookie`, () => {
		const query = decision === "allow" ? "code=fixture" : "error=access_denied"
		const cookies = ["first=1; Path=/", "second=2; Expires=Wed, 21 Oct 2037 07:28:00 GMT"]
		const answer = redirect(`https://app.example/callback?${query}`, cookies)
		Object.defineProperties(answer.headers, {
			getSetCookie: { value: undefined },
			raw: { value: () => ({ "set-cookie": cookies }) },
		})
		const page = handOffToApp(answer, request)
		assert.equal(page.status, 200)
		assert.deepEqual(page.headers.getSetCookie(), cookies)
	})
}

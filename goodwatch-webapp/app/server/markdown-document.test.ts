import assert from "node:assert/strict"
import test from "node:test"
import { markdownDocument, prefersMarkdown, variesByAccept } from "./markdown-document.server.ts"

test("Markdown requires a positive explicit preference over the most specific HTML range", () => {
	for (const accept of [
		"text/markdown",
		"TEXT/MARKDOWN; charset=utf-8",
		"text/html;q=0.3, text/markdown;q=0.8",
		"*/*, text/html;q=0, text/markdown;q=0.4",
	]) {
		assert.ok(prefersMarkdown(accept), accept)
	}
	for (const accept of [
		null,
		"*/*",
		"text/*",
		"text/html,application/xhtml+xml,*/*;q=0.8",
		"text/markdown, text/html",
		"text/markdown;q=0",
		"text/markdown;q=0.4, text/*;q=0.7",
		"text/markdown;q=0.2, */*",
		"text/markdown;q=invalid",
		"text/markdown;charset=ascii",
	]) {
		assert.equal(prefersMarkdown(accept), false, String(accept))
	}
})

test("only successful public documents and document 404s negotiate", async () => {
	const request = new Request("https://goodwatch.app/", { headers: { Accept: "text/markdown" } })
	const headers = new Headers({ Vary: "Accept-Language" })
	const response = markdownDocument(request, 404, headers, "", undefined)!
	assert.equal(response.status, 404)
	assert.equal(response.headers.get("Vary"), "Accept-Language, Accept")
	assert.equal(response.headers.get("Content-Type"), "text/markdown; charset=utf-8")
	assert.match(
		await response.text(),
		/Page not found[\s\S]+https:\/\/goodwatch.app\/llms.txt[\s\S]+https:\/\/goodwatch.app\/sitemaps\/sitemap.xml/i,
	)
	for (const [route, data, pattern] of [
		["routes/_index", null, /IMDb[\s\S]+Rotten Tomatoes[\s\S]+MCP/],
		["routes/discover.($type)", null, /genre, mood, or streaming service/],
		["routes/use-with-ai", null, /https:\/\/goodwatch.app\/mcp/],
		["routes/support", null, /support#write/],
		[
			"routes/movie.$movieKey",
			{ media: { details: { title: "Movie", synopsis: "Example text" } } },
			/# Movie[\s\S]+Example text/,
		],
		["routes/show.$showKey", { media: { details: { title: "Show" } } }, /# Show/],
		[
			"routes/person.$personKey",
			{ profile: { name: "Actor" }, knownFor: [{ title: "Film" }] },
			/# Actor[\s\S]+Film/,
		],
		[
			"routes/$type.top",
			{
				heading: "Top movies",
				rows: [{ rank: 1, title: { card: { title: "Movie" }, to: "/movie/1-movie" } }],
			},
			/1\. \[Movie\]\(https:\/\/goodwatch.app\/movie\/1-movie\)/,
		],
	] as const) {
		const result = markdownDocument(request, 200, new Headers(), route, data)!
		assert.match(await result.text(), pattern)
	}
	assert.equal(variesByAccept("routes/_index", 200), true)
	assert.equal(
		markdownDocument(
			new Request(request.url, { headers: { Accept: "text/html" } }),
			404,
			headers,
			"",
			null,
		),
		undefined,
	)
	assert.equal(markdownDocument(request, 503, headers, "routes/_index", null), undefined)
	assert.equal(markdownDocument(request, 200, headers, "routes/settings", null), undefined)
	assert.equal(
		markdownDocument(new Request(request, { method: "HEAD" }), 200, headers, "routes/_index", null)
			?.body,
		null,
	)
})

test("MCP guide explains the member grant and public discovery", async () => {
	const request = new Request("https://goodwatch.app/use-with-ai", {
		headers: { Accept: "text/markdown" },
	})
	const guide = await markdownDocument(
		request,
		200,
		new Headers(),
		"routes/use-with-ai",
		null,
	)!.text()
	assert.match(guide, /^# GoodWatch MCP server\n/)
	for (const fact of [
		"https://claude.ai/plugins/id/plugin_01Pw8Teot2dNGu5XnDoGMHT8?via=directory",
		"Streamable HTTP",
		"free",
		"no API key",
		"Every MCP tool requires sign-in",
		"mcp:read",
		"mcp:write",
		"self-register",
		"S256 PKCE",
		"Accept: text/markdown",
		"/.well-known/oauth-protected-resource/mcp",
		"/.well-known/oauth-authorization-server/api/auth",
		"/api/auth/oauth2/register",
	])
		assert.ok(guide.includes(fact), fact)
})

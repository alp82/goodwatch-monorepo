import type { TopPage } from "./top-page.server.ts"
import type { LoaderData as TitleData } from "../routes/movie.$movieKey.tsx"
import { CLAUDE_PLUGIN_URL, CONNECTOR_URL, USE_WITH_AI_PATH } from "../ui/connector/connector.ts"

const site = "https://goodwatch.app"
const guide = `[GoodWatch MCP server guide](${site}${USE_WITH_AI_PATH})`
const sitemap = `[sitemap](${site}/sitemaps/sitemap.xml)`
const index = `[site guide](${site}/llms.txt)`
const rankings = `- [Best movies](${site}/movies/top)\n- [Best TV shows](${site}/shows/top)`
export const missingDocument = `# Page not found\n\nGoodWatch could not find this page. Browse the ${index} or the ${sitemap} to find a public page.\n`

/** An exact media range overrides a wildcard even when its quality is lower. */
export function prefersMarkdown(accept?: string | null) {
	if (!accept || !/text\/markdown/i.test(accept)) return false
	const quality = new Map<string, number>()
	for (const range of accept.toLowerCase().match(/(?:[^,"]|"(?:\\.|[^"\\])*")+/g) ?? []) {
		const [type, ...parameters] = range.trim().split(/\s*;\s*/)
		if (!["text/markdown", "text/html", "text/*", "*/*"].includes(type)) continue
		let q = 1
		for (const parameter of parameters) {
			if (parameter.startsWith("q=")) {
				const value = parameter.slice(2)
				q = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value) ? Number(value) : 0
				break
			}
			if (!/^charset=(?:utf-8|"utf-8")$/.test(parameter)) {
				q = -1
				break
			}
		}
		if (q >= 0) quality.set(type, Math.max(q, quality.get(type) ?? 0))
	}
	const html = quality.get("text/html") ?? quality.get("text/*") ?? quality.get("*/*") ?? 0
	return (quality.get("text/markdown") ?? 0) > html
}

const pages = new Map([
	[
		"routes/_index",
		`# GoodWatch\n\nFind your next movie or TV show by mood and taste. Compare IMDb, Letterboxd, Rotten Tomatoes and Metacritic scores, explore titles, and check where they stream.\n\n- [Discover movies and shows](${site}/discover)\n${rankings}\n- ${guide}: ask what to watch in your AI app.\n- [Support](${site}/support)\n- ${index}`,
	],
	[
		"routes/discover.($type)",
		`# Discover movies and TV shows\n\nFind titles by genre, mood, or streaming service. Explore GoodWatch’s ranked lists:\n\n${rankings}`,
	],
	[
		"routes/use-with-ai",
		`# GoodWatch MCP server

In Claude, [add the GoodWatch plugin](${CLAUDE_PLUGIN_URL}) for Watch tonight and Track watching. It includes the connector, so skip manual setup.

For other apps or a manual connection, connect your AI app to the [MCP endpoint](${CONNECTOR_URL}) over Streamable HTTP. GoodWatch is free and requires no API key.

## Connect your account

1. Add the endpoint in Cursor, Claude or ChatGPT and choose OAuth if prompted. The client can discover the issuer from the [protected resource metadata](${site}/.well-known/oauth-protected-resource/mcp).
2. The [authorization server metadata](${site}/.well-known/oauth-authorization-server/api/auth) advertises Better Auth's [dynamic client registration endpoint](${site}/api/auth/oauth2/register). Clients can self-register their redirect URI without pre-issued credentials.
3. Sign in to GoodWatch and choose the permissions to grant. The client exchanges an authorization code using S256 PKCE and sends the access token in the Authorization header as a bearer token.

Every MCP tool requires sign-in. Read tools use \`mcp:read\`, including title searches and personalized recommendations. To log an episode or rate a title, the member must also grant \`mcp:write\`. Public title pages and the homepage can be read without an account using \`Accept: text/markdown\`.

- [App-specific setup instructions](${site}${USE_WITH_AI_PATH}#setup)
- [Connection troubleshooting](${site}/support#ai-app-fixes)`,
	],
	[
		"routes/support",
		`# GoodWatch support\n\n[Write to GoodWatch](${site}/support#write) for help with your account. If a connected app cannot see new features, start a new chat. If it still needs help, disconnect GoodWatch in the app and connect it again.\n\n- [AI app fixes](${site}/support#ai-app-fixes)\n- ${guide}`,
	],
])

const catalogRoutes = new Set([
	"routes/movie.$movieKey",
	"routes/show.$showKey",
	"routes/person.$personKey",
	"routes/$type.top",
])

export function variesByAccept(route: string, status: number) {
	return status === 404 || (status === 200 && (pages.has(route) || catalogRoutes.has(route)))
}

function catalogDocument(route: string, data: unknown) {
	switch (route) {
		case "routes/movie.$movieKey":
		case "routes/show.$showKey": {
			const details = (data as TitleData)?.media?.details
			if (!details) return
			return `# ${details.title}\n\n${[details.release_year, details.synopsis]
				.filter(Boolean)
				.join("\n\n")}`
		}
		case "routes/person.$personKey": {
			const person = data as {
				profile: { name: string; known_for_department: string }
				knownFor: { title: string }[]
			}
			if (!person?.profile) return
			return [
				`# ${person.profile.name}`,
				person.profile.known_for_department,
				...person.knownFor.map((c) => `- ${c.title}`),
			]
				.filter(Boolean)
				.join("\n\n")
		}
		case "routes/$type.top": {
			const page = data as TopPage
			if (!page?.rows) return
			return [
				`# ${page.heading}`,
				page.description,
				page.rows
					.map(
						({ rank, title }) =>
							`${rank}. [${title.card.title.replace(/[\\[\]]/g, "\\$&")}](${site}${title.to})`,
					)
					.join("\n"),
			].join("\n\n")
		}
	}
}

/** Called only for Remix documents, after loaders have resolved redirects and errors. */
export function markdownDocument(
	request: Request,
	status: number,
	headers: Headers,
	route: string,
	data: unknown,
) {
	if (
		!variesByAccept(route, status) ||
		!["GET", "HEAD"].includes(request.method) ||
		!prefersMarkdown(request.headers.get("Accept"))
	)
		return
	const body = status === 404 ? missingDocument : (pages.get(route) ?? catalogDocument(route, data))
	if (!body) return
	headers.set("Content-Type", "text/markdown; charset=utf-8")
	headers.set("Cache-Control", "private, no-store")
	headers.append("Vary", "Accept")
	return new Response(request.method === "HEAD" ? null : body.trimEnd() + "\n", { status, headers })
}

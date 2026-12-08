// What the sign-in and consent pages know about an app connecting through MCP (#570). Shared by the server
// (server/auth/mcp-flow.server.ts) and the pages.

/** How the page shows the app. Verified means GoodWatch knows who it is: it published its details (CIMD), or it registered
 * itself (DCR) under a known app's name with a sign-in that can only return to that app's domain. */
export type ConsentApp = {
	name: string
	firstParty?: boolean
	/** Where its details live (CIMD), or else where it returns to. */
	host: string
	/** Where the browser goes after the answer: a host, or "this computer" for a loopback callback (Claude Code). */
	returnsTo: string
	verified: boolean
	/** How a verified app is known: its published details, or its return address. */
	knownBy?: "published" | "return"
	kind: "claude" | "claude-code" | "chatgpt" | "cursor" | null
}
export type ConsentView = {
	app: ConsentApp
	email: string
	canChange: boolean
	/** Signs the member out and starts the app's request again, for "Not you?". */
	restartUrl: string
}

/** An app waiting for a sign-in: who it is, the signed query that goes back with the sign-in, and where a member who is
 * signed in already continues (the app's request again, which leads to the consent page). */
export type ConnectState = { app: ConsentApp; oauthQuery: string; continueUrl: string }

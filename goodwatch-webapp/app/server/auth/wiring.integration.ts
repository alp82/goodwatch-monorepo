import {
	authTestCrateOrigins,
	authTestValkeyPort,
	authTestSmtpPort,
	authTestMailpitURL,
} from "./store-fixtures.integration.ts"
import assert from "node:assert/strict"
import { before, after, test } from "node:test"
import { createHash, randomUUID } from "node:crypto"
import Redis from "ioredis"
import { localCrateTransport, migrateAuthTables } from "./crate-adapter.server.ts"
import { createGoodwatchAuth } from "./auth.server.ts"
import { AuthMailQueue, smtpTransport } from "./mail.server.ts"
import { ValkeyAuthStorage } from "./secondary-storage.server.ts"

// The MCP suite uses the same database and encrypted signing keys.
const secret = "local-mcp-secret-at-least-32-characters"
const baseURL = "http://localhost:3000"
const sql = localCrateTransport(authTestCrateOrigins)
const redis = new Redis.Cluster([{ host: "127.0.0.1", port: authTestValkeyPort }], {
	natMap: JSON.parse(process.env.AUTH_TEST_VALKEY_NAT ?? "{}"),
	redisOptions: { maxRetriesPerRequest: 0, commandTimeout: 3000 },
})
const storage = new ValkeyAuthStorage(() => redis)
const mail = new AuthMailQueue(
	smtpTransport({ host: "127.0.0.1", port: authTestSmtpPort, localCatcher: true }),
	{ retryDelayMs: 10 },
)
const avatarRefreshes: { userId: string; at: number; photo?: string | null }[] = []
const authOptions = {
	refreshAvatar: async (userId, signIn) => {
		avatarRefreshes.push({ userId, ...signIn })
	},
	sql,
	storage,
	mail,
	baseURL,
	secret,
	google: {
		clientId: "local-google-client",
		clientSecret: "local-google-secret",
	},
} satisfies Parameters<typeof createGoodwatchAuth>[0]
const auth = createGoodwatchAuth(authOptions)
const email = () => `member-${randomUUID()}@example.test`
const password = "a secure password for tests"
const cookie = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ")
async function call(path: string, body?: unknown, cookies = "", ip = "127.0.0.1") {
	return auth.handler(
		new Request(`${baseURL}/api/auth${path}`, {
			method: body === undefined ? "GET" : "POST",
			headers: {
				"content-type": "application/json",
				origin: baseURL,
				cookie: cookies,
				"x-forwarded-for": ip,
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
	)
}
async function messages(address: string) {
	await mail.drain()
	const data = await (await fetch(`${authTestMailpitURL}/api/v1/messages`)).json()
	const found = data.messages.filter((m: any) => m.To.some((t: any) => t.Address === address))
	return Promise.all(
		found
			.reverse()
			.map(async (m: any) => (await fetch(`${authTestMailpitURL}/api/v1/message/${m.ID}`)).json()),
	)
}
const link = (message: any) => message.Text.match(/http:\/\/localhost:3000\/api\/auth\/\S+/)[0]
async function confirmed(address = email()) {
	assert.equal(
		(await call("/sign-up/email", { email: address, name: "Member", password })).status,
		200,
	)
	const response = await auth.handler(new Request(link((await messages(address))[0])))
	assert.ok([200, 302].includes(response.status), await response.clone().text())
	return { address, cookies: cookie(response) }
}
before(async () => {
	await migrateAuthTables(sql)
	await redis.ping()
})
after(async () => {
	await mail.drain()
	redis.disconnect()
})

test("Cursor can register its desktop and hosted OAuth callbacks without an application type", async () => {
	const resource = `${baseURL}/mcp`
	const issuer = createGoodwatchAuth({ ...authOptions, mcp: { resource } })
	const register = (metadata: unknown) =>
		issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/register`, {
				method: "POST",
				headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.3" },
				body: JSON.stringify(metadata),
			}),
		)
	const redirectUris = [
		"cursor://anysphere.cursor-mcp/oauth/callback",
		"https://www.cursor.com/agents/mcp/oauth/callback",
		"http://localhost:8787/callback",
	]
	const metadata = {
		client_name: "Cursor",
		redirect_uris: redirectUris,
		token_endpoint_auth_method: "none",
		grant_types: ["authorization_code", "refresh_token"],
		response_types: ["code"],
	}
	const verifier = "a".repeat(64)
	const challenge = createHash("sha256").update(verifier).digest("base64url")
	for (const callbacks of [
		[redirectUris[2]],
		[redirectUris[2], redirectUris[1]],
		redirectUris,
		[redirectUris[1], redirectUris[2]],
	]) {
		const redirectUri = callbacks[0]
		const registration = await register({ ...metadata, redirect_uris: callbacks })
		assert.equal(registration.status, 201, await registration.clone().text())
		const client = await registration.json()
		assert.equal(client.application_type, "native")
		assert.equal(client.token_endpoint_auth_method, "none")
		assert.deepEqual(client.redirect_uris, callbacks)

		const params = new URLSearchParams({
			client_id: client.client_id,
			redirect_uri: redirectUri,
			response_type: "code",
			resource,
			scope: "mcp:read",
			state: "cursor-test-state",
			code_challenge_method: "S256",
			code_challenge: challenge,
		})
		const response = await issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/authorize?${params}`),
		)
		assert.equal(response.status, 302, await response.clone().text())
		assert.equal(new URL(response.headers.get("location")!, baseURL).pathname, "/sign-in")

		const member = await confirmed()
		const authorized = await issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/authorize?${params}`, {
				headers: { cookie: member.cookies, accept: "application/json" },
			}),
		)
		assert.equal(authorized.status, 200, await authorized.clone().text())
		const consentUrl = new URL((await authorized.json()).url, baseURL)
		const consent = await issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/consent`, {
				method: "POST",
				headers: { cookie: member.cookies, origin: baseURL, "content-type": "application/json" },
				body: JSON.stringify({ accept: true, oauth_query: consentUrl.search.slice(1) }),
			}),
		)
		assert.equal(consent.status, 200, await consent.clone().text())
		const callback = new URL((await consent.json()).url)
		const code = callback.searchParams.get("code")
		assert.ok(code)
		assert.equal(callback.searchParams.get("state"), "cursor-test-state")
		callback.search = ""
		assert.equal(callback.href, redirectUri)

		const token = await issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/token`, {
				method: "POST",
				body: new URLSearchParams({
					grant_type: "authorization_code",
					client_id: client.client_id,
					redirect_uri: redirectUri,
					code,
					code_verifier: verifier,
					resource,
				}),
			}),
		)
		assert.equal(token.status, 200, await token.clone().text())
		assert.equal((await token.json()).scope, "mcp:read")
	}

	const explicitWeb = await register({
		...metadata,
		application_type: "web",
		redirect_uris: [redirectUris[2]],
	})
	assert.equal(explicitWeb.status, 400)
	assert.equal((await explicitWeb.json()).error, "invalid_redirect_uri")

	const hostedOnly = await register({
		...metadata,
		redirect_uris: [redirectUris[1]],
	})
	assert.equal(hostedOnly.status, 201, await hostedOnly.clone().text())
	assert.equal((await hostedOnly.json()).application_type, "web")
})

test("MCP registration throttling returns an OAuth error and a retry delay", async () => {
	const issuer = createGoodwatchAuth({
		...authOptions,
		mcp: { resource: `${baseURL}/mcp` },
		rateLimit: { enabled: true },
	})
	const register = () =>
		issuer.handler(
			new Request(`${baseURL}/api/auth/oauth2/register`, {
				method: "POST",
				headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.14" },
				body: JSON.stringify({
					client_name: "Cursor",
					redirect_uris: ["http://localhost:8787/callback", "http://example.org/callback"],
					token_endpoint_auth_method: "none",
				}),
			}),
		)
	for (let attempt = 0; attempt < 5; attempt++) {
		const rejected = await register()
		assert.equal(rejected.status, 400)
		assert.equal((await rejected.json()).error, "invalid_redirect_uri")
	}
	const limited = await register()
	assert.equal(limited.status, 429)
	assert.equal((await limited.json()).error, "temporarily_unavailable")
	assert.ok(Number(limited.headers.get("retry-after")) > 0)
})

test("a member confirms their email before signing in and receives a 90-day gw session", async () => {
	const address = email()
	const signup = await call("/sign-up/email", {
		email: address,
		name: "Member",
		password,
	})
	assert.equal(signup.status, 200, await signup.clone().text())
	assert.equal(cookie(signup), "")
	assert.equal((await call("/sign-in/email", { email: address, password })).status, 401)
	const message = (await messages(address))[0]
	assert.equal(message.From.Address, "hello@goodwatch.app")
	const verify = await auth.handler(new Request(link(message)))
	assert.match(cookie(verify), /gw.session_token=/)
	const session = await (await call("/get-session", undefined, cookie(verify))).json()
	assert.equal(session.user.email, address)
	assert.ok(
		Math.abs(new Date(session.session.expiresAt).getTime() - Date.now() - 90 * 86400000) < 10000,
	)
})

test("only the newest confirmation works, it expires after 24 hours, and it is single use", async () => {
	const address = email()
	await call("/sign-up/email", { email: address, name: "Member", password })
	const first = link((await messages(address))[0])
	await call("/send-verification-email", { email: address })
	const second = link((await messages(address)).at(-1))
	assert.notEqual(first, second)
	assert.equal((await auth.handler(new Request(first))).status, 401)
	const confirmed = await auth.handler(new Request(second))
	assert.match(cookie(confirmed), /gw.session_token=/)
	assert.equal((await auth.handler(new Request(second))).status, 401)
	const payload = JSON.parse(
		Buffer.from(new URL(second).searchParams.get("token")!.split(".")[1], "base64url").toString(),
	)
	assert.equal(payload.exp - payload.iat, 86400)
})

test("an imported bcrypt password is upgraded to scrypt after successful sign-in", async () => {
	const { hash } = await import("bcryptjs")
	const { verifyPassword } = await import("@goodwatch/auth-stack/crypto")
	const context = await auth.$context
	const address = email()
	const user = await context.internalAdapter.createUser(
		{ email: address, name: "Imported member", emailVerified: true },
		{ method: "email-password" },
	)
	await context.internalAdapter.createAccount({
		userId: user.id,
		providerId: "credential",
		accountId: user.id,
		password: await hash(password, 10),
	})
	assert.equal(
		(
			await call("/sign-in/email", {
				email: address,
				password: "wrong password",
			})
		).status,
		401,
	)
	assert.match((await context.internalAdapter.findCredentialAccount(user.id))!.password!, /^\$2/)
	const response = await call("/sign-in/email", { email: address, password })
	assert.equal(response.status, 200, await response.clone().text())
	const upgraded = (await context.internalAdapter.findCredentialAccount(user.id))!.password!
	assert.doesNotMatch(upgraded, /^\$2/)
	assert.equal(await verifyPassword({ hash: upgraded, password }), true)
	assert.equal((await call("/sign-in/email", { email: address, password })).status, 200)
})

test("a password reset signs the member in, rejects replay, sends a notice and revokes other devices even without a cache index", async () => {
	const member = await confirmed()
	const other = await call("/sign-in/email", {
		email: member.address,
		password,
	})
	const context = await auth.$context
	const oldSession = await (await call("/get-session", undefined, member.cookies)).json()
	await storage.delete(`active-sessions-${oldSession.user.id}`)
	const resetRequest = await call("/request-password-reset", {
		email: member.address,
		redirectTo: `${baseURL}/account/reset`,
	})
	assert.equal(resetRequest.status, 200, await resetRequest.clone().text())
	const resetMail = (await messages(member.address)).at(-1)
	const token = new URL(link(resetMail)).pathname.split("/").at(-1)
	assert.equal((await call("/reset-password", { token, newPassword: "123456789" })).status, 400)
	const changed = await call("/reset-password", {
		token,
		newPassword: "a replacement secure password",
	})
	assert.equal(changed.status, 200, await changed.clone().text())
	assert.match(cookie(changed), /gw.session_token=/)
	assert.equal(
		(await (await call("/get-session", undefined, cookie(changed))).json()).user.email,
		member.address,
	)
	assert.equal(await (await call("/get-session", undefined, member.cookies)).json(), null)
	assert.equal(await (await call("/get-session", undefined, cookie(other))).json(), null)
	assert.equal(
		(
			await call("/reset-password", {
				token,
				newPassword: "another secure replacement",
			})
		).status,
		400,
	)
	assert.match((await messages(member.address)).at(-1).Subject, /password changed/i)
	assert.equal((await call("/sign-in/email", { email: member.address, password })).status, 401)
})

test("sign-up and reset responses conceal membership, duplicate signup emails the owner, and passwords require ten characters", async () => {
	const member = await confirmed()
	const newAddress = email()
	const duplicate = await call("/sign-up/email", {
		email: member.address,
		name: "Member",
		password,
	})
	const fresh = await call("/sign-up/email", {
		email: newAddress,
		name: "Member",
		password,
	})
	assert.deepEqual(await duplicate.json(), await fresh.json())
	assert.match((await messages(member.address)).at(-1).Subject, /already.*account/i)
	const known = await call("/request-password-reset", { email: member.address })
	const unknown = await call("/request-password-reset", { email: email() })
	assert.deepEqual(await known.json(), await unknown.json())
	const wrong = await call("/sign-in/email", {
		email: member.address,
		password: "wrong password",
	})
	const absent = await call("/sign-in/email", {
		email: email(),
		password: "wrong password",
	})
	assert.deepEqual(await wrong.json(), await absent.json())
	assert.equal(
		(
			await call("/sign-up/email", {
				email: email(),
				name: "Member",
				password: "123456789",
			})
		).status,
		400,
	)
})

test("changing a password keeps the current device signed in and signs other devices out even when opting out", async () => {
	const member = await confirmed()
	const other = await call("/sign-in/email", {
		email: member.address,
		password,
	})
	const changed = await call(
		"/change-password",
		{
			currentPassword: password,
			newPassword: "a new password on this device",
			revokeOtherSessions: false,
		},
		member.cookies,
	)
	assert.equal(changed.status, 200, await changed.clone().text())
	assert.equal(await (await call("/get-session", undefined, cookie(other))).json(), null)
	assert.equal(
		(await (await call("/get-session", undefined, cookie(changed))).json()).user.email,
		member.address,
	)
	assert.match((await messages(member.address)).at(-1).Subject, /password changed/i)
})

test("Google OAuth validates state and PKCE, signs in a verified member, and sends Google-only reset guidance", async () => {
	const { createServer } = await import("node:http")
	const { generateKeyPair, exportJWK, SignJWT } = await import("jose")
	const { createHash } = await import("node:crypto")
	const { privateKey, publicKey } = await generateKeyPair("RS256")
	const jwk = {
		...(await exportJWK(publicKey)),
		kid: "local-google-key",
		alg: "RS256",
		use: "sig",
	}
	const address = email()
	let challenge = ""
	const token = await new SignJWT({
		sub: `google-${randomUUID()}`,
		email: address,
		email_verified: true,
		name: "Google member",
		picture: "https://lh3.googleusercontent.com/a/approved-OAuth-picture",
	})
		.setProtectedHeader({ alg: "RS256", kid: jwk.kid })
		.setIssuedAt()
		.setExpirationTime("1h")
		.setIssuer("https://accounts.google.com")
		.setAudience("local-google-client")
		.sign(privateKey)
	const fixture = createServer(async (req, res) => {
		res.setHeader("content-type", "application/json")
		if (req.url === "/certs") {
			res.end(JSON.stringify({ keys: [jwk] }))
			return
		}
		let body = ""
		for await (const chunk of req) body += chunk
		const params = new URLSearchParams(body)
		if (
			params.get("code") !== "local-authorization-code" ||
			createHash("sha256")
				.update(params.get("code_verifier") ?? "")
				.digest("base64url") !== challenge
		) {
			res.statusCode = 400
			res.end(JSON.stringify({ error: "invalid_grant" }))
			return
		}
		res.end(
			JSON.stringify({
				access_token: "local-google-access",
				refresh_token: "local-google-refresh",
				id_token: token,
				token_type: "Bearer",
				expires_in: 3600,
			}),
		)
	})
	await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve))
	const port = (fixture.address() as import("node:net").AddressInfo).port
	const originalFetch = globalThis.fetch
	globalThis.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		if (url.href === "https://oauth2.googleapis.com/token")
			return originalFetch(`http://127.0.0.1:${port}/token`, init)
		if (url.href === "https://www.googleapis.com/oauth2/v3/certs")
			return originalFetch(`http://127.0.0.1:${port}/certs`, init)
		if (!["127.0.0.1", "localhost"].includes(url.hostname))
			throw new Error("External auth network blocked in test")
		return originalFetch(input, init)
	}
	try {
		const start = await call("/sign-in/social", {
			provider: "google",
			callbackURL: `${baseURL}/account`,
		})
		assert.equal(start.status, 200, await start.clone().text())
		const authorization = new URL((await start.json()).url)
		assert.equal(authorization.hostname, "accounts.google.com")
		challenge = authorization.searchParams.get("code_challenge")!
		assert.ok(challenge)
		const state = authorization.searchParams.get("state")!
		const invalid = await call(
			`/callback/google?code=local-authorization-code&state=wrong-state`,
			undefined,
			cookie(start),
		)
		assert.equal(cookie(invalid).includes("gw.session_token="), false)
		const result = await call(
			`/callback/google?code=local-authorization-code&state=${state}`,
			undefined,
			cookie(start),
		)
		assert.match(
			cookie(result),
			/gw.session_token=/,
			result.headers.get("location") ?? (await result.clone().text()),
		)
		assert.equal(
			(await (await call("/get-session", undefined, cookie(result))).json()).user.email,
			address,
		)
		const member = (await (await call("/get-session", undefined, cookie(result))).json()).user
		const refreshes = avatarRefreshes.filter((refresh) => refresh.userId === member.id)
		assert.equal(refreshes.length, 1)
		assert.equal(refreshes[0].photo, "https://lh3.googleusercontent.com/a/approved-OAuth-picture")
		assert.ok(Number.isFinite(refreshes[0].at))
		const again = await call(
			`/callback/google?code=local-authorization-code&state=${state}`,
			undefined,
			cookie(start),
		)
		assert.equal(cookie(again).includes("gw.session_token="), false)
		assert.equal((await call("/request-password-reset", { email: address })).status, 200)
		assert.match((await messages(address)).at(-1).Subject, /sign in with Google/i)
	} finally {
		globalThis.fetch = originalFetch
		await new Promise<void>((resolve) => fixture.close(() => resolve()))
	}
})

test("resends and resets are rate-limited per address, including unknown addresses", async () => {
	const address = email()
	for (let i = 0; i < 5; i++)
		assert.equal((await call("/request-password-reset", { email: address })).status, 200)
	assert.equal((await call("/request-password-reset", { email: address })).status, 429)
	assert.equal((await call("/send-verification-email", { email: address })).status, 429)
})

test("the auth flag gates HTTP endpoints and session resolution, and sign-out applies without memoization", async () => {
	const { handleAuthRequest, setAuthForTest } = await import("./runtime.server.ts")
	const { resolveSession } = await import("../../utils/auth-session.ts")
	const { hasAuthCookie } = await import("../../utils/auth-cookie.ts")
	const member = await confirmed()
	const previous = process.env.BETTER_AUTH_ENABLED
	setAuthForTest(auth)
	try {
		process.env.BETTER_AUTH_ENABLED = "false"
		assert.equal(
			(await handleAuthRequest(new Request(`${baseURL}/api/auth/get-session`))).status,
			404,
		)
		process.env.BETTER_AUTH_ENABLED = "true"
		assert.equal(hasAuthCookie(member.cookies), true)
		assert.equal((await resolveSession(member.cookies)).user?.email, member.address)
		assert.equal((await resolveSession(member.cookies)).user?.email, member.address)
		const signedOut = await handleAuthRequest(
			new Request(`${baseURL}/api/auth/sign-out`, {
				method: "POST",
				headers: { origin: baseURL, cookie: member.cookies },
			}),
		)
		assert.equal(signedOut.status, 200)
		assert.equal((await resolveSession(member.cookies)).user, null)
	} finally {
		if (previous === undefined) delete process.env.BETTER_AUTH_ENABLED
		else process.env.BETTER_AUTH_ENABLED = previous
		setAuthForTest(null)
	}
})

test("SMTP work runs in the background, retries temporary failures, and alerts without addresses after exhaustion", async () => {
	const { renderMetrics } = await import("../metrics/registry.server.ts")
	const transport = smtpTransport({
		host: "127.0.0.1",
		port: authTestSmtpPort,
		localCatcher: true,
	})
	let attempts = 0
	let alerts = 0
	const retrying = new AuthMailQueue(
		{
			sendMail: async (message) => {
				attempts++
				if (attempts < 3) throw new Error("Temporary SMTP outage")
				return transport.sendMail(message)
			},
		},
		{
			retryDelayMs: 10,
			reportFailure: () => {
				alerts++
			},
		},
	)
	const address = email()
	retrying.enqueue(
		address,
		"Retry delivery",
		"A message sent through the local SMTP catcher after retries.",
	)
	assert.equal(attempts, 0)
	await retrying.drain()
	assert.equal(attempts, 3)
	assert.equal(alerts, 0)
	assert.match((await messages(address)).at(-1).Subject, /Retry delivery/)
	const failing = new AuthMailQueue(
		{
			sendMail: async () => {
				throw new Error("Permanent SMTP outage")
			},
		},
		{
			retryDelayMs: 10,
			reportFailure: () => {
				alerts++
			},
		},
	)
	failing.enqueue(email(), "Undelivered notice", "Must exhaust retries and alert.")
	await failing.drain()
	assert.equal(alerts, 1)
	assert.match(renderMetrics(), /goodwatch_auth_mail_total\{outcome="retry"\} [1-9]/)
	assert.match(renderMetrics(), /goodwatch_auth_mail_total\{outcome="failed"\} [1-9]/)
})

test("sessions renew after one day at most, survive a missing Valkey key, and remain revoked after sign-out", async () => {
	const member = await confirmed()
	const first = await (await call("/get-session", undefined, member.cookies)).json()
	const context = await auth.$context
	await context.adapter.update({
		model: "session",
		where: [{ field: "token", value: first.session.token }],
		update: {
			updatedAt: new Date(Date.now() - 86401000),
			expiresAt: new Date(Date.now() + 89 * 86400000),
		},
	})
	const renewed = await call("/get-session", undefined, member.cookies)
	const data = await renewed.json()
	assert.ok(
		Math.abs(new Date(data.session.expiresAt).getTime() - Date.now() - 90 * 86400000) < 10000,
	)
	assert.match(cookie(renewed), /gw.session_token=/)
	const again = await (await call("/get-session", undefined, member.cookies)).json()
	assert.equal(again.session.expiresAt, data.session.expiresAt)
	await storage.delete(data.session.token)
	assert.equal(
		(await (await call("/get-session", undefined, member.cookies)).json()).user.email,
		member.address,
	)
	await call("/sign-out", {}, member.cookies)
	assert.equal(await (await call("/get-session", undefined, member.cookies)).json(), null)
})

test("secondary storage atomically consumes a key once and uses a fixed-window counter across cluster slots", async () => {
	const key = `test-consume:${randomUUID()}`
	await storage.set(key, "one use", 10)
	const results = await Promise.all(Array.from({ length: 24 }, () => storage.getAndDelete(key)))
	assert.equal(results.filter((value) => value === "one use").length, 1)
	assert.equal(await storage.get(key), null)
	const counterKey = `test-counter:${randomUUID()}`
	const counts = await Promise.all(
		Array.from({ length: 24 }, () => storage.increment(counterKey, 30)),
	)
	assert.deepEqual(
		counts.sort((a, b) => a - b),
		Array.from({ length: 24 }, (_, i) => i + 1),
	)
	const ttl = await redis.ttl(`gw:auth:${counterKey}`)
	await storage.increment(counterKey, 600)
	assert.ok((await redis.ttl(`gw:auth:${counterKey}`)) <= ttl)
})

test("a Google-only member requesting a reset receives guidance without gaining a password account", async () => {
	const context = await auth.$context
	const address = email()
	const user = await context.internalAdapter.createUser(
		{ email: address, name: "Google member", emailVerified: true },
		{ method: "email-password" },
	)
	await context.internalAdapter.createAccount({
		userId: user.id,
		providerId: "google",
		accountId: `google-${randomUUID()}`,
	})
	const request = await call("/request-password-reset", { email: address })
	assert.equal(request.status, 200)
	const unknown = await call("/request-password-reset", { email: email() })
	assert.deepEqual(await request.json(), await unknown.json())
	assert.match((await messages(address)).at(-1).Subject, /sign in with Google/i)
	assert.equal((await call("/sign-in/email", { email: address, password })).status, 401)
})

test("request limits also apply per IP across different addresses", async () => {
	for (let i = 0; i < 30; i++)
		assert.equal(
			(await call("/request-password-reset", { email: email() }, "", "203.0.113.11")).status,
			200,
		)
	assert.equal(
		(await call("/request-password-reset", { email: email() }, "", "203.0.113.11")).status,
		429,
	)
})

test("a Google identity with an unconfirmed email cannot create a first session", async () => {
	const { generateKeyPair, exportJWK, SignJWT } = await import("jose")
	const { privateKey, publicKey } = await generateKeyPair("RS256")
	const jwk = {
		...(await exportJWK(publicKey)),
		kid: "unconfirmed-google-key",
		alg: "RS256",
	}
	const token = await new SignJWT({
		sub: `google-${randomUUID()}`,
		email: email(),
		email_verified: false,
		name: "Unconfirmed Google member",
	})
		.setProtectedHeader({ alg: "RS256", kid: jwk.kid })
		.setIssuedAt()
		.setExpirationTime("1h")
		.setIssuer("https://accounts.google.com")
		.setAudience("local-google-client")
		.sign(privateKey)
	const originalFetch = globalThis.fetch
	globalThis.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		if (url.href === "https://www.googleapis.com/oauth2/v3/certs")
			return Response.json({ keys: [jwk] })
		if (!["localhost", "127.0.0.1"].includes(url.hostname))
			throw new Error("External auth network blocked in test")
		return originalFetch(input, init)
	}
	try {
		const result = await call("/sign-in/social", {
			provider: "google",
			idToken: { token },
		})
		assert.equal(cookie(result).includes("gw.session_token="), false)
		assert.ok([401, 403].includes(result.status), await result.clone().text())
	} finally {
		globalThis.fetch = originalFetch
	}
})

test("a legacy password upgrade cannot overwrite a password changed concurrently", async () => {
	const { hash } = await import("bcryptjs")
	const { hashPassword, verifyPassword } = await import("@goodwatch/auth-stack/crypto")
	const context = await auth.$context
	const address = email()
	const user = await context.internalAdapter.createUser(
		{ email: address, name: "Imported member", emailVerified: true },
		{ method: "email-password" },
	)
	const account = await context.internalAdapter.createAccount({
		userId: user.id,
		providerId: "credential",
		accountId: user.id,
		password: await hash(password, 10),
	})
	const replacement = "a concurrently changed password"
	let conflict = true
	const racing = createGoodwatchAuth({
		sql: async (stmt, args) => {
			if (conflict && stmt.startsWith("UPDATE doc.auth_account ")) {
				conflict = false
				await context.internalAdapter.updateAccount(account.id, {
					password: await hashPassword(replacement),
				})
			}
			return sql(stmt, args)
		},
		encryptionSecret: "disposable-local-auth-integration-key-548",
		storage,
		mail,
		baseURL,
		secret,
		google: {
			clientId: "local-google-client",
			clientSecret: "local-google-secret",
		},
	})
	const response = await racing.handler(
		new Request(`${baseURL}/api/auth/sign-in/email`, {
			method: "POST",
			headers: { "content-type": "application/json", origin: baseURL },
			body: JSON.stringify({ email: address, password }),
		}),
	)
	assert.equal(response.status, 401, await response.clone().text())
	assert.equal(cookie(response), "")
	const current = await context.internalAdapter.findCredentialAccount(user.id)
	assert.equal(await verifyPassword({ hash: current!.password!, password: replacement }), true)
	assert.equal(
		(await call("/sign-in/email", { email: address, password: replacement })).status,
		200,
	)
})

test("Google linking requires a verified provider address before joining an existing confirmed account", async () => {
	const member = await confirmed()
	const session = await (await call("/get-session", undefined, member.cookies)).json()
	const { generateKeyPair, exportJWK, SignJWT } = await import("jose")
	const { privateKey, publicKey } = await generateKeyPair("RS256")
	const jwk = {
		...(await exportJWK(publicKey)),
		kid: "google-link-key",
		alg: "RS256",
	}
	const subject = `google-${randomUUID()}`
	const token = (verified: boolean) =>
		new SignJWT({
			sub: subject,
			email: member.address,
			email_verified: verified,
			name: "Google member",
		})
			.setProtectedHeader({ alg: "RS256", kid: jwk.kid })
			.setIssuedAt()
			.setExpirationTime("1h")
			.setIssuer("https://accounts.google.com")
			.setAudience("local-google-client")
			.sign(privateKey)
	const originalFetch = globalThis.fetch
	globalThis.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		if (url.href === "https://www.googleapis.com/oauth2/v3/certs")
			return Response.json({ keys: [jwk] })
		if (!["localhost", "127.0.0.1"].includes(url.hostname))
			throw new Error("External auth network blocked in test")
		return originalFetch(input, init)
	}
	try {
		const unconfirmed = await call("/sign-in/social", {
			provider: "google",
			idToken: { token: await token(false) },
		})
		assert.equal(cookie(unconfirmed).includes("gw.session_token="), false)
		assert.ok([401, 403].includes(unconfirmed.status), await unconfirmed.clone().text())
		const confirmed = await call("/sign-in/social", {
			provider: "google",
			idToken: { token: await token(true) },
		})
		assert.equal(confirmed.status, 200, await confirmed.clone().text())
		assert.equal(
			(await (await call("/get-session", undefined, cookie(confirmed))).json()).user.id,
			session.user.id,
		)
	} finally {
		globalThis.fetch = originalFetch
	}
})

test("server session checks bypass HTTP throttling while the public session endpoint stays limited", async () => {
	const member = await confirmed()
	const limited = createGoodwatchAuth({
		sql,
		storage,
		mail,
		baseURL,
		secret,
		google: {
			clientId: "local-google-client",
			clientSecret: "local-google-secret",
		},
		rateLimit: {
			enabled: true,
			max: 1,
			window: 3600,
			storage: "secondary-storage",
		},
	})
	const { setAuthForTest } = await import("./runtime.server.ts")
	const { resolveSession } = await import("../../utils/auth-session.ts")
	const previous = process.env.BETTER_AUTH_ENABLED
	setAuthForTest(limited)
	process.env.BETTER_AUTH_ENABLED = "true"
	try {
		assert.equal((await resolveSession(member.cookies)).user?.email, member.address)
		assert.equal((await resolveSession(member.cookies)).user?.email, member.address)
		const request = new Request(`${baseURL}/api/auth/get-session`, {
			headers: { cookie: member.cookies, "x-forwarded-for": "203.0.113.52" },
		})
		assert.equal((await limited.handler(request.clone())).status, 200)
		assert.equal((await limited.handler(request.clone())).status, 429)
	} finally {
		if (previous === undefined) delete process.env.BETTER_AUTH_ENABLED
		else process.env.BETTER_AUTH_ENABLED = previous
		setAuthForTest(null)
	}
})

test("a full background mail queue does not reveal membership through password-reset responses", async () => {
	const { address } = await confirmed()
	let release!: () => void
	let started!: () => void
	let alerts = 0
	const blocked = new Promise<void>((resolve) => {
		release = resolve
	})
	const sending = new Promise<void>((resolve) => {
		started = resolve
	})
	const queue = new AuthMailQueue(
		{
			sendMail: async () => {
				started()
				await blocked
			},
		},
		{
			reportFailure: () => {
				alerts++
			},
		},
	)
	queue.enqueue(email(), "Local queue test", "Synthetic message")
	await sending
	for (let n = 0; n < 1000; n++) queue.enqueue(email(), "Local queue test", "Synthetic message")
	const overloaded = createGoodwatchAuth({
		sql,
		storage,
		mail: queue,
		baseURL,
		secret,
		google: {
			clientId: "local-google-client",
			clientSecret: "local-google-secret",
		},
	})
	const reset = (email: string) =>
		overloaded.handler(
			new Request(`${baseURL}/api/auth/request-password-reset`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: baseURL,
					"x-forwarded-for": "127.0.0.99",
				},
				body: JSON.stringify({ email }),
			}),
		)
	try {
		const known = await reset(address)
		const unknown = await reset(email())
		assert.equal(known.status, 200)
		assert.equal(unknown.status, known.status)
		assert.deepEqual(await known.json(), await unknown.json())
		assert.equal(alerts, 1)
	} finally {
		release()
		await queue.drain()
	}
})

test("sign-up, sign-in and the server's session read work under remix-serve's fetch polyfill", async () => {
	// remix-serve installs @remix-run/web-fetch (the app has no v3_singleFetch). With it, every second request
	// to CrateDB failed, Response.json and Headers#getSetCookie were missing.
	const member = await confirmed()
	const { installGlobals } = await import("@remix-run/node")
	const { handleAuthRequest, setAuthForTest } = await import("./runtime.server.ts")
	const { resolveSession } = await import("../../utils/auth-session.ts")
	const names = ["fetch", "Request", "Response", "Headers", "FormData"] as const
	const original = Object.fromEntries(names.map((name) => [name, globalThis[name]]))
	const previous = process.env.BETTER_AUTH_ENABLED
	installGlobals()
	setAuthForTest(auth)
	process.env.BETTER_AUTH_ENABLED = "true"
	try {
		const post = (path: string, body: unknown) =>
			handleAuthRequest(
				new Request(`${baseURL}/api/auth${path}`, {
					method: "POST",
					headers: { "content-type": "application/json", origin: baseURL },
					body: JSON.stringify(body),
				}),
			)
		for (let attempt = 0; attempt < 3; attempt++) {
			const signedIn = await post("/sign-in/email", {
				email: member.address,
				password,
			})
			assert.equal(signedIn.status, 200, await signedIn.clone().text())
		}
		const signup = await post("/sign-up/email", {
			email: email(),
			name: "",
			password,
		})
		assert.equal(signup.status, 200, await signup.clone().text())
		assert.deepEqual(await signup.json(), {
			status: true,
			message: "Check your inbox to continue.",
		})
		assert.equal((await resolveSession(member.cookies)).user?.email, member.address)
	} finally {
		Object.assign(globalThis, original)
		if (previous === undefined) delete process.env.BETTER_AUTH_ENABLED
		else process.env.BETTER_AUTH_ENABLED = previous
		setAuthForTest(null)
	}
})

test("a scrypt sign-in paused before session insertion cannot survive a concurrent password change", async () => {
	const member = await confirmed()
	const context = await auth.$context
	const user = await context.internalAdapter.findUserByEmail(member.address)
	assert.ok(user)
	const account = await context.internalAdapter.findCredentialAccount(user.user.id)
	assert.ok(account)
	const { hashPassword } = await import("@goodwatch/auth-stack/crypto")
	const newPasswordHash = await hashPassword("a different secure password")
	let changed = false
	const delayed = createGoodwatchAuth({
		sql: async (statement, args) => {
			if (!changed && statement.startsWith("INSERT INTO doc.auth_session (")) {
				changed = true
				await context.adapter.update({
					model: "account",
					where: [{ field: "id", value: account.id }],
					update: { password: newPasswordHash },
				})
			}
			return sql(statement, args)
		},
		encryptionSecret: "disposable-local-auth-integration-key-548",
		storage,
		mail,
		baseURL,
		secret,
		google: {
			clientId: "local-google-client",
			clientSecret: "local-google-secret",
		},
	})
	const response = await delayed.handler(
		new Request(`${baseURL}/api/auth/sign-in/email`, {
			method: "POST",
			headers: { "content-type": "application/json", origin: baseURL },
			body: JSON.stringify({ email: member.address, password }),
		}),
	)
	assert.ok(changed)
	assert.equal(response.status, 401)
	assert.equal(cookie(response), "")
})

test("signing in on a twenty-first device revokes the oldest session and removes its Valkey entry", async () => {
	const member = await confirmed()
	const first = await (await call("/get-session", undefined, member.cookies)).json()
	assert.ok(await storage.get(first.session.token))
	let newestCookie = member.cookies
	for (let i = 0; i < 20; i++) {
		const login = await call("/sign-in/email", {
			email: member.address,
			password,
		})
		assert.equal(login.status, 200, await login.clone().text())
		newestCookie = cookie(login)
	}
	assert.equal(await storage.get(first.session.token), null)
	assert.equal(
		JSON.parse((await storage.get(`active-sessions-${first.user.id}`)) ?? "[]").length,
		20,
	)
	assert.equal(await (await call("/get-session", undefined, member.cookies)).json(), null)
	assert.equal(
		(await (await call("/get-session", undefined, newestCookie)).json()).user.email,
		member.address,
	)
})

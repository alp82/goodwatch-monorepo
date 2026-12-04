// Creates disposable members through the real Better Auth/Crate adapter, never imported users.
import { readFile, writeFile } from "node:fs/promises"
import { hashPassword } from "@goodwatch/auth-stack/crypto"
import Redis from "ioredis"
import {
	crateAuthTransport,
	migrateAuthTables,
} from "../../goodwatch-webapp/app/server/auth/crate-adapter.server.ts"
import { createGoodwatchAuth } from "../../goodwatch-webapp/app/server/auth/auth.server.ts"
import { ValkeyAuthStorage } from "../../goodwatch-webapp/app/server/auth/secondary-storage.server.ts"
const [resourceFile, out] = process.argv.slice(2)
const config = JSON.parse(await readFile(resourceFile, "utf8"))
const origin = new URL(config.crate_url).origin
const sql = crateAuthTransport([origin])
if (
	(await sql("SELECT name FROM sys.cluster")).rows[0][0] !== config.network ||
	!config.network.startsWith("gw-application-replay-")
)
	throw new Error("Disposable fixture database required")
await migrateAuthTables(sql)
console.log("Fixture auth schema ready")
const redis = new Redis.Cluster([{ host: config.cache.address, port: 6379 }], {
	redisOptions: { maxRetriesPerRequest: 0, commandTimeout: 3000 },
})
const auth = createGoodwatchAuth({
	sql,
	storage: new ValkeyAuthStorage(() => redis),
	mail: {
		enqueue() {
			throw new Error("Fixture forbids outbound email")
		},
	},
	baseURL: "http://fixture.invalid",
	secret: config.auth.secret,
	encryptionSecret: config.auth.encryptionSecret,
	encryptionKeys: config.auth.keys,
	google: { clientId: "fixture-client", clientSecret: "fixture-secret" },
})
const context = await auth.$context
console.log("Fixture auth runtime ready")
const members = []
for (const name of ["Fixture member A", "Fixture member B"]) {
	const user = await context.internalAdapter.createUser(
		{ email: `fixture-${Date.now()}-${members.length}@fixture.invalid`, name, emailVerified: true },
		{ method: "email-password" },
	)
	console.log("Fixture member created")
	const password = "disposable-fixture-password-for-local-replay"
	await context.internalAdapter.createAccount({
		userId: user.id,
		providerId: "credential",
		accountId: user.id,
		password: await hashPassword(password),
	})
	console.log("Fixture credential account created")
	const response = await auth.handler(
		new Request("http://fixture.invalid/api/auth/sign-in/email", {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: "http://fixture.invalid" },
			body: JSON.stringify({ email: user.email, password }),
		}),
	)
	console.log("Fixture sign-in responded", response.status)
	if (response.status !== 200) throw new Error(`Fixture sign-in failed: ${response.status}`)
	const cookie = response.headers
		.getSetCookie()
		.map((value) => value.split(";")[0])
		.join("; ")
	if (!cookie.includes("gw.session_token="))
		throw new Error("Native sign-in did not issue a session")
	members.push({ id: user.id, name, cookie })
}
await writeFile(out, JSON.stringify(members), { mode: 0o600 })
await redis.quit()
console.log(`Created ${members.length} disposable native member sessions`)

import test from "node:test"
import assert from "node:assert/strict"
import { build } from "esbuild"
import { DEFAULT_VISIBILITY } from "../../domain/profile.ts"

async function fixture() {
	const mocks: Record<string, string> = {
		"~/telemetry/product-analytics.server":
			'import {db} from "~/utils/crate";export const captureProductEvent=(user,event)=>(db.events??=[]).push([user,event])',
		"~/server/profile/taste-invite.server":
			'import {db} from "~/utils/crate";export async function inviteTitles(){if(db.short)throw new Response(null,{status:404});return Array(5)}',
		"~/utils/crate": `export const db={user:"owner",visibility:${JSON.stringify(DEFAULT_VISIBILITY)},writes:[],owner:"owner"}
 export const query=async (sql,args)=>db.read?db.read(sql,args):sql.includes("user_badge")?[{step:1}]:[{owner_id:db.owner,source:"list",titles:["movie:12"]}]
 export const execute=async(sql,args)=>{db.writes.push({sql,args});return {rowcount:1}}`,
		"~/utils/auth":
			'import {db} from "~/utils/crate";export const getUserIdFromRequest=async()=>db.user',
		"~/server/deployed.server": "export const isDeployed=()=>true",
		"~/server/profile/settings.server":
			'import {db} from "~/utils/crate";export const getProfileSettings=async()=>db',
		"~/server/share-lists/view.server":
			'import {db} from "~/utils/crate";export const getProfileByHandle=async()=>({userId:db.owner});export const getList=async id=>({id,userId:db.owner,visibility:"public",items:[{media_type:"movie",tmdb_id:12}]})',
		"~/server/recap/recap.server": "export const storedRecap=async()=>null,recapKeys=()=>[]",
		"~/server/community/block.server":
			'import {db} from "~/utils/crate";export const hiddenFrom=async()=>new Set(db.hidden)',
		"~/server/taste/member-match.server": "export const getMemberMatch=async()=>null",
		"~/server/badges/record.server": "export const schedule=()=>{}",
	}
	const result = await build({
		stdin: {
			contents:
				'export {growthCounts} from "./app/server/badges/growth.server";export {action} from "./app/routes/api.share-visit";export {db} from "~/utils/crate";export {installVisits,signupVisit,roomVisit} from "~/server/badges/visits"',
			resolveDir: process.cwd(),
		},
		bundle: true,
		format: "esm",
		platform: "node",
		write: false,
		define: {
			"process.env.BETTER_AUTH_SECRET": '"test-only"',
			"process.env.APP_ORIGIN": '"https://example.org"',
		},
		plugins: [
			{
				name: "fixture",
				setup(b) {
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in mocks ? { path, namespace: "mock" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({
						contents: mocks[path],
						resolveDir: process.cwd(),
					}))
				},
			},
		],
	})
	return import(
		"data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")
	)
}

test("only owner can mint, only anonymous human first landing counts; privacy, identity and item rechecked", async () => {
	const { action, db, installVisits, signupVisit, roomVisit } = await fixture()
	const post = (
		op: string,
		path: string,
		token = "",
		cookie = "",
		origin = "https://example.org",
	): Promise<Response> =>
		action({
			request: new Request("https://example.org/api/share-visit", {
				method: "POST",
				headers: {
					origin,
					cookie,
					"user-agent":
						"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
				},
				body: JSON.stringify({ action: op, path, token }),
			}),
		})
	const path = "/u/ana/lists/1234567890"
	const proof = await (await post("share", path)).text()
	assert.match(proof, /^[\w-]{43}$/)
	await post("land", path, proof)
	db.user = "other"
	assert.equal(await (await post("share", path)).text(), "")
	db.user = null
	await post("land", path, proof, "", "https://elsewhere.org")
	await post("land", "/u/ana/lists/9876543210", proof)
	db.owner = "reassigned"
	await post("land", path, proof)
	db.owner = "owner"
	db.visibility.lists = "me"
	await post("land", path, proof)
	assert.equal(db.writes.length, 0)
	db.visibility.lists = "everyone"
	const response = await post("land", path, proof)
	const cookie = response.headers.get("set-cookie")!
	assert.equal(response.status, 201)
	await post("land", path, proof, cookie)
	assert.equal(db.writes.length, 1)
	assert.deepEqual(db.writes[0].args.slice(1, 5), ["owner", "list", "1234567890", ["movie:12"]])
	await post("explore", "/movie/12-example", "", cookie)
	assert.deepEqual(db.writes[1].args, ["movie:12", db.writes[0].args[0]])
	installVisits(async (sql: string, args: unknown[]) => db.writes.push({ sql, args }))
	await signupVisit(cookie, "new", new Date())
	assert.deepEqual(db.writes[2].args.slice(0, 2), ["new", db.writes[0].args[0]])
	await roomVisit("room", "seat", 100, "host")
	await roomVisit("room", "seat", 200, undefined, "new")
	assert.deepEqual(db.writes[3].args.slice(1, 4), ["host", "yepwatch", "room"])
	assert.equal(db.writes[4].args[1], db.writes[3].args[0])
})

test("only the first owner receives post-signup credit and blocked, unverified or pre-existing members do not qualify", async () => {
	const { db, growthCounts } = await fixture()
	const visit = {
		source: "list",
		visitor_id: "v",
		invitee_id: "new",
		landed_at: 100,
		item: "list",
		titles: [],
	}
	let winner = "v"
	db.read = (sql: string) => {
		if (sql.includes("ORDER BY landed_at")) return [{ visitor_id: winner }]
		if (sql.includes("profile_opened")) return [visit]
		if (sql.includes("user_badge_activity"))
			return Array.from({ length: 10 }, (_, i) => ({
				payload: JSON.stringify({ type: "movie", id: i + 1, source: "web", score: 7, at: 300 + i }),
			}))
		return []
	}
	const count = async (created: number | null) =>
		(await growthCounts("owner", async () => created))["growth-inspired-to-join"] ?? 0
	assert.equal(await count(null), 0)
	assert.equal(await count(99), 0)
	assert.equal(await count(200), 1)
	winner = "another"
	assert.equal(await count(200), 0)
	winner = "v"
	db.hidden = ["new"]
	assert.equal(await count(200), 0)
	db.hidden = []
	for (const key of ["scores", "wishlist", "seen", "shows"]) db.visibility[key] = "me"
	assert.equal(await count(200), 0)
})

test("an owner's links record at most DAILY_LANDINGS new visitors per UTC day, so a script can't flood the table", async () => {
	const { action, db } = await fixture()
	// The bundled fixture module is shared with the tests above.
	Object.assign(db, {
		user: "owner",
		owner: "owner",
		writes: [],
		visibility: { ...DEFAULT_VISIBILITY, lists: "everyone" },
	})
	const land = async (token: string) =>
		action({
			request: new Request("https://example.org/api/share-visit", {
				method: "POST",
				headers: {
					origin: "https://example.org",
					"user-agent":
						"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
				},
				body: JSON.stringify({ action: "land", path: "/u/ana/lists/1234567890", token }),
			}),
		})
	const proof = await (
		await action({
			request: new Request("https://example.org/api/share-visit", {
				method: "POST",
				headers: {
					origin: "https://example.org",
					"user-agent":
						"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
				},
				body: JSON.stringify({ action: "share", path: "/u/ana/lists/1234567890" }),
			}),
		})
	).text()
	db.user = null
	let today = 499
	const counted: unknown[][] = []
	db.read = (sql: string, args: unknown[]) => {
		if (sql.includes("count(*)")) {
			counted.push(args)
			return [{ n: today }]
		}
		return []
	}
	assert.equal((await land(proof)).status, 201)
	assert.equal(counted[0][0], "owner")
	assert.equal(+new Date(counted[0][1] as number) % 86400000, 0)
	today = 500
	assert.equal((await land(proof)).status, 204)
	assert.equal(db.writes.length, 1)
})

test("an invite must still have five titles for credit and only credits the first guest landing", async () => {
	const { action, db } = await fixture()
	Object.assign(db, {
		user: "owner",
		owner: "owner",
		writes: [],
		events: [],
		read: undefined,
		visibility: { ...DEFAULT_VISIBILITY },
	})
	const post = (op: string, token = "", cookie = "") =>
		action({
			request: new Request("https://example.org/api/share-visit", {
				method: "POST",
				headers: {
					origin: "https://example.org",
					cookie,
					"user-agent":
						"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
				},
				body: JSON.stringify({ action: op, path: "/u/ana/taste/invite", token }),
			}),
		})
	const proof = await (await post("share")).text()
	db.user = null
	db.short = true
	await post("land", proof)
	assert.equal(db.writes.length, 0)
	db.short = false
	const response = await post("land", proof)
	await post("land", proof, response.headers.get("set-cookie")!)
	assert.equal(db.writes.length, 1)
	assert.equal(db.writes[0].args[2], "taste")
	assert.deepEqual(db.events, [
		["owner", "taste invite requested"],
		["owner", "taste invite opened"],
	])
})

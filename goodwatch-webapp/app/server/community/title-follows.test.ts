// The route and loader behind the people you follow beside the score, against a scripted database: members only,
// private, keyed reads, current follows and blocks, and Talk's review rules.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"

async function fixture() {
	const stubs: Record<string, string> = {
		"~/utils/auth":
			'import {db} from "~/utils/crate";export const getUserIdFromRequest=async()=>db.viewer',
		"@remix-run/node": "export const json=(data,init)=>Response.json(data,init)",
		"~/utils/crate": `
export const db={viewer:"me",follows:[],hidden:[],scores:[],profiles:[],settings:[],reviews:[],hiddenForMe:[],watched:false,reads:[]}
export async function execute(sql){throw Error("no writes: "+sql)}
export const timestampsAsMillis=(row)=>row
export async function query(sql,args){
 db.reads.push(sql)
 if(/JOIN/i.test(sql))throw Error("no joins: "+sql)
 if(sql.includes("doc.auth_"))throw Error("doc.auth_* is off limits")
 if(sql.includes("doc.user_score")){
  if(!sql.includes("user_id = ANY(?)")||!sql.includes("tmdb_id = ?")||!sql.includes("media_type = ?"))throw Error("unkeyed: "+sql)
  return db.scores.filter(s=>args[0].includes(s.user_id))}
 if(sql.includes("doc.user_profile")){
  if(!sql.includes("deleted_at IS NULL"))throw Error("missing account check")
  return db.profiles.filter(p=>args[0].includes(p.user_id))}
 if(sql.includes("doc.user_setting"))return db.settings.filter(s=>args[0].includes(s.user_id))
 if(sql.includes("doc.talk_review")){
  if(!sql.includes("user_id = ANY(?)"))throw Error("unkeyed: "+sql)
  return db.reviews.filter(r=>args[0].includes(r.user_id))}
 if(sql.includes("doc.talk_hidden")){
  if(!sql.includes("user_id = ?")||!sql.includes("target = ANY(?)"))throw Error("unkeyed: "+sql)
  db.hiddenAsked=args[1]
  return db.hiddenForMe.filter(t=>args[1].includes(t)).map(target=>({target}))}
 if(sql.includes("doc.user_avatar"))return []
 throw Error("unexpected: "+sql)
}`,
		"./block.server":
			'import {db} from "~/utils/crate";export const hiddenFrom=async()=>{db.reads.push("blocks");return new Set(db.hidden)}',
		"./follow.server":
			'import {db} from "~/utils/crate";export const followingIds=async()=>{db.reads.push("follows");return new Set(db.follows)}',
		"~/server/talk/stream.server":
			'import {db} from "~/utils/crate";export const hasWatched=async()=>{db.reads.push("watched");return db.watched}',
		"~/server/profile/avatar-choice.server":
			'export const resolveAvatar=async()=>({url:null,color:"sky"})',
		"~/server/taste-portrait/display.server": "export const titleDisplays=async()=>new Map()",
	}
	const out = await build({
		stdin: {
			contents:
				'export {loader} from "./app/routes/api.community.title";export {db} from "~/utils/crate"',
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		alias: { "~": path.resolve("app") },
		write: false,
		plugins: [
			{
				name: "stubs",
				setup(b) {
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
						contents: stubs[path],
						resolveDir: process.cwd(),
					}))
				},
			},
		],
	})
	return import(
		`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}#${Math.random()}`
	)
}

const ask = (loader: (a: { request: Request }) => Promise<Response>, key = "movie:603") =>
	loader({ request: new Request(`https://goodwatch.app/api/community/title?key=${key}`) })

function seed(db: Record<string, unknown>) {
	db.follows = ["ana", "bo", "cy"]
	db.scores = [
		{ user_id: "ana", score: 8, review: "A slow start, then it never lets go." },
		{ user_id: "bo", score: 9, review: null },
		{ user_id: "cy", score: 6, review: "The twin was the father all along, sadly." },
	]
	db.profiles = ["ana", "bo", "cy"].map((user_id) => ({
		user_id,
		handle: user_id + "_x",
		created_at: Date.parse("2026-11-01T00:00:00Z"),
	}))
	db.settings = [{ user_id: "bo", key: "profile_visibility", value: '{"scores":"members"}' }]
	db.reviews = [
		{ user_id: "ana", state: "live", spoiler: "none", deleted_at: null },
		{ user_id: "cy", state: "live", spoiler: "author", deleted_at: null },
	]
}

test("guests get nothing, privately, and nothing is read", async () => {
	const { loader, db } = await fixture()
	db.viewer = null
	const res = await ask(loader)
	assert.equal(res.status, 401)
	assert.equal(res.headers.get("Cache-Control"), "private, no-store")
	assert.deepEqual(await res.json(), { people: [], more: 0 })
	assert.deepEqual(db.reads, [])
})

test("a bad key is refused before any read", async () => {
	const { loader, db } = await fixture()
	assert.equal((await ask(loader, "movie:abc")).status, 400)
	assert.equal((await ask(loader, "episode:1")).status, 400)
	assert.deepEqual(db.reads, [])
})

test("following nobody stops after the follows list", async () => {
	const { loader, db } = await fixture()
	const res = await ask(loader)
	assert.deepEqual(await res.json(), { people: [], more: 0 })
	assert.deepEqual(db.reads, ["follows"])
})

test("nobody you follow scored it: no profile or review reads", async () => {
	const { loader, db } = await fixture()
	db.follows = ["ana"]
	assert.deepEqual(await (await ask(loader)).json(), { people: [], more: 0 })
	assert.ok(!db.reads.some((r: string) => r.includes("user_profile") || r.includes("talk_review")))
})

test("members see faces, scores and Talk's review previews, covered where Talk covers them", async () => {
	const { loader, db } = await fixture()
	seed(db)
	const res = await ask(loader)
	assert.equal(res.headers.get("Cache-Control"), "private, no-store")
	const body = await res.json()
	assert.deepEqual(body, {
		people: [
			{
				handle: "ana_x",
				score: 8,
				review: { anchor: "review-ana-movie-603", text: "A slow start, then it never lets go." },
				avatar: { url: null, color: "sky" },
			},
			{
				handle: "cy_x",
				score: 6,
				review: { anchor: "review-cy-movie-603", text: null },
				avatar: { url: null, color: "sky" },
			},
			{ handle: "bo_x", score: 9, avatar: { url: null, color: "sky" } },
		],
		more: 0,
	})
	assert.ok(db.reads.includes("watched"), "spoiler review checks whether the viewer watched")
	assert.ok(!JSON.stringify(body).includes("twin"), "covered words never leave the server")
})

test("a viewer who watched it reads the spoiler review", async () => {
	const { loader, db } = await fixture()
	seed(db)
	db.watched = true
	const body = await (await ask(loader)).json()
	assert.equal(
		body.people.find((p: { handle: string }) => p.handle === "cy_x").review.text,
		"The twin was the father all along, sadly.",
	)
})

test("blocks either way apply on every load; a saved Scores “Only me” no longer hides anyone (Q97)", async () => {
	const { loader, db } = await fixture()
	seed(db)
	db.hidden = ["ana"]
	db.settings = [{ user_id: "bo", key: "profile_visibility", value: '{"scores":"me"}' }]
	const body = await (await ask(loader)).json()
	assert.deepEqual(
		body.people.map((p: { handle: string }) => p.handle),
		["cy_x", "bo_x"],
	)
})

test("an unfollow shows on the next load", async () => {
	const { loader, db } = await fixture()
	seed(db)
	db.follows = ["bo"]
	const body = await (await ask(loader)).json()
	assert.deepEqual(
		body.people.map((p: { handle: string }) => p.handle),
		["bo_x"],
	)
})

test("a review hidden for the viewer in Talk drops its preview but keeps the score", async () => {
	const { loader, db } = await fixture()
	seed(db)
	db.hiddenForMe = ["review:ana:movie:603"]
	const body = await (await ask(loader)).json()
	const ana = body.people.find((p: { handle: string }) => p.handle === "ana_x")
	assert.equal(ana.review, undefined)
	assert.equal(ana.score, 8)
})

test("Talk's hidden flags are read by key, for the live reviews shown and nothing else", async () => {
	const { loader, db } = await fixture()
	seed(db)
	db.scores[1].review = "Words that never went live in Talk."
	db.reviews.push({ user_id: "bo", state: "held", spoiler: "none", deleted_at: null })
	db.hiddenForMe = ["review:ana:movie:603", "post:elsewhere"]
	const body = await (await ask(loader)).json()
	assert.deepEqual(db.hiddenAsked, ["review:ana:movie:603", "review:cy:movie:603"])
	assert.equal(body.people.find((p: { handle: string }) => p.handle === "ana_x").review, undefined)
})

import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"

// Run the real privacy filter, score pairing, ranking and cache-hit path without external stores.
async function fixture() {
	const stubs: Record<string, string> = {
		"~/utils/auth":
			'import {db} from "~/utils/crate";export const getUserIdFromRequest=async()=>db.viewer',
		"@remix-run/node": "export const json=(data,init)=>Response.json(data,init)",
		"~/utils/crate": `
 export const db={profiles:["better","short","thin","blocked","private","old","viewer"],hidden:["blocked"],settings:[
 {user_id:"private",key:"profile_visibility",value:'{"scores":"me"}'},
 {user_id:"better",key:"profile_visibility",value:'{"scores":"members"}'}],cold:0}
 export async function query(sql,args){
 if(sql.includes("doc.auth_"))throw Error("permission denied: the webapp and search users can't read doc.auth_*")
 if(/JOIN doc.user_score/i.test(sql))throw Error("score join")
 if(sql.includes("GROUP BY user_id")){
 if(!sql.includes("tmdb_id=ANY(?)")||!sql.includes("media_type=?")||!sql.includes("LIMIT"))throw Error("unkeyed")
 db.cold++;return [...db.profiles,"gone"].map(user_id=>({user_id,shared:user_id==="short"?4:5}))}
 if(sql.includes("doc.user_profile")){
 if(!sql.includes("deleted_at IS NULL"))throw Error("missing account check")
 return db.profiles.map(user_id=>({user_id,handle:user_id,created_at:user_id==="old"?1:1800000000000}))}
 if(sql.includes("doc.user_setting"))return db.settings
 if(sql.includes("doc.user_score"))return args.flatMap(user_id=>Array.from({length:user_id==="viewer"?5:7},(_,i)=>({user_id,media_type:"movie",tmdb_id:i+1,score:9})))
 throw Error(sql)
 }`,
		"~/utils/cache": `let entry;export const declareResettableCache=()=>{},resetCache=()=>{entry=undefined},cached=async o=>entry??=await o.target(o.params)`,
		"./block.server":
			'import {db} from "~/utils/crate";export const hiddenFrom=async()=>new Set(db.hidden)',
		"./follow.server":
			'export const followingIds=async()=>new Set(),followerIds=async()=>new Set(["better"])',
		"~/server/taste/member.server": `import {db} from "~/utils/crate";export const loadMemberTaste=async()=>({vector:[1,0],liked:db.liked??5,percentile:keys=>keys.map((_,i)=>i),reasons:()=>["wit"]}),readStoredTastes=async ids=>{db.batches=(db.batches??0)+1;return ids.map(id=>({vector:[1,0],liked:id==="thin"?4:5}))}`,
		"~/server/taste/member-match.server": "export const rankTables=async()=>null",
		"~/server/taste-portrait/display.server":
			"export const titleDisplays=async keys=>new Map([...keys].map(key=>[key,{title:String(key),poster:null}]))",
		"~/server/taste-portrait/words.server": "export const label=k=>k",
		"~/server/profile/avatar-choice.server":
			'export const resolveAvatar=async()=>({url:null,color:"amber"})',
		"~/utils/helpers": 'export const titlePath=(kind,id)=>"/"+kind+"/"+id',
	}
	const out = await build({
		stdin: {
			contents:
				'export {readSimilarTaste} from "./app/server/mcp/similar-taste.server";export {loader} from "./app/routes/api.taste.similar";export * from "./app/server/community/similar-taste.server";export {db} from "~/utils/crate"',
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		alias: { "~": path.resolve("app") },
		write: false,
		plugins: [
			{
				name: "fixture",
				setup(b) {
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "test" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({ contents: stubs[path] }))
				},
			},
		],
	})
	return import(
		"data:text/javascript;base64," +
			Buffer.from(out.outputFiles[0].text).toString("base64") +
			"#" +
			Math.random()
	)
}
test("five shared scores and ready tastes suffice without a banner action; saved Scores audiences are ignored (Q97)", async () => {
	const { db, getSimilarTaste } = await fixture()
	const result = await getSimilarTaste("viewer")
	const handles = (r: { matches: { handle: string }[] }) => r.matches.map((m) => m.handle).sort()
	assert.deepEqual(handles(result), ["better", "private"])
	const m = result.matches.find((x: { handle: string }) => x.handle === "better")
	assert.deepEqual([m.handle, m.shared, m.percent, m.state], ["better", 5, 99, "followsYou"])
	assert.equal(m.both.length, 4)
	assert.equal(m.pick.href, "/movie/7")
	assert.equal(result.unmatched, 2)
	assert.deepEqual(result.faces.map((f: { handle: string }) => f.handle).sort(), ["short", "thin"])
	assert.equal(JSON.stringify(result).includes("user_id"), false)
	db.liked = 4
	assert.equal((await getSimilarTaste("viewer")).starter, true)
})
test("cached matches and unmatched faces obey new blocks, deleted accounts and October clearance, not saved Scores audiences", async () => {
	const { db, getSimilarTaste } = await fixture()
	const read = () => getSimilarTaste("viewer")
	await read()
	db.hidden.push("better", "short", "private")
	assert.deepEqual((await read()).matches, [])
	assert.equal((await read()).unmatched, 1)
	db.hidden = ["blocked"]
	db.settings[1].value = '{"scores":"me"}'
	assert.deepEqual((await read()).matches.map((m: { handle: string }) => m.handle).sort(), [
		"better",
		"private",
	])
	db.profiles = db.profiles.filter(
		(id: string) => id !== "thin" && id !== "better" && id !== "private",
	)
	assert.equal((await read()).unmatched, 1)
	assert.equal(db.cold, 1)
	db.settings.push({ user_id: "old", key: "profile_public_notice_seen", value: "yes" })
	assert.equal((await read()).matches[0].handle, "old")
})
test("tier takes priority, then stronger evidence within a tier", async () => {
	const { compareRank } = await fixture()
	const sorted = [
		{ percent: 99, shared: 5 },
		{ percent: 92, shared: 30 },
		{ percent: 89, shared: 100 },
	].sort(compareRank)
	assert.deepEqual(
		sorted.map((r) => r.percent),
		[92, 99, 89],
	)
})

test("personal endpoint refuses guests and visitor previews, ignores a requested account and never allows shared caching", async () => {
	const { db, loader } = await fixture()
	const get = (search: string) =>
		loader({ request: new Request("https://example.test/api/taste/similar" + search) })
	assert.equal((await get("")).status, 404)
	db.viewer = "viewer"
	assert.equal((await get("?as=visitor")).status, 404)
	assert.equal(db.cold, 0)
	const response = await get("?userId=better")
	assert.equal(response.headers.get("cache-control"), "private, no-store")
	assert.equal((await response.json()).matches[0].handle, "better")
})

test("MCP returns the same ranked profiles and links, never faces, private details or blocked matches", async () => {
	const { db, readSimilarTaste } = await fixture()
	const read = () => readSimilarTaste("viewer", "https://goodwatch.app")
	const items = (await read()).items
	assert.deepEqual(items.map((i: { handle: string }) => i.handle).sort(), ["better", "private"])
	assert.deepEqual(
		items.find((i: { handle: string }) => i.handle === "better"),
		{
			handle: "better",
			tier: "Taste twins",
			titles_in_common: 5,
			url: "https://goodwatch.app/u/better",
			link: "[@better](https://goodwatch.app/u/better)",
		},
	)
	db.hidden.push("better", "private")
	assert.deepEqual((await read()).items, [])
	db.hidden = ["blocked"]
	db.settings[1].value = '{"scores":"me"}'
	assert.equal((await read()).items.length, 2, "a saved Scores audience is ignored (Q97)")
	assert.equal(db.cold, 1)
	db.liked = 2
	assert.deepEqual((await read()).items, [])
})
test("MCP returns the first twenty in web order", async () => {
	const { db, getSimilarTaste, readSimilarTaste } = await fixture()
	db.profiles = Array.from({ length: 25 }, (_, i) => "member_" + i)
	const web = await getSimilarTaste("viewer")
	const result = await readSimilarTaste("viewer", "https://goodwatch.app")
	assert.equal(db.batches, 1)
	assert.equal(result.items.length, 20)
	assert.deepEqual(
		result.items.map((r: { handle: string }) => r.handle),
		web.matches.slice(0, 20).map((r: { handle: string }) => r.handle),
	)
})

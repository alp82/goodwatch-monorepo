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
 db.cold++;return (db.overlapIds??[...db.profiles,"gone"]).map(user_id=>({user_id,shared:user_id==="short"?4:5}))}
 if(sql.includes("doc.user_profile")){
 if(!sql.includes("deleted_at IS NULL"))throw Error("missing account check")
 if(args.length>2000)throw Error("profile batch too large")
 const requested=new Set(args)
 return db.profiles.filter(id=>requested.has(id)).map(user_id=>({user_id,handle:user_id,created_at:user_id==="old"?1:1800000000000}))}
 if(sql.includes("doc.user_setting"))return db.settings.filter(s=>args.includes(s.user_id))
 if(sql.includes("doc.user_score")&&sql.includes("tmdb_id IN (")&&sql.includes("WHERE user_id=?")){
 if(!sql.includes("LIMIT"))throw Error("unbounded recheck")
 db.rechecks=(db.rechecks??[]).concat([args.slice(1)])
 return (db.rescored??[]).filter(id=>args.slice(1).includes(id)).map(tmdb_id=>({media_type:"movie",tmdb_id}))}
 if(sql.includes("doc.user_score")&&sql.includes("user_id IN")){
 db.detail={sql,ids:args.filter(a=>typeof a==="string"),keys:args.filter(Array.isArray)}
 if(db.overflow)return Array(Number(sql.match(/LIMIT (\\d+)/)[1])).fill({user_id:"better",media_type:"movie",tmdb_id:1,score:9})
 args=db.detail.ids
 }
 if(sql.includes("doc.user_score")&&db.scores)return args.flatMap(user_id=>db.scores[user_id].map((score,i)=>({user_id,media_type:"movie",tmdb_id:i+1,score})))
 if(sql.includes("doc.user_score"))return args.flatMap(user_id=>Array.from({length:user_id==="viewer"?5:7},(_,i)=>({user_id,media_type:"movie",tmdb_id:i+1,score:9})))
 throw Error(sql)
 }`,
		"~/utils/cache": `let entry;export const declareResettableCache=()=>{},resetCache=()=>{entry=undefined},cached=async o=>entry??=await o.target(o.params)`,
		"./block.server":
			'import {db} from "~/utils/crate";export const hiddenFrom=async()=>new Set(db.hidden)',
		"./follow.server":
			'import {db} from "~/utils/crate";export const followingIds=async()=>new Set(db.following),followerIds=async()=>new Set(["better"])',
		"~/server/taste/member.server": `import {db} from "~/utils/crate";export const loadMemberTaste=async()=>({vector:[1,0],liked:db.liked??5}),readStoredTastes=async ids=>{db.batches=(db.batches??0)+1;return ids.map(id=>({vector:[1,0],liked:id==="thin"?4:5}))}`,
		"~/server/taste/member-match.server": "export const rankTables=async()=>null",
		"~/server/taste-portrait/display.server":
			'import {db} from "~/utils/crate";export const titleDisplays=async keys=>{db.displays=(db.displays??0)+keys.length;return new Map([...keys].map(key=>[key,{title:String(key),poster:null}]))}',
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
	assert.deepEqual(
		m.picks.map((t: { tmdbId: number }) => t.tmdbId),
		[6],
	)
	assert.equal(m.gap, 0)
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
test("agreement thresholds include exact boundaries and use the unrounded gap", async () => {
	const { similarTier } = await fixture()
	for (const [percent, shared, gap, tier] of [
		[95, 30, 1, "Taste twins"],
		[99, 29, 0, "Like-minded"],
		[94, 30, 0, "Like-minded"],
		[99, 300, 1.001, "Like-minded"],
		[80, 15, 1.6, "Like-minded"],
		[79, 15, 0, "Common ground"],
		[99, 14, 0, "Common ground"],
		[99, 1000, 1.601, "Common ground"],
		[60, 5, 3, "Common ground"],
		[59, 30, 0, "Some overlap"],
		[45, 8, 2, "Some overlap"],
		[44, 100, 0, "Different worlds"],
	])
		assert.equal(similarTier({ percent, shared, gap }), tier)
})
test("tier, then shared count, match and current handle", async () => {
	const { compareRank } = await fixture()
	const rows = [
		["small", 99, 5],
		["long", 89, 100],
		["zed", 95, 30],
		["alice", 95, 30],
		["high", 96, 30],
		["many", 95, 31],
	].map(([handle, percent, shared]) => ({ handle, percent, shared, gap: 1 }))
	assert.deepEqual(
		rows.sort(compareRank).map((r) => r.handle),
		["many", "high", "alice", "zed", "long", "small"],
	)
})
test("twins use the absolute gap and show up to four unrated 9+ picks, highest scores first", async () => {
	const { db, getSimilarTaste } = await fixture()
	db.profiles = ["better"]
	db.scores = {
		viewer: Array(30).fill(9),
		better: [...Array(15).fill(8), ...Array(15).fill(10), 9, 8, 10, 9, 10, 9],
	}
	const {
		matches: [twin],
	} = await getSimilarTaste("viewer")
	assert.equal(twin.gap, 1)
	assert.equal(twin.tier, "Taste twins")
	assert.deepEqual(
		twin.picks.map((t: { tmdbId: number }) => t.tmdbId),
		[33, 35, 31, 34],
	)
})
test("Discord twins drop favorites scored after the ranking was cached, and twins left with none", async () => {
	const { db, tasteTwins } = await fixture()
	db.profiles = ["better"]
	db.scores = {
		viewer: Array(30).fill(9),
		better: [...Array(15).fill(8), ...Array(15).fill(10), 9, 8, 10, 9, 10, 9],
	}
	const first = await tasteTwins("viewer")
	assert.deepEqual(
		first.twins[0].picks.map((t: { id: string; score: number }) => [t.id, t.score]),
		[
			["movie:33", 10],
			["movie:35", 10],
			["movie:31", 9],
			["movie:34", 9],
		],
	)
	assert.equal(first.twins[0].handle, "better")
	// The member scores one pick after the ranking is cached: the next draw rereads and leaves it out.
	db.rescored = [33]
	const second = await tasteTwins("viewer")
	assert.deepEqual(
		second.twins[0].picks.map((t: { id: string }) => t.id),
		["movie:35", "movie:31", "movie:34"],
	)
	db.rescored = [31, 33, 34, 35]
	assert.deepEqual((await tasteTwins("viewer")).twins, [])
	// One keyed recheck per draw, of the picks only.
	assert.equal(db.rechecks.length, 3)
	assert.deepEqual([...db.rechecks[0]].sort(), [31, 33, 34, 35])
})
test("privacy is checked even on warm reads for matches and faces", async () => {
	const { db, getSimilarTaste } = await fixture()
	await getSimilarTaste("viewer")
	db.settings[0].value = '{"taste":"me"}'
	db.settings[1].value = '{"seen":"me","shows":"me","wishlist":"me"}'
	db.settings.push({ user_id: "short", key: "profile_visibility", value: '{"taste":"me"}' })
	const data = await getSimilarTaste("viewer")
	assert.deepEqual(data.matches, [])
	assert.equal(data.unmatched, 1)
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
			tier: "Common ground",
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

test("score details only read shared titles or favorite picks for ready candidates", async () => {
	const { db, getSimilarTaste } = await fixture()
	await getSimilarTaste("viewer")
	assert.deepEqual(db.detail.ids, ["better", "private"])
	assert.deepEqual(db.detail.keys, [[1, 2, 3, 4, 5]])
	assert.match(db.detail.sql, /score >= 9/)
	assert.match(db.detail.sql, /media_type = 'movie' AND tmdb_id = ANY/)
})
test("a full score batch cannot silently produce and cache a partial ranking", async () => {
	const { db, getSimilarTaste } = await fixture()
	db.overflow = true
	await assert.rejects(getSimilarTaste("viewer"), /score limit/)
	db.overflow = false
	assert.equal((await getSimilarTaste("viewer")).matches.length, 2)
})

test("MCP and Activity skip card details and Find hydrates only six without changing full results", async () => {
	const { db, loader, readSimilarTaste } = await fixture()
	db.viewer = "viewer"
	db.profiles = Array.from({ length: 25 }, (_, i) => "member_" + i)
	db.following = ["member_0", "member_1"]
	const get = async (view: string) =>
		(
			await loader({ request: new Request("https://example.test/api/taste/similar?view=" + view) })
		).json()
	assert.equal((await readSimilarTaste("viewer", "https://goodwatch.app")).items.length, 20)
	assert.equal(db.displays ?? 0, 0)
	const activity = await get("activity")
	assert.equal(activity.matches.length, 5)
	assert.equal(activity.matches[0].handle, "member_10")
	assert.equal(db.displays ?? 0, 0)
	const find = await get("find")
	assert.equal(find.matches.length, 6)
	assert.equal(find.matches[0].handle, "member_0")
	assert.equal(db.displays, 30)
	assert.equal((await get("")).matches.length, 25)
	assert.equal(db.cold, 1)
})

test("only eligible accounts consume the 2,000 slots and a warm block backfills the last slot", async () => {
	const { db, similarTasteLinks } = await fixture()
	const members = Array.from({ length: 2001 }, (_, i) => "member_" + String(i).padStart(4, "0"))
	// The profile query returns the opposite order to overlap priority.
	db.profiles = ["hidden", "blocked", "declined", "old", ...members].reverse()
	db.overlapIds = [...db.profiles, "gone"]
	db.settings = [
		{ user_id: "hidden", key: "profile_visibility", value: '{"taste":"me"}' },
		{
			user_id: "declined",
			key: "profile_visibility",
			value: '{"seen":"me","shows":"me","wishlist":"me"}',
		},
	]
	const read = async () =>
		(await similarTasteLinks("viewer")).matches.map((m: { handle: string }) => m.handle)
	const first = await read()
	assert.equal(first.length, 2000)
	assert.deepEqual(first, members.slice(0, 2000))
	assert.equal(db.detail.ids.length, 2000)
	assert.deepEqual(await read(), first)
	assert.equal(db.cold, 1)
	db.hidden.push(members[0])
	assert.deepEqual(await read(), members.slice(1))
	db.hidden.pop()
	assert.deepEqual(await read(), first)
})

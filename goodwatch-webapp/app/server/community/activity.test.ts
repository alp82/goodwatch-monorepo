import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"
import { weeklyCounts } from "./activity-week.ts"

test("each weekly measure needs ten distinct members independently, including hidden activity", () => {
	const now = Date.UTC(2026, 11, 14, 1)
	const ratings = Array.from({ length: 10 }, (_, i) => ({
		userId: String(i),
		kind: "rated" as const,
		at: now,
		score: 8,
		titleKey: 123,
	}))
	const nine = ratings.slice(1)
	assert.deepEqual(
		weeklyCounts([...nine, ...nine, { ...ratings[0], at: Date.UTC(2026, 11, 8) - 1 }], now),
		{},
	)
	const result = weeklyCounts(
		[...ratings, ...nine.map((r) => ({ ...r, kind: "finished" as const }))],
		now,
	)
	assert.deepEqual(result, { members: 10, ratings: 10, mostWatched: 123, mostLoved: 123 })
	assert.equal(
		weeklyCounts(
			ratings.map((r, i) => ({ ...r, score: i ? 8 : 7 })),
			now,
		).mostLoved,
		undefined,
	)
})

async function fixture() {
	const stubs: Record<string, string> = {
		"~/server/badges/record.server":
			'import {db} from "~/utils/crate"; export const record=async(_,entries)=>(db.picks??=[]).push(...entries)',
		"~/server/tracking.server": "export const nextForGrid=async()=>null",
		"~/telemetry/product-analytics.server": "export const captureProductEvent=()=>{}",
		"~/utils/auth":
			'import {db} from "~/utils/crate";export const getUserIdFromRequest=async()=>db.viewer',
		"@remix-run/node": "export const json=(data,init)=>Response.json(data,init)",
		"~/utils/cache":
			"let entry;export const getRedisCluster=()=>null,cacheEntryKey=()=>null,withRedisDeadline=p=>p,declareResettableCache=()=>{},resetCache=()=>{entry=undefined},cached=async o=>entry??=await o.target(o.params)",
		"~/utils/crate": `
export const db={count:0,viewer:"viewer",following:["ana"],hidden:[],score:8,visibility:{},handle:"ana",claimed:1800000000000}
export async function query(sql,args){
 (db.queries??=[]).push({sql,args})
 if(db.batch && (sql.includes("doc.user_score")||sql.includes("doc.talk_review"))){
 if(!sql.includes("user_id = ANY(?)")||!sql.includes("tmdb_id = ANY(?)")||sql.includes(" OR ")||sql.includes("JOIN"))throw Error("unbounded or disjunctive Activity read")
 const [users,ids]=args
 if(sql.includes("doc.talk_review")&&!sql.includes("media_type IN ('movie','show')"))throw Error("review media types are unbounded")
 const limit=Number(sql.split(" LIMIT ")[1])
 if(!Number.isInteger(limit)||limit>80000||users.length*ids.length*2>limit)throw Error("missing or unsafe Activity batch limit")
 db.reads++
 return db.batch.filter(r=>users.includes(r.user_id)&&ids.includes(r.tmdb_id))
 }
 if(db.titles){
 if(sql.includes("doc.user_score"))return db.titles
 if(sql.includes("doc.talk_review"))return (db.liveReviews??db.titles).map(r=>({state:"live",...r}))
 if(sql.includes("doc.user_watch_")){
 db.reads++
 if(db.fail||args[0]!=="viewer"||!sql.includes("LIMIT"))throw Error("tracking unavailable")
 return sql.includes("watch_state")?[db.titles[2]]:[db.titles[0]]
 }
 }
 const base={user_id:"ana",media_type:"movie",tmdb_id:10}
 if(sql.includes("doc.member_event")){
 if(db.eventTimeout)throw Error("event timeout")
 const events=[{...base,id:"rated:movie:10",kind:"rated",occurred_at:db.at??=Date.now()-1000},...db.extra??[]]
 if(sql.includes("user_id=?")){
 const own=events.filter(e=>e.user_id===args[0])
 if(sql.includes("AND kind=?"))return own.filter(e=>e.kind===args[1]&&e.media_type===args[2]&&e.tmdb_id===args[3]&&e.occurred_at>=args[4]&&e.occurred_at<=args[5])
 if(sql.includes("kind='rated'"))return own.filter(e=>e.kind==="rated"&&(e.occurred_at>+args[1]||e.occurred_at===+args[1]&&e.id<args[3])).reverse()
 if(sql.includes("kind='finished'"))return own.filter(e=>e.kind==="finished"&&args[1].includes(e.tmdb_id))
 return own.filter(e=>args[1].includes(e.id))
 }
 db.count++;return events
 }
 if(sql.includes("doc.user_profile")&&sql.includes("handle IS NOT NULL"))return args[0].map(user_id=>({user_id,handle:user_id}))
 if(sql.includes("doc.user_profile"))return db.profiles?.filter(p=>args[0].includes(p.user_id))??[{...base,handle:db.handle,created_at:db.claimed}]
 if(sql.includes("doc.user_setting"))return [...(db.notice===false||!sql.includes("profile_badge_notice_seen")?[]:args[0].map(user_id=>({user_id,key:"profile_badge_notice_seen",value:"yes"}))),{...base,key:"profile_visibility",value:JSON.stringify(db.visibility)}]
 if(sql.includes("doc.user_watch_log"))return db.finished?[{user_id:"ana",tmdb_id:1,pass:1,season_number:1,episode_number:1,origin:"single",import_id:null,created_at:Date.now()-4000}]:[]
 if(sql.includes("doc.episode"))return [{show_id:1,season_number:1,episode_number:1,air_date:1}]
 if(sql.includes("doc.user_badge_step"))return db.steps??[]
 if(sql.includes("doc.user_score"))return db.score||(!sql.includes("score>0")&&db.review)?[{...base,score:db.score,review:db.review}]:[]
 if(sql.includes("doc.user_list"))return db.list&&sql.includes("visibility = 'public'")&&sql.includes("deleted_at IS NULL")?[{user_id:"ana",id:"L",title:"Best",items:[base]}]:[]
 if(sql.includes("doc.talk_review"))return db.live?[{...base,spoiler:"author",state:"live",deleted_at:null}]:[]
 throw Error(sql)
}`,
		"./follow.server":
			'import {db} from "~/utils/crate";export const followingIds=async()=>new Set(db.following)',
		"./block.server":
			'import {db} from "~/utils/crate";export const hiddenFrom=async()=>new Set(db.hidden);export const blockedEitherWay=async (_,id)=>db.hidden.includes(id)',
		"~/server/taste-portrait/display.server":
			"export const titleDisplays=async keys=>new Map([...keys].map(k=>[k,{title:'Film',poster:null}]))",
		"~/server/profile/avatar-choice.server":
			"export const resolveAvatar=async()=>({url:null,color:'red'})",
		"~/server/talk/repo.server": `import {db} from "~/utils/crate";export const repo={hiddenFor:async(_,keys)=>{db.targets=keys;return new Set(db.ignored)},reactionsOn:async targets=>{if(db.reactionTimeout)throw Error("reaction timeout");db.targets=targets;return db.reactions??[]}}`,
		"~/server/talk/inbox-view.server":
			'export const viewTalkLines=async(_,keys)=>new Map(keys.map(k=>[k,{href:"/post"}]))',
		"~/server/talk/stream.server": "export const hasWatched=async()=>false",
		"~/utils/helpers": "export const titlePath=(m,id)=>'/'+m+'/'+id",
	}
	const out = await build({
		stdin: {
			contents:
				'export {action} from "./app/routes/api.badge-action";export {loader} from "./app/routes/api.community.activity";export {currentFacts} from "./app/server/community/activity-facts.server";export {viewObjects} from "./app/server/inbox/objects.server";export {readActivity,activityOwner,activityPick,readStartActivity} from "./app/server/community/activity.server";export {db} from "~/utils/crate"',
			resolveDir: process.cwd(),
		},
		define: { "process.env.BETTER_AUTH_SECRET": JSON.stringify("fixture-only") },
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

test("the snapshot is shared but scores, follows, blocks, handles, visibility and the notice are live", async () => {
	const { db, readActivity, loader } = await fixture()
	const rows = async (viewer: string | null = "viewer") => (await readActivity(viewer, {})).rows
	assert.equal((await rows())[0].items[0].score, 8)
	db.score = 5
	assert.equal((await rows())[0].items[0].score, 5)
	db.visibility = { activity: "members" }
	assert.equal((await rows(null)).length, 0)
	assert.equal((await rows()).length, 1)
	db.visibility = { activity: "me" }
	assert.equal((await rows()).length, 0)
	db.visibility = {}
	db.following = []
	assert.equal((await readActivity("viewer", { scope: "following" })).rows.length, 0)
	assert.equal((await rows("ana")).length, 0)
	db.hidden = ["ana"]
	assert.equal((await rows()).length, 0)
	db.hidden = []
	db.claimed = 1
	assert.equal((await rows()).length, 0)
	db.claimed = 1800000000000
	db.handle = null
	assert.equal((await rows()).length, 0)
	db.handle = "ana"
	db.score = 0
	assert.equal((await rows()).length, 0)
	const request = new Request("https://goodwatch.app/api/community/activity")
	assert.equal((await loader({ request })).headers.get("Cache-Control"), "private, no-store")
	db.viewer = null
	assert.equal((await loader({ request })).headers.get("Cache-Control"), "public, max-age=60")
	assert.equal(db.count, 1)
})
test("current lists and reviews are required, list audiences and spoiler covers survive cache hits", async () => {
	const { db, readActivity, activityOwner, viewObjects } = await fixture()
	db.extra = [
		{ user_id: "ana", id: "list:L", subject: "L", kind: "list", occurred_at: Date.now() - 2000 },
		{
			user_id: "ana",
			id: "review:movie:10",
			kind: "review",
			media_type: "movie",
			tmdb_id: 10,
			occurred_at: Date.now() - 3000,
		},
	]
	db.list = true
	db.live = true
	db.review = "Secret words about this movie"
	const rows = async (viewer: string | null) => (await readActivity(viewer, {})).rows
	assert.equal((await rows(null)).length, 3)
	assert.doesNotMatch(JSON.stringify(await rows("viewer")), /Secret words about this movie/)
	db.visibility = { lists: "members" }
	assert.equal((await rows(null)).length, 2)
	assert.equal((await rows("viewer")).length, 3)
	const list = "activity:ana:list:L"
	const review = "activity:ana:review:movie:10"
	assert.equal(await activityOwner("viewer", list), "ana")
	assert.equal(await activityOwner("viewer", review), null)
	const lines = await viewObjects("ana", [list, review])
	assert.equal(lines.get(list).detail, "Best")
	assert.equal(lines.get(review).href, "/movie/10#review-ana-movie-10")
	db.visibility = { lists: "me" }
	db.ignored = ["review:ana:movie:10"]
	assert.equal(await activityOwner("viewer", list), null)
	assert.equal(await activityOwner("viewer", review), null)
	db.list = false
	db.live = false
	db.visibility = {}
	db.ignored = []
	assert.equal((await viewObjects("ana", [list, review])).size, 0)
	assert.equal((await rows("viewer")).length, 1)
})

test("the API never signals an unpublished review on a rating", async () => {
	const { db, readActivity } = await fixture()
	db.review = "Kept private"
	const { rows } = await readActivity(null, {})
	assert.equal("hasReview" in rows[0], false)
	assert.doesNotMatch(JSON.stringify(rows), /Kept private/)
})
test("finishes need Seen and Shows, steps need Badges, and both require current sources", async () => {
	const { db, readActivity } = await fixture()
	db.finished = true
	db.steps = [{ user_id: "ana", badge: "time-still-here", step: 1 }]
	db.extra = [
		{
			user_id: "ana",
			id: "finished:show:1:1",
			kind: "finished",
			media_type: "show",
			tmdb_id: 1,
			occurred_at: Date.now() - 4000,
		},
		{
			user_id: "ana",
			id: "badge:time-still-here:1",
			kind: "badge",
			occurred_at: Date.now() - 5000,
		},
	]
	const read = async (viewer: string | null) =>
		(await readActivity(viewer, { kinds: ["badge", "finished"] })).rows.length
	assert.equal(await read(null), 2)
	db.visibility = { badges: "members", seen: "members" }
	assert.equal(await read(null), 0)
	assert.equal(await read("viewer"), 2)
	db.visibility = { shows: "me", badges: "everyone" }
	assert.equal(await read("viewer"), 1)
	db.visibility = {}
	db.finished = false
	db.steps = []
	assert.equal(await read("viewer"), 0)
})
test("following ten members pages twelve at a time even with tied timestamps", async () => {
	const { db, readActivity } = await fixture()
	db.following = ["ana", ...Array.from({ length: 9 }, (_, i) => String(i))]
	db.steps = Array.from({ length: 14 }, (_, i) => ({
		user_id: "ana",
		badge: "time-still-here",
		step: i + 1,
	}))
	db.extra = db.steps.map(({ step }: { step: number }) => ({
		user_id: "ana",
		id: "badge:time-still-here:" + step,
		kind: "badge",
		occurred_at: Date.now() - 5000,
	}))
	const first = await readActivity("viewer", { kinds: ["badge"] })
	assert.equal(first.rows.length, 12)
	const next = await readActivity("viewer", { kinds: ["badge"], before: first.more })
	assert.equal(next.rows.length, 2)
	assert.equal(next.more, null)
	assert.equal(new Set([...first.rows, ...next.rows].map((r) => r.id)).size, 14)
})

test("a published review without a score is visible without inventing a rating", async () => {
	const { db, readActivity } = await fixture()
	db.score = null
	db.review = "Published from an old import"
	db.live = true
	db.extra = [
		{
			user_id: "ana",
			id: "review:movie:10",
			kind: "review",
			media_type: "movie",
			tmdb_id: 10,
			occurred_at: Date.now() - 2000,
		},
	]
	const { rows } = await readActivity("viewer", {})
	assert.equal(rows.length, 1)
	assert.equal(rows[0].kind, "review")
	assert.equal(rows[0].items[0].score, null)
	db.live = false
	assert.deepEqual((await readActivity("viewer", {})).rows, [])
})

test("spoiler checks batch one page by viewer, distinguish shows and movies and fail covered", async () => {
	const { db, readActivity, activityOwner } = await fixture()
	db.reads = 0
	db.titles = ["movie", "show", "show", "movie"].map((media_type, i) => ({
		media_type,
		user_id: "ana",
		tmdb_id: 10 + Math.floor(i / 2),
		review: "Secret words for title " + i,
		spoiler: "author",
		score: 7,
	}))
	db.extra = db.titles.map((r: { media_type: string; tmdb_id: number }) => ({
		...r,
		kind: "review",
		id: "review:" + r.media_type + ":" + r.tmdb_id,
		occurred_at: Date.now() - 4000,
	}))
	const read = async (viewer: string | null) =>
		(await readActivity(viewer, { kinds: ["review"] })).rows.map(
			(r: { review: string | null }) => r.review,
		)
	assert.deepEqual(await read(null), [null, null, null, null])
	assert.equal(db.reads, 0)
	assert.deepEqual(await read("viewer"), [
		"Secret words for title 0",
		null,
		"Secret words for title 2",
		null,
	])
	assert.equal(db.reads, 2)
	const { rows } = await readActivity("viewer", { kinds: ["review"] })
	assert.equal(rows[0].spoiler, true)
	assert.equal(rows[1].spoiler, true)
	assert.equal(rows[0].target, "activity:ana:review:movie:10")
	assert.equal(rows[1].target, null)
	assert.equal(await activityOwner("viewer", rows[0].target), "ana")
	assert.equal(await activityOwner("viewer", rows[1].reveal), null)
	db.fail = true
	assert.deepEqual(await read("viewer"), [null, null, null, null])
})

test("a live review of an unknown media type cannot publish a private show review to guests", async () => {
	const { db, readActivity } = await fixture()
	const show = { user_id: "ana", media_type: "show", tmdb_id: 10 }
	db.extra = [{ ...show, kind: "review", id: "review:show:10", occurred_at: Date.now() - 1000 }]
	db.titles = [{ ...show, score: 8, review: "Private review of the show" }]
	db.liveReviews = [{ ...show, media_type: "episode", spoiler: "none" }]
	const feed = () => readActivity(null, { kinds: ["review"] })
	assert.deepEqual((await feed()).rows, [])
	db.liveReviews = [{ ...show, spoiler: "none" }]
	assert.equal((await feed()).rows[0].review, "Private review of the show")
})

test("Activity batches score and review keys without OR chains and drops unrelated pairs", async () => {
	const { db, currentFacts } = await fixture()
	const events = Array.from({ length: 401 }, (_, i) => ({
		user_id: "member-" + i,
		tmdb_id: i,
		media_type: "movie",
		kind: "review",
		id: "review:movie:" + i,
		at: 1,
		score: 8,
		review: "Published review of this movie",
		state: "live",
		spoiler: "none",
	}))
	db.batch = [
		...events,
		{ ...events[0], media_type: "show" },
		{ ...events[0], user_id: events[1].user_id },
	]
	db.reads = 0
	const result = await currentFacts([...events, events[0]])
	assert.equal(result.scores.size, 401)
	assert.equal(result.reviews.size, 401)
	assert.equal(result.live.length, 402)
	assert.ok(db.reads <= 10)
})

test("start picks this week's newest row per person across pages, follows first, then everyone", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	const handles = ["ana", "bea", "cam", "dan", "eve", "fay", "gus", "hal"]
	db.profiles = handles.map((handle) => ({ user_id: handle, handle, created_at: db.claimed }))
	db.following = ["gus", "fay", "hal"]
	db.hidden = ["fay"]
	db.steps = handles.flatMap((user_id) =>
		Array.from({ length: 22 }, (_, i) => ({ user_id, badge: "time-still-here", step: i + 1 })),
	)
	db.extra = [...Array<string>(22).fill("ana"), ...handles.slice(1)].map((user_id, i) => ({
		user_id,
		kind: "badge",
		id: "badge:time-still-here:" + (i < 22 ? i + 1 : 1),
		occurred_at: user_id === "hal" ? Date.UTC(2026, 11, 13, 23, 59) : Date.now() - 2000 - i,
	}))
	const read = () =>
		loader({ request: new Request("https://goodwatch.app/api/community/activity?place=start") })
	const result = await read()
	assert.equal(result.headers.get("Cache-Control"), "private, no-store")
	const { rows } = await result.json()
	assert.deepEqual(
		rows.map((r: { handle: string }) => r.handle),
		["gus", "ana", "bea", "cam", "dan"],
	)
	assert.equal(rows[0].scope, "following")
	assert.equal(rows[1].scope, "everyone")
	assert.equal(rows[1].kind, "rated")
	db.following = []
	db.visibility = { activity: "me" }
	assert.deepEqual(
		(await (await read()).json()).rows.map((r: { handle: string }) => r.handle),
		["bea", "cam", "dan", "eve", "gus"],
	)
	db.hidden = handles
	assert.deepEqual((await (await read()).json()).rows, [])
	db.viewer = null
	assert.equal((await read()).status, 401)
})

test("start bounds live reads before hydration and reserves room for older follows", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	db.queries = []
	db.following = ["friend"]
	db.profiles = ["ana", "friend"].map((handle) => ({
		user_id: handle,
		handle,
		created_at: db.claimed,
	}))
	db.extra = Array.from({ length: 3000 }, (_, i) => ({
		user_id: i < 1000 ? "ana" : i === 2999 ? "friend" : "member" + i,
		kind: "rated",
		id: "rated:movie:" + (100 + i),
		media_type: "movie",
		tmdb_id: 100 + i,
		occurred_at: Date.now() - 2000 - i,
	}))
	db.batch = [
		{
			user_id: "ana",
			tmdb_id: 10,
			media_type: "movie",
			score: 7,
			state: "live",
			review: "Secret words about this movie",
		},
		{ ...db.extra.at(-1), score: 9 },
	]
	const response = await loader({
		request: new Request("https://goodwatch.app/api/community/activity?place=start"),
	})
	const { rows } = await response.json()
	assert.deepEqual(
		rows.map((r: { handle: string }) => r.handle),
		["friend", "ana"],
	)
	const reads = (table: string) =>
		db.queries.filter(({ sql }: { sql: string }) => sql.includes("doc." + table))
	assert.equal(reads("user_profile").length, 1)
	assert.ok(reads("user_profile")[0].args[0].length <= 200)
	assert.equal(reads("user_score").length, 1)
	assert.ok(reads("user_score")[0].args[1].length <= 100)
	assert.equal(db.targets.length, 1)
	assert.doesNotMatch(JSON.stringify(rows), /Secret/)
})

test("start checks live sources and hidden reviews without fetching list items", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	db.score = 0
	db.live = true
	db.review = "Secret words about this movie"
	db.list = true
	db.queries = []
	db.extra = [
		{
			user_id: "ana",
			id: "review:movie:10",
			kind: "review",
			media_type: "movie",
			tmdb_id: 10,
			occurred_at: Date.now() - 2000,
		},
		{ user_id: "ana", id: "list:L", subject: "L", kind: "list", occurred_at: Date.now() - 3000 },
		{
			user_id: "ana",
			id: "finished:show:1:1",
			kind: "finished",
			media_type: "show",
			tmdb_id: 1,
			occurred_at: Date.now() - 4000,
		},
	]
	db.finished = true
	const read = async () =>
		(
			await (
				await loader({
					request: new Request("https://goodwatch.app/api/community/activity?place=start"),
				})
			).json()
		).rows
	const rows = await read()
	assert.equal(rows[0].kind, "review")
	assert.doesNotMatch(JSON.stringify(rows), /Secret/)
	assert.equal(db.targets.length, 1)
	db.ignored = db.targets
	assert.equal((await read())[0].kind, "list")
	assert.doesNotMatch(
		db.queries.find(({ sql }: { sql: string }) => sql.includes("doc.user_list")).sql,
		/items/,
	)
	db.visibility = { lists: "me" }
	assert.equal((await read())[0].kind, "finished")
	db.visibility = { lists: "me", shows: "me" }
	assert.deepEqual(await read(), [])
})

test("one reaction target per burst, viewer blocks and guest counts only", async () => {
	const { db, readActivity, activityOwner, viewObjects } = await fixture()
	const target = "activity:ana:rated:movie:10"
	const older = "activity:ana:rated:movie:11"
	db.titles = [10, 11].map((tmdb_id) => ({
		user_id: "ana",
		tmdb_id,
		media_type: "movie",
		score: 7,
	}))
	db.extra = [
		{ ...db.titles[1], id: "rated:movie:11", kind: "rated", occurred_at: Date.now() - 4000 },
	]
	db.reactions = ["viewer", "ben", "blocked"].map((user_id) => ({
		target,
		user_id,
		reaction: "🍿",
	}))
	db.hidden = ["blocked"]
	const { rows } = await readActivity("viewer", {})
	assert.equal(rows[0].items.length, 2)
	assert.equal(rows[0].target, target)
	assert.deepEqual(db.targets, [target])
	assert.deepEqual(rows[0].reactions, [
		{ emoji: "🍿", count: 2, mine: true, names: ["you", "@ben"] },
	])
	const guest = (await readActivity(null, {})).rows[0]
	assert.equal(guest.target, null)
	assert.deepEqual(guest.reactions, [{ emoji: "🍿", count: 3, mine: false, names: [] }])
	assert.equal(await activityOwner("viewer", target), "ana")
	assert.equal(await activityOwner("viewer", older), null)
	assert.equal(await activityOwner("viewer", "activity:ana:rated:movie:999"), null)
	assert.equal(await activityOwner("ana", target), null)
	const lines = await viewObjects("ana", [target, "post:1"])
	assert.equal(lines.get("post:1").href, "/post")
	assert.equal(lines.get(target).href, "/movie/10")
	assert.equal((await viewObjects("viewer", [target])).size, 0)
	db.visibility = { activity: "me" }
	assert.equal(await activityOwner("viewer", target), null)
	assert.equal((await viewObjects("ana", [target])).size, 0)
	db.visibility = {}
	db.titles = []
	assert.equal(await activityOwner("viewer", target), null)
	assert.equal((await viewObjects("ana", [target])).size, 0)
})

test("writes and the bell use keyed events and skip unrelated scores and finishes", async () => {
	const { db, activityOwner, viewObjects } = await fixture()
	const target = "activity:ana:rated:movie:10"
	db.extra = Array.from({ length: 250 }, (_, i) => ({
		user_id: "ana",
		id: "rated:movie:" + (i + 20),
		kind: "rated",
		media_type: "movie",
		tmdb_id: i + 20,
		occurred_at: Date.now() - 5000 - i,
	}))
	db.extra.push({
		user_id: "ana",
		id: "finished:show:1:1",
		kind: "finished",
		media_type: "show",
		tmdb_id: 1,
		occurred_at: Date.now() - 4000,
	})
	assert.equal(await activityOwner("viewer", target), "ana")
	assert.equal((await viewObjects("ana", [target])).size, 1)
	assert.equal(db.count, 0, "no Everyone snapshot")
	for (const { sql, args } of db.queries) {
		if (sql.includes("doc.member_event")) {
			assert.match(sql, /user_id=\? .*LIMIT/)
			assert.equal(args[0], "ana")
		}
		if (sql.includes("doc.user_score")) assert.deepEqual(args, [["ana"], [10]])
		assert.doesNotMatch(sql, /doc.episode|doc.user_watch_log/)
	}
})

test("retained events past the feed window still resolve in Inbox but cannot take new reactions", async () => {
	const { db, activityOwner, viewObjects } = await fixture()
	db.at = Date.now() - 31 * 86400000
	const target = "activity:ana:rated:movie:10"
	assert.equal(await activityOwner("viewer", target), null)
	assert.equal((await viewObjects("ana", [target])).size, 1)
})

test("burst validation follows newer ratings across six-hour boundaries and breaks ties by id", async () => {
	const { db, activityOwner } = await fixture()
	const hour = 3600000
	db.at = Date.now() - 1000
	db.titles = [10, 11, 12].map((tmdb_id) => ({
		user_id: "ana",
		media_type: "movie",
		tmdb_id,
		score: 7,
	}))
	db.extra = db.titles.slice(1).map((title: { tmdb_id: number }, i: number) => ({
		...title,
		kind: "rated",
		id: "rated:movie:" + title.tmdb_id,
		occurred_at: db.at - (i + 1) * 5 * hour,
	}))
	const owner = (id: number) => activityOwner("viewer", "activity:ana:rated:movie:" + id)
	assert.equal(await owner(11), null)
	assert.equal(await owner(12), "ana")
	db.extra[0].occurred_at = db.at
	assert.equal(await owner(11), null)
})

test("an activity lookup timeout drops only unresolved activity lines from the Inbox", async () => {
	const { db, viewObjects } = await fixture()
	db.eventTimeout = true
	const lines = await viewObjects("ana", ["activity:ana:rated:movie:10", "post:1"])
	assert.deepEqual([...lines.keys()], ["post:1"])
})

test("a reaction timeout leaves the feed readable without offering a blind toggle", async () => {
	const { db, readActivity } = await fixture()
	db.reactionTimeout = true
	const { rows } = await readActivity("viewer", {})
	assert.equal(rows.length, 1)
	assert.equal(rows[0].target, null)
	assert.deepEqual(rows[0].reactions, [])
})

test("covered reviews require a member reveal for this review version before reacting", async () => {
	const { db, activityOwner, readActivity, loader } = await fixture()
	const target = "activity:ana:review:movie:10"
	db.extra = [
		{
			user_id: "ana",
			id: "review:movie:10",
			kind: "review",
			media_type: "movie",
			tmdb_id: 10,
			occurred_at: Date.now() - 4000,
		},
	]
	db.live = true
	db.review = "Secret words about this movie"
	db.reactions = [{ target, user_id: "ben", reaction: "🔥" }]
	const read = async (viewer: string | null) =>
		(await readActivity(viewer, { kinds: ["review"] })).rows[0]
	const reveal = () =>
		loader({
			request: new Request("https://goodwatch.app/api/community/activity?reveal=" + target),
		})
	const guest = await read(null)
	assert.equal(guest.target, null)
	assert.equal(guest.reveal, null)
	assert.equal(guest.reactions[0].count, 1)
	db.viewer = null
	assert.equal((await reveal()).status, 404)
	db.viewer = "viewer"
	const row = await read("viewer")
	assert.equal(row.target, null)
	assert.equal(row.reveal, target)
	assert.equal(await activityOwner("viewer", target), null)
	assert.equal(await activityOwner("viewer", target, "fake"), null)
	const response = await reveal()
	assert.equal(response.headers.get("Cache-Control"), "private, no-store")
	const { text, proof } = await response.json()
	assert.equal(text, "Secret words about this movie")
	assert.equal(await activityOwner("viewer", target, proof), "ana")
	assert.equal(await activityOwner("other", target, proof), null)
	db.review = "A private note now"
	assert.equal(await read(null), undefined)
	assert.equal((await reveal()).status, 404)
	db.review = "Updated spoiler about this movie"
	assert.equal(await activityOwner("viewer", target, proof), null)
	db.hidden = ["ana"]
	assert.equal((await reveal()).status, 404)
	db.hidden = []
	db.visibility = { activity: "me" }
	assert.equal((await reveal()).status, 404)
})

test("one badge line after notice only, with live block, opt-out and part checks", async () => {
	const { db, readActivity, activityOwner } = await fixture()
	const id = "badge:community-from-the-pulse:1"
	db.steps = [{ user_id: "ana", badge: "community-from-the-pulse", step: 1 }]
	db.extra = Array(2).fill({ id, user_id: "ana", kind: "badge", occurred_at: Date.now() - 4000 })
	const rows = async () => (await readActivity("viewer", { kinds: ["badge"] })).rows
	db.notice = false
	assert.equal((await rows()).length, 0)
	assert.equal(await activityOwner("viewer", "activity:ana:" + id), null)
	db.notice = true
	assert.equal((await rows()).length, 1)
	assert.match((await rows())[0].label, /From the pulse/)
	for (const visibility of [
		{ activity: "me" },
		{ badges: "me" },
		{ seen: "me", wishlist: "me", shows: "me" },
	]) {
		db.visibility = visibility
		assert.equal((await rows()).length, 0)
	}
	db.visibility = {}
	db.hidden = ["ana"]
	assert.equal((await rows()).length, 0)
})
test("a pick must still resolve to the clicked title and member in its scope", async () => {
	const { db, activityPick } = await fixture()
	const pick = (source = "following", id = 10) =>
		activityPick("viewer", source, "ana", "rated", "movie", id)
	assert.equal(await pick(), "ana")
	assert.equal(await pick("pulse", 11), null)
	db.following = []
	assert.equal(await pick(), null)
	assert.equal(await pick("pulse"), "ana")
	db.visibility = { activity: "me" }
	assert.equal(await pick("pulse"), null)
	db.visibility = {}
	db.hidden = ["ana"]
	assert.equal(await pick("pulse"), null)
})

test("the open endpoint stores only the verified member and source, never client-supplied evidence", async () => {
	const { db, action } = await fixture()
	const post = () =>
		action({
			request: new Request("https://goodwatch.app/api/badge-action", {
				method: "POST",
				headers: { "X-GoodWatch-Action": "1" },
				body: JSON.stringify({
					type: "movie",
					id: 10,
					source: "following",
					handle: "ana",
					activityKind: "rated",
					entity: "forged",
					filters: ["words"],
					score: 9,
				}),
			}),
		})
	assert.equal((await post()).status, 204)
	const [entry] = db.picks
	assert.deepEqual(entry, {
		id: 10,
		type: "movie",
		source: "following",
		at: entry.at,
		kind: "open",
		surface: "web",
		selection: { source: "following", at: entry.at, entity: "ana", filters: [] },
	})
	db.following = []
	await post()
	assert.equal(db.picks.length, 1)
	db.viewer = null
	assert.equal((await post()).status, 401)
})

test("start reuses unused slots for older live ratings and actors after stale events", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	db.following = []
	const handles = ["ana", ...Array.from({ length: 12 }, (_, i) => "member" + i)]
	db.profiles = handles.map((handle) => ({ user_id: handle, handle, created_at: db.claimed }))
	db.extra = [...Array<string>(28).fill("ana"), ...handles.slice(1)].map((user_id, i) => ({
		user_id,
		kind: "rated",
		id: "rated:movie:" + (100 + i),
		media_type: "movie",
		tmdb_id: 100 + i,
		occurred_at: Date.now() - 2000 - i,
	}))
	db.batch = [
		{ ...db.extra[27], score: 9 },
		{ ...db.extra.at(-1), score: 7 },
	]
	const { rows } = await (
		await loader({
			request: new Request("https://goodwatch.app/api/community/activity?place=start"),
		})
	).json()
	assert.deepEqual(
		rows.map((r: { handle: string }) => r.handle),
		["ana", "member11"],
	)
	const reads = db.queries.filter(({ sql }: { sql: string }) => sql.includes("doc.user_score"))
	assert.equal(reads.length, 2)
	const users = new Set(reads.flatMap(({ args }: { args: string[][] }) => args[0]))
	const ids = reads.flatMap(({ args }: { args: number[][] }) => args[1])
	assert.ok(users.size <= 20 && ids.length <= 100)
	assert.equal(new Set(ids).size, ids.length)
})

test("start keeps the original query budget when recent activity fills the page", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	db.following = []
	const handles = Array.from({ length: 200 }, (_, i) => "member" + i)
	db.profiles = handles.map((handle) => ({ user_id: handle, handle, created_at: db.claimed }))
	db.extra = handles.flatMap((user_id, i) =>
		Array.from({ length: 6 }, (_, j) => {
			const tmdb_id = 100 + i * 6 + j
			const finish = j === 5
			return {
				user_id,
				kind: finish ? "finished" : "rated",
				id: finish ? "finished:show:" + tmdb_id + ":1" : "rated:movie:" + tmdb_id,
				media_type: finish ? "show" : "movie",
				tmdb_id,
				occurred_at: Date.now() - 2000 - tmdb_id,
				score: 8,
			}
		}),
	)
	db.batch = db.extra
	const { rows } = await (
		await loader({
			request: new Request("https://goodwatch.app/api/community/activity?place=start"),
		})
	).json()
	assert.deepEqual(
		rows.map((r: { handle: string }) => r.handle),
		handles.slice(0, 5),
	)
	const reads = (table: string) =>
		db.queries.filter(({ sql }: { sql: string }) => sql.includes("doc." + table))
	assert.equal(reads("user_profile").length, 1)
	assert.equal(reads("user_profile")[0].args[0].length, 100)
	assert.equal(reads("user_score").length, 1)
	const [users, ids] = reads("user_score")[0].args
	assert.equal(users.length, 10)
	assert.equal(ids.length, 50)
	assert.equal(reads("user_watch_log").length + reads("episode").length, 0)
})

test("older live follows still lead when five other members fill start", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 16) })
	const { db, loader } = await fixture()
	const others = ["bea", "cam", "dan", "eve", "fay"]
	db.profiles = ["ana", ...others].map((handle) => ({
		user_id: handle,
		handle,
		created_at: db.claimed,
	}))
	db.extra = [...others, ...Array<string>(5).fill("ana")].map((user_id, i) => ({
		user_id,
		kind: "rated",
		media_type: "movie",
		tmdb_id: 100 + i,
		id: "rated:movie:" + (100 + i),
		occurred_at: Date.now() - 2000 - i,
		score: 9,
	}))
	db.batch = [...db.extra.slice(0, 5), db.extra.at(-1)]
	const { rows } = await (
		await loader({
			request: new Request("https://goodwatch.app/api/community/activity?place=start"),
		})
	).json()
	assert.deepEqual(
		rows.map((r: { handle: string }) => r.handle),
		["ana", "bea", "cam", "dan", "eve"],
	)
})

test("Everyone shows a member their newly published review on a previously rated movie", async () => {
	const { db, readActivity, readStartActivity } = await fixture()
	db.at = Date.now() - 86400000
	db.extra = [
		{
			user_id: "ana",
			id: "review:movie:10",
			kind: "review",
			media_type: "movie",
			tmdb_id: 10,
			occurred_at: Date.now() - 1000,
		},
	]
	db.live = true
	db.review = "Fight Club is worth a second watch."
	db.following = []
	const { rows } = await readActivity("ana", {})
	assert.equal(rows[0]?.kind, "review")
	assert.equal(rows.length, 1)
	assert.equal(rows[0].review, db.review)
	assert.equal(rows[0].spoiler, true)
	assert.equal(rows[0].items[0].score, 8)
	assert.equal(rows[0].target, null)
	assert.equal(rows[0].reveal, null)
	assert.equal((await readActivity("ana", { scope: "everyone", kinds: ["review"] })).rows.length, 1)
	assert.equal((await readActivity("ana", { scope: "following" })).rows.length, 0)
	assert.equal((await readStartActivity("ana")).rows.length, 0)
	db.live = false
	assert.equal((await readActivity("ana", {})).rows.length, 0)
})

// evaluateBadges sends a live step to the Inbox and to community activity, and keeps backfilled and imported steps out
// of both. Bundled against a scripted store and history; never touches a database or Redis.
import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

async function evaluator(history: string) {
	const stubs: Record<string, string> = {
		"~/utils/crate": `export const db={analytics:[],inbox:[],steps:[],events:[],launch:{created_at:new Date("2025-01-01"),inbox_line:null}}
export const query=async(sql)=>sql.includes("FROM doc.user_badge_launch")?(db.launch?[db.launch]:[]):[]
export const execute=async()=>({rowcount:1})
export const insertRows=async(table,cols,rows,opts)=>{if(opts.conflict.join()!=="user_id,badge,step")throw Error("missing PK"); if(db.steps.some(s=>s.slice(0,3).join()===rows[0].slice(0,3).join()))return {rowcount:0};db.steps.push(rows[0]);return {rowcount:1}}`,
		"~/utils/cache":
			"export const getRedisCluster=()=>({set:async()=>'OK',eval:async()=>1,get:async()=>null})",
		"~/telemetry/product-analytics.server":
			'import {db} from "~/utils/crate";export const captureProductEvent=(...args)=>db.analytics.push(args)',
		"~/server/inbox/lines.server":
			'import {db} from "~/utils/crate";export const addLine=async(...args)=>{db.inbox.push(args);return true}',
		"./history.server": history,
		"~/server/community/activity-store.server":
			'import {db} from "~/utils/crate";export const recordEvent=(user,...events)=>{db.events.push(...events.map(e=>[user,e.id,e.kind]))};export const purgeEvents=async()=>{}',
		"./record.server": "export const installBadges=()=>{}",
		"./journal.server": "export const record=()=>{}",
		"~/server/auth/runtime.server": "export const getBetterAuth=async()=>({})",
	}
	const result = await build({
		stdin: {
			contents: `export { evaluateBadges } from "./app/server/badges/evaluate.server"; export { db } from "~/utils/crate"`,
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [
			{
				name: "isolated",
				setup(builder) {
					builder.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
						contents: stubs[path],
						resolveDir: process.cwd(),
					}))
				},
			},
		],
	})
	return import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}#${Math.random()}`
	)
}

const account = { id: "me", createdAt: new Date("2025-01-01") }

test("a live step reaches the Inbox as its own badge line", async () => {
	const { evaluateBadges, db } = await evaluator(
		'export const history=async()=>({counts:{"feature-found-it":{have:12}},quiet:false,active:true,bulk:[],events:[{id:"rated:movie:603",kind:"rated"}]})',
	)
	const reached = await evaluateBadges("me", account)
	assert.deepEqual(
		reached.map((r: { step: number }) => r.step),
		[1, 2],
	)
	assert.deepEqual(db.inbox, [
		["me", { kind: "badge", object: "badge:feature-found-it:1" }],
		["me", { kind: "badge", object: "badge:feature-found-it:2" }],
	])
	// The drain's activity from history, then each live step.
	assert.deepEqual(db.events, [
		["me", "rated:movie:603", "rated"],
		["me", "badge:feature-found-it:1", "badge"],
		["me", "badge:feature-found-it:2", "badge"],
	])
})

test("imported and historical steps never make a line", async () => {
	const quiet = await evaluator(
		'export const history=async()=>({counts:{"feature-found-it":{have:12}},quiet:true,active:true,bulk:[],events:[]})',
	)
	await quiet.evaluateBadges("me", account)
	assert.deepEqual(quiet.db.inbox, [])
	assert.deepEqual(quiet.db.events, [])
	const backfilled = await evaluator(
		'export const history=async()=>({counts:{"feature-found-it":{have:12,historicalHave:12}},quiet:false,active:true,bulk:[],events:[]})',
	)
	await backfilled.evaluateBadges("me", account)
	assert.deepEqual(backfilled.db.inbox, [])
	assert.deepEqual(backfilled.db.events, [])
})

test("a replay of a claimed step cannot repeat the feed or notify followers", async () => {
	const { evaluateBadges, db } = await evaluator(
		'export const history=async()=>({counts:{"community-from-the-pulse":{have:1,titles:["movie:2"]}},quiet:false,active:true,bulk:[],events:[]})',
	)
	await evaluateBadges("me", account)
	await evaluateBadges("me", account)
	assert.deepEqual(db.events, [["me", "badge:community-from-the-pulse:1", "badge"]])
	assert.deepEqual(db.analytics, [
		[
			"me",
			"badge step reached",
			{
				step: 1,
				badge: "community-from-the-pulse",
				family: "community",
				rarity: "Common",
				by_import: false,
			},
		],
	])
	assert.deepEqual(db.inbox, [
		["me", { kind: "badge", object: "badge:community-from-the-pulse:1" }],
	])
})

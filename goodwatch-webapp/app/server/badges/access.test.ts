import test from "node:test"
import assert from "node:assert/strict"
import { build } from "esbuild"
import { DEFAULT_VISIBILITY } from "../../domain/profile.ts"

async function profile() {
	const compiled = await build({
		stdin: {
			contents: 'export * from "./app/server/badges/page.server";export {db} from "~/utils/crate"',
			resolveDir: process.cwd(),
		},
		bundle: true,
		format: "esm",
		platform: "node",
		write: false,
		plugins: [
			{
				name: "badge-fixture",
				setup(builder) {
					builder.onResolve({ filter: /^~\/(utils|telemetry|server)\// }, ({ path }) =>
						path === "~/utils/title-key" ? undefined : { path: "fixture", namespace: "fixture" },
					)
					builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
						contents: `
 export const db={events:[],writes:[],reads:[],shell:{viewer:"member",visibility:${JSON.stringify(DEFAULT_VISIBILITY)}}}
 export const loadProfileShell=()=>{if(db.blocked)throw new Response(null,{status:404});return {ownerId:"owner",viewerId:"me",shell:db.shell}}
 export const titlePath=()=>"/movie",titleDisplays=async keys=>new Map(keys.map(k=>[k,{title:"Shown"}]))
 export const captureProductEvent=(...a)=>db.events.push(a),followingIds=()=>new Set(["blocked","eligible"]),hiddenFrom=()=>new Set(["blocked"])
 export const execute=(sql,args)=>{db.writes.push(args);return {rowcount:1}}
 export const query=async(sql,args)=>{
 db.reads.push([sql,args])
 if(db.missing&&sql.includes("user_badge_launch"))throw new Error("Relation 'doc.user_badge_launch' unknown")
 if(sql.includes("FROM doc.user_badge_launch"))return [{inbox_line:"Your badges are here"}]
 if(sql.includes("FROM doc.user_profile"))return [{user_id:"eligible",handle:"reader",step:1,badge:"scoring-scores",visibility:null}]
 if(sql.includes("FROM doc.user_badge WHERE"))return ["scoring-scores","shows-saw-it-through"].map(badge=>({badge,step:1,have:32,titles:["movie:1"]}))
 if(sql.includes("FROM doc.user_score")||sql.includes("FROM doc.user_watch_log"))return [{tmdb_id:1,media_type:"movie"}]
 return []
 }
 `,
					}))
				},
			},
		],
	})
	return import(
		"data:text/javascript;base64," +
			Buffer.from(compiled.outputFiles[0].text).toString("base64") +
			"#" +
			crypto.randomUUID()
	)
}
test("a block or hidden audience stops before any progress read", async () => {
	const { db, loadBadges, seen } = await profile()
	const denied = () =>
		assert.rejects(
			loadBadges({}, "owner"),
			(e: unknown) => e instanceof Response && e.status === 404,
		)
	db.blocked = true
	await denied()
	db.blocked = false
	db.shell.visibility.badges = "me"
	await denied()
	await assert.rejects(seen({}, "owner", "scoring-scores", 1))
	assert.deepEqual(db.reads, [])
	assert.deepEqual(db.writes, [])
})
test("scores and seen evidence are filtered independently, seen writes target only the owner", async () => {
	const { db, loadBadges, seen } = await profile()
	db.shell.visibility.seen = "me"
	const { cards } = await loadBadges({}, "owner")
	const card = (id: string) => cards.find((c: { id: string }) => c.id === id)
	// Scores always show (Q97); the diary's titles follow Seen.
	assert.equal(card("scoring-scores").titles.length, 1)
	assert.deepEqual(card("scoring-scores").following, ["reader"])
	assert.deepEqual(card("shows-saw-it-through").titles, [])
	assert.ok(!JSON.stringify(db.reads).includes("blocked"))
	db.shell.viewer = "owner"
	await seen({}, "owner", "scoring-scores", 1)
	assert.deepEqual(db.writes[0], ["owner", "scoring-scores", 1])
})
test("a visitor sees badges before the member closes the notice (owner, Q88)", async () => {
	const { db, loadBadges } = await profile()
	const { cards } = await loadBadges({}, "owner")
	assert.ok(
		cards.some((c: { id: string; step: number }) => c.id === "scoring-scores" && c.step === 1),
	)
	assert.ok(!JSON.stringify(db.reads).includes("badge_notice"))
})
test("the profile header keeps working when the launch line can't be read", async () => {
	const { db, badgeLaunchLine } = await profile()
	assert.equal(await badgeLaunchLine("owner"), "Your badges are here")
	db.missing = true
	assert.equal(await badgeLaunchLine("owner"), undefined)
})
test("seeing a step is tracked with the member's real badge, whoever may see their badges (owner, Q81)", async () => {
	const { db, seen } = await profile()
	db.shell = {
		viewer: "owner",
		visibility: { ...db.shell.visibility, badges: "me" },
	}
	await seen({}, "owner", "scoring-scores", 1)
	assert.deepEqual(db.events, [["owner", "badge seen", { badge: "scoring-scores", step: 1 }]])
})

// The Talk rows behind Coming for you and the conversation badges (#826, #827) are read where every badge is counted:
// a missing table or a Crate hiccup there leaves those badges for the next count, and never fails the rest.
// Bundled against a Crate that answers only badge_generation; never touches a database.
import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

async function loader(crate?: string) {
	const stubs: Record<string, string> = {
		"~/utils/crate":
			crate ??
			`export const insertRows=async()=>{};export const query = async (sql) => {
	if (sql.includes("FROM doc.badge_generation")) return [{ launched_at: 1000 }]
	throw new Error("TableUnknownException: doc.talk_first_review")
}`,
		"~/server/community/block.server": "export const hiddenFrom = async () => new Set()",
		"./record.server": "export const schedule = () => {}",
	}
	const result = await build({
		stdin: {
			contents: `export { comingForYou, loadTalkFacts,claimActivity } from "./app/server/badges/talk.server"`,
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
					}))
				},
			},
		],
	})
	return (await import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
	)) as typeof import("./talk.server.ts")
}

test("unreadable Talk rows leave Coming for you and the conversation badges uncounted, without failing", async () => {
	const { comingForYou, loadTalkFacts } = await loader()
	const warn = console.warn
	console.warn = () => {}
	try {
		assert.equal(await comingForYou("me"), null)
		assert.equal(await loadTalkFacts("me", new Map(), () => false), null)
	} finally {
		console.warn = warn
	}
})

test("activity-only owners get live claimed reactions, excluding legacy and withdrawn ones", async () => {
	const { claimActivity, loadTalkFacts } = await loader(`
 const claims=new Map()
 const target="activity:ana:rated:movie:10"
 export const insertRows=async(table,cols,rows,opts)=>{
 if(table!=="badge_activity_reaction"||opts.conflict.join()!=="user_id,target,reactor")throw Error("wrong claim")
 for(const row of rows){
 const data=Object.fromEntries(cols.map((k,i)=>[k,row[i]]))
 if(!claims.has(data.reactor))claims.set(data.reactor,data)
 }
 }
 export const query=async(sql,args)=>{
 if(sql.includes("FROM doc.badge_generation"))return [{launched_at:1}]
 if(sql.includes("FROM doc.user_score")){
 if(sql.includes("JOIN")||!sql.includes("tmdb_id=?")||!args.includes(10))throw Error("unkeyed")
 return [{user_id:"ana",score:9},{user_id:"me",score:claims.size?8:5}]
 }
 if(sql.includes("FROM doc.badge_activity_reaction")&&args[0]==="ana")return [...claims.values()]
 if(sql.includes("FROM doc.talk_reaction"))return ["me","legacy"].map(user_id=>({user_id,target,created_at:2000}))
 return []
 }
 `)
	for (const id of ["me", "me", "removed"])
		await claimActivity("ana", id, "activity:ana:rated:movie:10")
	const facts = await loadTalkFacts("ana", new Map(), () => false)
	assert.deepEqual(facts?.activity, [{ reactor: "me", apart: true }])
})

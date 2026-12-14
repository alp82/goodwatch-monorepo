import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"

test("guest boards batch settings for all displayed faces", async () => {
	const stubs: Record<string, string> = {
		"~/utils/auth": "export const getUserIdFromRequest=async()=>null",
		"~/server/community/block.server": "export const hiddenFrom=async()=>new Set()",
		"~/server/community/follow.server": "export const followingIds=async()=>new Set()",
		"./block.server": "export const hiddenFrom=async()=>new Set()",
		"./follow.server": "export const followingIds=async()=>new Set()",
		"~/server/talk/repo.server": "export const repo={}",
		"~/server/talk/stream.server": "export const hasWatched=async()=>false",
		"~/server/taste-portrait/display.server": "export const titleDisplays=async()=>new Map()",
		"~/server/profile/avatar-choice.server":
			'export const resolveAvatar=async()=>({url:null,color:"amber"})',
		"~/server/profile/settings.server":
			'import {db} from "~/utils/crate";export const getProfileSettings=async()=>{db.settings++;return {}}',
		"~/server/share-lists/view.server": "export const getCachedProfileByUserId=async()=>null",
		"./snapshot.server": `import {RANGES,CATEGORIES} from "~/domain/leaderboards"
import {db} from "~/utils/crate"
export const readHistory=async()=>({})
export const readBoards=async()=>({ranges:Object.fromEntries(RANGES.map(r=>[r,{tally:Object.fromEntries(CATEGORIES.map(c=>[c.key,Object.fromEntries(db.people.map(p=>[p.user_id,1]))]))}]))})`,
		"~/utils/crate": `export const db={settings:0,people:Array.from({length:11},(_,i)=>({user_id:String(i),handle:"reader_"+i,created_at:i?1800000000000:1}))}
export async function query(sql){
if(sql.includes("doc.user_profile"))return db.people
if(sql.includes("doc.user_setting")){db.settings++;return []}
throw Error(sql)}`,
	}
	const out = await build({
		stdin: {
			contents:
				'export {loadLeaderboards} from "./app/server/leaderboards/page.server";export {db} from "~/utils/crate"',
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		alias: { "~": path.resolve("app") },
		write: false,
		plugins: [
			{
				name: "boards",
				setup(b) {
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }))
				},
			},
		],
	})
	const { db, loadLeaderboards } = await import(
		"data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64")
	)
	const data = await loadLeaderboards(new Request("https://example.test/community/leaderboards"))
	assert.equal(db.settings, 1)
	assert.equal(Object.keys(data.faces.byHandle).length, 10)
	assert.doesNotMatch(
		JSON.stringify(data),
		/reader_0/,
		"a member awaiting the profiles strip stays hidden",
	)
})

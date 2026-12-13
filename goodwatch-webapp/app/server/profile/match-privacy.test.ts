// Bundle the real header and Compare against one mutable owner fixture. No service clients.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"

const app = path.resolve("app")
const result = await build({
	stdin: {
		contents: `export {loadProfileHeader} from "./server/profile/header.server"
 export {getMemberCompare} from "./server/profile/compare.server"
 export {visibility,reads} from "./server/profile/page.server"`,
		resolveDir: app,
	},
	bundle: true,
	write: false,
	platform: "node",
	format: "esm",
	alias: { "~": app },
	plugins: [
		{
			name: "fixture",
			setup(b) {
				b.onResolve({ filter: /.*/ }, ({ path }) => {
					if (path.startsWith("~/domain/") || /\/(header|compare)\.server$/.test(path)) return
					return { path: "services", namespace: "fixture" }
				})
				b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
					contents: `
export const getProfilePortrait=null, titleDisplays=null,loadMemberTaste=null,getTitleSnapshot=null,getUserData=null,titlePath=null,parseTitleKey=null,titleKey=null,bothLove=null,comparePulls=null,sharedScores=null,yourEdgesOnTheirScale=null
 export const visibility={taste:"me",scores:"members"}
 export const loadProfileShell=()=>({shell:{viewer:"member",visibility},ownerId:"ana",viewerId:"jay"})
 export const timeRequestWork=(_r,_k,read)=>read()
 export let reads=0
 export const getMemberMatch=()=>{reads++;return {percent:82,shared:103}}
 `,
				}))
			},
		},
	],
})
const fixture = await import(
	`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
)
test("private Scores prevent Compare reads and override a cached header match", async () => {
	const header = async () =>
		(await fixture.loadProfileHeader(new Request("https://example.test/u/ana"), "ana")).header.match
	assert.deepEqual(await header(), { percent: 82, tier: "Like-minded", shared: 103 })
	fixture.visibility.scores = "me"
	assert.equal(await header(), null)
	assert.deepEqual(await fixture.getMemberCompare("jay", "ana", fixture.visibility), {
		status: "private",
	})
	assert.equal(fixture.reads, 1)
})

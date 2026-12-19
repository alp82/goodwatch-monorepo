import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"
import { reviewFilters } from "../../domain/profile-reviews.ts"
import type * as ProfileReviews from "./profile-reviews.server.ts"

// Exercise both profile reads over the real repo with only Crate and blocks replaced.
async function fixture() {
	const result = await build({
		entryPoints: ["app/server/talk/profile-reviews.server.ts"],
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [
			{
				name: "profile-review-fixture",
				setup(builder) {
					builder.onResolve(
						{ filter: /^~\/(utils\/crate|server\/community\/block.server)$/ },
						(args) => ({ path: args.path, namespace: "fixture" }),
					)
					builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
						contents: `
 export const timestampsAsMillis=()=>{throw Error("unexpected conversion")}
 export const blockedEitherWay=async viewer=>viewer==="blocked"
 export const execute=()=>{throw Error("unexpected write")}
 export function query(sql,args){
 if(sql.includes("FROM doc.talk_review")){
 const [user_id,limit,offset]=args
 const live=sql.includes("state = 'live'")
 return Array.from({length:1002},(_,i)=>({
 user_id,media_type:"movie",tmdb_id:1002-i,state:i===0&&!live?"pending":"live",
 spoiler:i===1?"author":"none",created_at:1002-i,source:"native"
 })).filter(r=>!live ||r.tmdb_id!==1002).slice(offset,offset+limit)
 }
 if(sql.includes("FROM doc.movie"))return args[0].map(tmdb_id=>({tmdb_id,title:"Title "+tmdb_id}))
 if(sql.includes("FROM doc.user_score")){
 const words=sql.startsWith("SELECT user_id")
 if(words && args[1].length>25) throw Error("Read review bodies outside the page")
 return args[1].map(tmdb_id=>({user_id:"owner",media_type:"movie",tmdb_id,score:null,review:words?(tmdb_id===999?"Just shortened":"My review of movie "+tmdb_id):undefined}))
 }
 throw Error(sql)
 }
 `,
					}))
				},
			},
		],
	})
	return import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
	) as Promise<typeof ProfileReviews>
}

test("Profile reviews keep private rows and covered text out of visitors' pages and overview", async () => {
	const { profileReviews, profileReviewPage } = await fixture()
	const filters = reviewFilters(new URLSearchParams())
	const owner = await profileReviewPage("owner", "owner", filters)
	assert.equal(owner.total, 1002)
	assert.equal(owner.reviews[0].state, "pending")
	assert.equal(owner.reviews[1].text, "My review of movie 1001")
	const guest = await profileReviewPage("owner", null, filters)
	assert.equal(guest.total, 1001)
	assert.equal(guest.reviews[0].text, null)
	assert.equal(guest.reviews[1].text, "My review of movie 1000")
	assert.equal((await profileReviewPage("owner", "blocked", filters)).total, 0)
	const preview = await profileReviews("owner", "owner", 3, true)
	assert.equal(preview.length, 2)
	assert.ok(!guest.reviews.some((r) => r.tmdbId === 999), "stale live row with private words")
	assert.equal(preview[0].state, "live")
	assert.equal(preview[0].text, null)
	const last = await profileReviewPage("owner", null, { ...filters, page: 41 })
	assert.equal(last.reviews[0].text, "My review of movie 1")
})

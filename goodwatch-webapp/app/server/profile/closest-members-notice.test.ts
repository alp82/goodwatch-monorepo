import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"
import { DEFAULT_PROFILE_SETTINGS } from "../../domain/profile.ts"

// Exercise profile writes with an isolated user_setting store that honors ON CONFLICT DO NOTHING.
const result = await build({
	stdin: {
		contents: `export {saveProfileSettings,recordClosestMembersNotice} from "./settings.server"
 export {action as claim} from "../../routes/api.handle"
 export {action as notice} from "../../routes/api.profile.settings"
 export {stored} from "~/server/user-settings.server"`,
		resolveDir: path.resolve("app/server/profile"),
	},
	bundle: true,
	platform: "node",
	alias: { "~": path.resolve("app") },
	format: "esm",
	write: false,
	plugins: [
		{
			name: "settings",
			setup(b) {
				b.onResolve({ filter: /.*/ }, ({ path }) =>
					path === "./settings.server" ||
					path === "~/server/profile/settings.server" ||
					path.startsWith("../../routes/")
						? undefined
						: { path: "fixture", namespace: "fixture" },
				)
				b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
					contents: `
 export const stored={}
 export const json=(body,init)=>Response.json(body,init)
 export const getUserIdFromRequest=async()=>"ana",getUserFromRequest=async()=>({id:"ana"})
 export class ShareListError extends Error {status=409}
 export const claimHandle=async(_,handle)=>{if(handle==="taken")throw new ShareListError();return {handle}}
 export const fromThisSite=()=>true,readJsonLimited=async(request)=>({ok:true,value:await request.json()})
 export const useMutation=null,useQuery=null,isHandleTaken=null,handleProblem=null,normalizeHandle=null
 export const validateProfileSettings=null,providerPhotoForSettings=null,avatarVersion=null,getUserData=null
 export async function setUserSettings({settings,options}){
 for(const [key,value] of Object.entries(settings)) if(!options?.ignoreUpdate || !(key in stored))stored[key]=value
 return {rowcount:1}
 }
 export const pruneProviderAvatars=async()=>{}
 export const DEFAULT_PROFILE_SETTINGS={}, IMPORT_CTA_KEYS={},LINK_SERVICES=[],parseVisibility=null,LINK_RULES={},parseAvatarChoice=null,forgetOgCard=null,resetPageCache=null,getCachedProfileByUserId=null,resetProfileViews=null,getUserSettings=null,readProviderAvatar=null,profileCardPaths=null
 `,
				}))
			},
		},
	],
})
const { claim, notice, stored, saveProfileSettings, recordClosestMembersNotice } = await import(
	`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
)
test("repeated displays keep the first timestamp, only an explicit action acknowledges", async () => {
	await recordClosestMembersNotice("ana", "shown")
	const first = stored.closest_members_notice_shown_at
	assert.ok(Number.isFinite(Date.parse(first)))
	await new Promise((resolve) => setTimeout(resolve, 5))
	await recordClosestMembersNotice("ana", "shown")
	assert.deepEqual({ ...stored }, { closest_members_notice_shown_at: first })
	await recordClosestMembersNotice("ana", "seen")
	assert.equal(stored.closest_members_notice_seen, "yes")
})
test("saving the profile acknowledges both notices with the visibility write", async () => {
	delete stored.closest_members_notice_seen
	assert.ok(await saveProfileSettings("ana", DEFAULT_PROFILE_SETTINGS, null))
	assert.equal(stored.closest_members_notice_seen, "yes")
	assert.equal(stored.profile_public_notice_seen, "yes")
	assert.equal(stored.profile_visibility, JSON.stringify(DEFAULT_PROFILE_SETTINGS.visibility))
})

test("failed claims do not acknowledge, successful claims do", async () => {
	delete stored.closest_members_notice_seen
	const request = (handle: string) =>
		new Request("https://example.test/api/handle", {
			method: "POST",
			body: JSON.stringify({ handle }),
		})
	assert.equal((await claim({ request: request("taken") })).status, 409)
	assert.equal(stored.closest_members_notice_seen, undefined)
	assert.equal((await claim({ request: request("ana") })).status, 200)
	assert.equal(stored.closest_members_notice_seen, "yes")
})
test("the strip endpoint accepts only shown and seen, never a caller's timestamp", async () => {
	delete stored.closest_members_notice_seen
	delete stored.closest_members_notice_shown_at
	const post = (closestMembersNotice: string) =>
		notice({
			request: new Request("https://example.test/api/profile/settings", {
				method: "POST",
				body: JSON.stringify({ closestMembersNotice }),
			}),
		})
	assert.equal((await post("1970-01-01T00:00:00.000Z")).status, 400)
	assert.equal(stored.closest_members_notice_shown_at, undefined)
	assert.equal((await post("shown")).status, 200)
	assert.ok(stored.closest_members_notice_shown_at)
	assert.equal((await post("seen")).status, 200)
	assert.equal(stored.closest_members_notice_seen, "yes")
})

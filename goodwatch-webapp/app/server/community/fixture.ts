// Bundle real community logic against a scripted database and fixed session.
import { build } from "esbuild"
export async function fixture(entry: string) {
	const path =
		entry === "members"
			? "./app/routes/api.community.members"
			: entry === "palette"
				? "./app/routes/api.command-palette"
				: "./app/server/community/" + entry + ".server"
	const result = await build({
		stdin: {
			contents: `export * from "${path}"; export { db } from "~/utils/crate"`,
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
					const stubs: Record<string, string> = {
						"./title-follows.server":
							'export const facesOf=async people=>new Map(people.map(p=>[p.userId,{url:null,color:"sky"}]))',
						"~/server/title-cards.server":
							'import {db} from "~/utils/crate"; export const MAX_KEYS=60;export const getDisplayFields=async keys=>new Map(keys.map(k=>[k,db.titles.get(k)]))',
						"~/server/inbox/lines.server":
							'import {db} from "~/utils/crate";export const addLine=async(...args)=>{(db.inbox??=[]).push(args);return true}',
						"~/server/profile/settings.server":
							'export const getProfileSettings=async id=>({visibility:{scores:id==="private"?"me":"members"}})',
						"~/server/taste/member-match.server":
							"export const getMemberMatch=async ()=>({shared:17,percent:80}), rankTables=async()=>null",
						"~/server/taste/member.server":
							'import {db} from "~/utils/crate"; export const readStoredTastes=async ids=>{(db.tasteBatches??=[]).push(ids);return ids.map(id=>id==="brian"?null:{vector:[1,0],liked:5})}',
						"~/server/profile/avatar-choice.server":
							'export const resolveAvatar=async()=>({url:null,color:"sky"})',
						"~/utils/auth":
							'import {db} from "~/utils/crate";export const getUserFromRequest=async()=>db.viewer?{id:db.viewer}:null;export const getUserIdFromRequest=async()=>db.viewer',
						"~/server/command-palette.server":
							'import {db} from "~/utils/crate";export const getPaletteAnswer=async()=>db.answer',
						"~/server/media-payload.server": "export const presentCatalogLoader=loader=>loader",
						"@remix-run/node": "export const json=(data,init)=>Response.json(data,init)",
						"~/utils/crate": `export const db={writes:[],rows:[],limits:[],events:[]}
export const execute=async(sql,args)=>{db.writes.push([sql,args]);return {rowcount:1}}
export const query=async(sql,args)=>{(db.reads??=[]).push([sql,args]);return db.rows.shift()??[]}`,
						"~/server/share-lists/view.server":
							'export const getProfileByHandle=async handle=>handle==="gone"?null:{userId:handle,handle};export const getProfileByUserId=async id=>id==="nohandle"?null:{handle:id}',
						"~/server/rate-limit.server":
							'import {db} from "~/utils/crate";export const rateLimiter={take:async(...args)=>{db.limits.push(args);return {allowed:!db.limited,retryAfterSeconds:42}}}',
						"~/telemetry/product-analytics.server":
							'import {db} from "~/utils/crate"; export const captureProductEvent=(...args)=>db.events.push(args)',
					}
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
	return import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}#${Math.random()}`
	)
}

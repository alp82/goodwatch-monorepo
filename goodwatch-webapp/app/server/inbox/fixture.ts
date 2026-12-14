// Bundle the real Inbox server modules against an in-memory user_inbox table and stubbed live facts. Never touches a
// database: `~/utils/crate` is replaced by a small store that understands the statements these modules send.
import { build } from "esbuild"

const stubs: Record<string, string> = {
	"~/utils/crate": `
export const db = { rows: [], writes: [], reads: [], events: [], settings: {}, hidden: [], followers: [], following: [],
  handles: {}, unseen: [], launch: null, launchedAt: null, landed: { movies: [], shows: [] }, objects: {}, steps: [] }
const inbox = () => db.rows
const like = (sql, re) => re.test(sql.replace(/\\s+/g, " "))
export const query = async (sql, args = []) => {
  db.reads.push([sql, args])
  if (like(sql, /FROM doc\\.user_profile/)) return args.filter((id) => db.handles[id]).map((id) => ({ user_id: id, handle: db.handles[id] }))
  if (like(sql, /FROM doc\\.user_badge_step/)) return db.unseen.map((s) => ({ badge: s.split(":")[0], step: Number(s.split(":")[1]) }))
  if (like(sql, /FROM doc\\.user_badge_launch/)) return db.launch ? [db.launch] : []
  if (like(sql, /FROM doc\\.badge_generation/)) return db.launchedAt ? [{ launched_at: db.launchedAt }] : []
  if (like(sql, /SELECT DISTINCT kind FROM doc\\.user_inbox/)) return [...new Set(inbox().filter((r) => r.user_id === args[0]).map((r) => r.kind))].map((kind) => ({ kind }))
  if (like(sql, /FROM doc\\.user_inbox/)) {
    const [user] = args
    let rows = inbox().filter((r) => r.user_id === user)
    if (like(sql, /kind = 'follow' AND \\? = ANY\\(actor_ids\\) AND created_at > \\?/))
      return rows.filter((r) => r.kind === "follow" && r.actor_ids.includes(args[1]) && r.created_at > +args[2]).slice(0, 1)
    if (like(sql, /AND id = \\?$/)) return rows.filter((r) => r.id === args[1])
    if (like(sql, /kind = \\? AND subject = \\? AND \\? = ANY/)) return rows.filter((r) => r.kind === args[1] && r.subject === args[2] && r.actor_ids.includes(args[3]))
    if (like(sql, /kind = 'badge' AND read_at IS NULL/)) return rows.filter((r) => r.kind === "badge" && r.read_at === null)
    if (like(sql, /counts = true AND read_at IS NULL/)) return rows.filter((r) => r.counts && r.read_at === null && r.updated_at > +args[1])
    if (like(sql, /AND id IN/)) return rows.filter((r) => args.slice(1).includes(r.id))
    if (like(sql, /kind IN/)) {
      const since = args.findIndex((a) => a instanceof Date)
      const kinds = args.slice(1, since)
      const [, before, , afterId] = args.slice(since)
      rows = rows.filter((r) => kinds.includes(r.kind) && r.updated_at > +args[since] &&
        (!before || r.updated_at < +before || (r.updated_at === +before && r.id > afterId)))
      const limit = Number(/LIMIT (\\d+)/.exec(sql)[1])
      return rows.sort((a, b) => b.updated_at - a.updated_at || (a.id < b.id ? -1 : 1)).slice(0, limit).map((r) => ({ ...r }))
    }
  }
  return []
}
export const execute = async (sql, args = []) => {
  db.writes.push([sql, args])
  if (like(sql, /^INSERT INTO doc\\.user_inbox/)) {
    const [user_id, id, kind, subject, actor_ids, reactions, counts, created_at, updated_at] = args
    const old = inbox().find((r) => r.user_id === user_id && r.id === id)
    if (old) Object.assign(old, { actor_ids: [...new Set([...old.actor_ids, ...actor_ids])], reactions, updated_at: +updated_at, read_at: null })
    else inbox().push({ user_id, id, kind, subject, actor_ids, reactions, counts, created_at: +created_at, updated_at: +updated_at, read_at: null })
    return { rowcount: 1 }
  }
  if (like(sql, /^UPDATE doc\\.user_inbox SET actor_ids/)) {
    const row = inbox().find((r) => r.user_id === args[2] && r.id === args[3])
    Object.assign(row, { actor_ids: args[0], reactions: args[1] })
    return { rowcount: 1 }
  }
  if (like(sql, /^UPDATE doc\\.user_inbox SET read_at = \\? WHERE user_id = \\? AND id IN/)) {
    const rows = inbox().filter((r) => r.user_id === args[1] && args.slice(2).includes(r.id) && r.read_at === null)
    for (const r of rows) r.read_at = +args[0]
    return { rowcount: rows.length }
  }
  if (like(sql, /^UPDATE doc\\.user_inbox SET read_at = \\? WHERE user_id = \\? AND read_at IS NULL/)) {
    const rows = inbox().filter((r) => r.user_id === args[1] && r.read_at === null)
    for (const r of rows) r.read_at = +args[0]
    return { rowcount: rows.length }
  }
  if (like(sql, /^DELETE FROM doc\\.user_inbox WHERE user_id = \\? AND id IN/)) {
    db.rows = inbox().filter((r) => !(r.user_id === args[0] && args.slice(1).includes(r.id)))
    return { rowcount: 1 }
  }
  if (like(sql, /^UPDATE doc\\.user_badge_step/)) {
    const before = db.unseen.length
    db.unseen = db.unseen.filter((s) => !(s.split(":")[0] === args[1] && Number(s.split(":")[1]) <= args[2]))
    db.steps.push([args[1], args[2]])
    return { rowcount: before - db.unseen.length }
  }
  if (like(sql, /^UPDATE doc\\.user_badge_launch/)) {
    if (db.launch) db.launch.opened_at = Date.now()
    return { rowcount: 1 }
  }
  return { rowcount: 0 }
}`,
	"~/utils/cache": `import {db} from "~/utils/crate"
export const declareResettableCache = (d) => { db.cacheDeclared = d }
export const cached = async ({ target, params, name }) => {
  const key = JSON.stringify([name, params])
  db.cacheReads = [...(db.cacheReads ?? []), { name, params }]
  db.cache ??= new Map()
  if (!db.cache.has(key)) db.cache.set(key, await target(params))
  return db.cache.get(key)
}
export const resetCache = async ({ name, params }) => {
  db.resets = [...(db.resets ?? []), { name, params }]
  db.cache?.delete(JSON.stringify([name, params]))
  return 1
}`,
	"~/telemetry/product-analytics.server":
		'import {db} from "~/utils/crate"; export const captureProductEvent=(...args)=>db.events.push(args)',
	"~/server/user-settings.server":
		'import {db} from "~/utils/crate"; export const getUserSettings=async()=>db.settings',
	"~/server/community/block.server":
		'import {db} from "~/utils/crate"; export const hiddenFrom=async()=>new Set(db.hidden)',
	"~/server/community/follow.server":
		'import {db} from "~/utils/crate"; export const followerIds=async()=>new Set(db.followers); export const followingIds=async()=>new Set(db.following)',
	"~/server/newly-available.server":
		'import {db} from "~/utils/crate"; export const getRecentlyLanded=async()=>db.landed',
	"~/server/viewer.server":
		"export const getViewerContext=async()=>({wishlist:new Map([[1e12+7,new Date()]])})",
	"~/server/profile/settings.server":
		'export const getProfileSettings=async()=>({avatar:{kind:"initial",color:"sky"},providerPhoto:null})',
	"~/server/profile/avatar-choice.server":
		"export const resolveAvatar=async(id,handle,choice)=>({url:null,color:choice.color})",
	"~/server/share-lists/view.server":
		'import {db} from "~/utils/crate"; export const getProfileByUserId=async id=>db.handles[id]?{userId:id,handle:db.handles[id]}:null',
	"~/server/inbox/objects.server":
		'import {db} from "~/utils/crate"; export const viewObjects=async(viewer,keys)=>new Map(keys.filter(k=>db.objects[k]).map(k=>[k,db.objects[k]]))',
}

export async function inboxFixture() {
	const result = await build({
		stdin: {
			contents: `export * from "./app/server/inbox/lines.server"; export * from "./app/server/inbox/read.server"; export * from "./app/server/inbox/state.server"; export { db } from "~/utils/crate"`,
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
						path in stubs || path === "./objects.server"
							? {
									path: path === "./objects.server" ? "~/server/inbox/objects.server" : path,
									namespace: "stub",
								}
							: undefined,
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

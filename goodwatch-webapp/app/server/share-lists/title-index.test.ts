// In members' share lists (Talk spec section 9): the title index, who each reader sees, and how lists group.
// The real module is bundled against a scripted Crate, so the SQL filters and the in-process index run as shipped.
import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

type Row = Record<string, unknown>
interface Db {
	reads: [string, unknown[]][]
	lists: Row[]
	profiles: Row[]
	blocks: Row[]
	settings: Record<string, { visibility: Record<string, string> }>
	resets: ((path: string) => boolean)[]
	announced: { paths: string[]; shareLists?: boolean }[]
}

async function load() {
	const result = await build({
		stdin: {
			contents: `export * from "./app/server/share-lists/title-index.server"; export { db } from "~/utils/crate"`,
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
						// Answers by table, so the order of reads doesn't matter.
						"~/utils/crate": `export const db={reads:[],lists:[],profiles:[],blocks:[],settings:{},resets:[],announced:[]}
export const execute=async()=>{throw Error("no writes")}
export const query=async(sql,args)=>{db.reads.push([sql,args])
if(/FROM doc\\.user_list WHERE id = \\?/.test(sql))return db.lists.filter(l=>l.id===args[0])
if(/FROM doc\\.user_list/.test(sql))return db.lists
if(/FROM doc\\.user_profile/.test(sql))return db.profiles.filter(p=>args.includes(p.user_id))
if(/FROM doc\\.user_block/.test(sql))return db.blocks.filter(b=>b.blocker_id===args[0]||b.blocked_id===args[0])
return []}`,
						"~/server/profile/settings.server": `import {db} from "~/utils/crate"
export const getProfileSettings=async id=>({visibility:{...db.settings[id]?.visibility},avatar:{kind:"initial",color:"sky"},providerPhoto:null})`,
						"~/server/profile/avatar-choice.server":
							"export const resolveAvatar=async(id,handle,choice)=>({url:null,color:choice.color})",
						"~/server/feedback/cache-revision.server":
							'import {db} from "~/utils/crate";export const announceCorrectionReset=async r=>void db.announced.push(r)',
						"~/server/page-cache.server":
							'import {db} from "~/utils/crate";export const resetPageCache=match=>db.resets.push(match)',
						// The real hiddenFrom runs; only the block module's write-side neighbours are stubbed.
						"./edges.server": "export const endFollows=async()=>{}",
						"./limits.server": "export const enforce=async()=>{}",
						"~/server/share-lists/view.server": "export const getProfileByHandle=async()=>null",
						"~/telemetry/product-analytics.server": "export const captureProductEvent=()=>{}",
					}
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
	const mod = await import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}#${Math.random()}`
	)
	return mod as typeof import("./title-index.server.ts") & { db: Db }
}

const items = (...keys: string[]) =>
	keys.map((key) => {
		const [media_type, id] = key.split(":")
		return { media_type, tmdb_id: Number(id) }
	})
const filler = ["movie:1", "movie:2", "movie:3", "movie:4"]
let created = 0
function list(
	id: string,
	userId: string,
	title: string,
	promptId: string | null,
	first = "movie:603",
) {
	return {
		id,
		user_id: userId,
		title,
		prompt_id: promptId,
		items: items(first, ...filler),
		created_at: ++created,
	}
}
const profile = (id: string) => ({ user_id: id, handle: id })

test("list titles normalize: lowercase, no punctuation or leading articles, digits kept", async () => {
	const { normalizeListTitle } = await load()
	assert.equal(normalizeListTitle("The Best Shows!"), "best shows")
	assert.equal(normalizeListTitle("best   shows"), "best shows")
	assert.equal(normalizeListTitle("A Night to Remember"), "night to remember")
	assert.equal(normalizeListTitle("An Ode..."), "ode")
	assert.equal(normalizeListTitle("Worst movies of 2024"), "worst movies of 2024")
	assert.equal(normalizeListTitle("Shows I'd rewatch forever"), "shows id rewatch forever")
	assert.equal(normalizeListTitle("Theater kids"), "theater kids")
	assert.equal(normalizeListTitle("Amélie & co."), "amélie co")
})

test("the index holds only live public five-title cards, with SQL leaving out the rest", async () => {
	const { titleShareLists, db } = await load()
	db.profiles.push(profile("ana"), profile("bob"))
	db.lists.push(
		list("AAAAAAAAA1", "ana", "Comfort rewatches", "comfort"),
		// A collection read that slipped past the filter (an AI-app list with many titles) is still left out.
		{ ...list("AAAAAAAAA2", "bob", "My saved titles", null), items: items("movie:603", "movie:9") },
	)
	const shown = await titleShareLists("movie", 603, null)
	assert.deepEqual(
		shown?.groups.flatMap((g) => g.lists.map((l) => l.id)),
		["AAAAAAAAA1"],
	)
	const [sql] = db.reads.find(([sql]) => /FROM doc\.user_list/.test(sql)) ?? [""]
	assert.match(sql, /visibility = 'public'/)
	assert.match(sql, /deleted_at IS NULL/)
	assert.match(sql, /collection_metadata IS NULL/)
	assert.equal(await titleShareLists("movie", 999, null), null)
})

test("a maker without a live handle, with hidden Lists, or blocked either way is left out for that reader", async () => {
	const { titleShareLists, db } = await load()
	db.profiles.push(
		profile("ana"),
		profile("members"),
		profile("me"),
		profile("blocker"),
		profile("blocked"),
	)
	db.settings.members = { visibility: { lists: "members" } }
	db.settings.me = { visibility: { lists: "me" } }
	db.lists.push(
		list("BBBBBBBBB1", "ana", "Comfort rewatches", "comfort"),
		list("BBBBBBBBB2", "members", "Comfort rewatches", "comfort"),
		list("BBBBBBBBB3", "me", "Comfort rewatches", "comfort"),
		list("BBBBBBBBB4", "blocker", "Comfort rewatches", "comfort"),
		list("BBBBBBBBB5", "blocked", "Comfort rewatches", "comfort"),
		list("BBBBBBBBB6", "nohandle", "Comfort rewatches", "comfort"),
	)
	db.blocks.push(
		{ blocker_id: "blocker", blocked_id: "reader" },
		{ blocker_id: "reader", blocked_id: "blocked" },
	)
	const handles = async (viewer: string | null) =>
		(await titleShareLists("movie", 603, viewer))?.groups.flatMap((g) =>
			g.lists.map((l) => l.handle),
		)
	// Guests: Lists shown to everyone only; blocks can't reach a signed-out view.
	assert.deepEqual(await handles(null), ["ana", "blocker", "blocked"])
	assert.deepEqual(await handles("reader"), ["ana", "members"])
	// A member always sees their own list, whatever their Lists setting.
	assert.deepEqual(await handles("me"), ["ana", "members", "me", "blocker", "blocked"])
	// Nothing the page gets names a member's id.
	const shown = await titleShareLists("movie", 603, "reader")
	assert.equal(JSON.stringify(shown).includes("nohandle"), false)
	for (const l of shown?.groups.flatMap((g) => g.lists) ?? []) assert.equal("userId" in l, false)
})

test("lists group by the suggestion they kept, then by normalized title, most lists first", async () => {
	const { titleShareLists, db } = await load()
	db.profiles.push(...["a", "b", "c", "d", "e", "f", "g"].map(profile))
	db.lists.push(
		list("CCCCCCCCC1", "a", "The best shows", null, "show:1396"),
		list("CCCCCCCCC2", "b", "Comfort rewatches", "comfort", "show:1396"),
		list("CCCCCCCCC3", "c", "comfort rewatches!", null, "show:1396"),
		list("CCCCCCCCC4", "d", "Best shows.", null, "show:1396"),
		list("CCCCCCCCC5", "e", "Comfort Rewatches", "comfort", "show:1396"),
		// Every new list starts from a suggestion; one retitled leaves it and groups by its own words.
		list("CCCCCCCCC6", "f", "Worst shows of 2024", "comfort", "show:1396"),
		list("CCCCCCCCC7", "g", "My top 5 shows of all time", "all-time", "show:1396"),
	)
	const shown = await titleShareLists("show", 1396, null)
	assert.equal(shown?.lists, 7)
	assert.deepEqual(
		shown?.groups.map((g) => [g.label, g.lists.map((l) => l.id)]),
		[
			["Comfort rewatches", ["CCCCCCCCC2", "CCCCCCCCC3", "CCCCCCCCC5"]],
			["The best shows", ["CCCCCCCCC1", "CCCCCCCCC4"]],
			["Worst shows of 2024", ["CCCCCCCCC6"]],
			["My top 5 shows of all time", ["CCCCCCCCC7"]],
		],
	)
	// The suggestion's own words never stand for a list that left them ("My top 5 movies of all time").
	assert.equal(
		shown?.groups.some((g) => g.label === "My top 5 movies of all time"),
		false,
	)
	assert.deepEqual(
		shown?.groups[0].lists.map((l) => [l.handle, l.rank, l.avatar.color]),
		[
			["b", 1, "sky"],
			["c", 1, "sky"],
			["e", 1, "sky"],
		],
	)
})

test("the title's place in each list is its rank, 1 to 5", async () => {
	const { titleShareLists, db } = await load()
	db.profiles.push(profile("ana"))
	db.lists.push({
		...list("DDDDDDDDD1", "ana", "Comfort rewatches", "comfort"),
		items: items("movie:1", "movie:2", "movie:603", "movie:3", "movie:4"),
	})
	assert.equal((await titleShareLists("movie", 603, null))?.groups[0].lists[0].rank, 3)
})

test("the index is kept for 10 minutes, and a list write drops it with this process's pages of its titles", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 })
	const { titleShareLists, resetTitleIndex, db } = await load()
	db.profiles.push(profile("ana"))
	db.lists.push(list("EEEEEEEEE1", "ana", "Comfort rewatches", "comfort"))
	const listReads = () => db.reads.filter(([sql]) => /FROM doc\.user_list/.test(sql)).length
	await titleShareLists("movie", 603, null)
	await titleShareLists("movie", 603, null)
	assert.equal(listReads(), 1)

	// The list is made private: the next read rebuilds, and the stored pages of its titles go.
	db.lists.length = 0
	resetTitleIndex({ listId: "EEEEEEEEE1" })
	assert.equal(await titleShareLists("movie", 603, null), null)
	assert.equal(listReads(), 2)
	const [match] = db.resets
	assert.equal(match("/movie/603-the-matrix"), true)
	assert.equal(match("/movie/603"), true)
	assert.equal(match("/movie/6030-other"), false)
	assert.equal(match("/movie/1"), true)
	assert.equal(match("/show/603"), false)

	// A member's profile change (Lists hidden, a handle claimed) drops it too.
	resetTitleIndex({ userId: "ana" })
	await titleShareLists("movie", 603, null)
	assert.equal(listReads(), 3)

	// Ten minutes on, a read answers from the kept index and rebuilds behind it.
	db.lists.push(list("EEEEEEEEE2", "ana", "Comfort rewatches", "comfort"))
	t.mock.timers.setTime(1_000_000 + 10 * 60_000 + 1)
	assert.equal(await titleShareLists("movie", 603, null), null)
	await new Promise((resolve) => setImmediate(resolve))
	assert.equal(listReads(), 4)
	assert.equal((await titleShareLists("movie", 603, null))?.lists, 1)
})

test("a list made private leaves every process's title section and stored pages, even with no index kept here", async () => {
	const { titleShareLists, forgetListTitles, resetTitleIndex, db } = await load()
	db.profiles.push(profile("ana"))
	db.lists.push({
		...list("FFFFFFFFF1", "ana", "Comfort rewatches", "comfort"),
		items: items("movie:1", "movie:2", "movie:603", "show:1399", "movie:4"),
	})
	assert.ok(await titleShareLists("movie", 603, null))
	// An earlier write in this process already dropped the index, so nothing kept says which titles it held.
	resetTitleIndex({ userId: "someone-else" })
	db.lists[0].visibility = "private"
	await forgetListTitles("FFFFFFFFF1")
	db.lists.length = 0
	assert.equal(await titleShareLists("movie", 603, null), null)
	assert.equal(db.announced.length, 1)
	const [announced] = db.announced
	assert.equal(announced.shareLists, true)
	assert.deepEqual([...announced.paths].sort(), [
		"/movie/1",
		"/movie/2",
		"/movie/4",
		"/movie/603",
		"/show/1399",
	])
})

test("summary words appear only with two groups or more, in neutral words", async () => {
	const { shareListsSummary } = await load()
	const group = (label: string, n: number) => ({
		key: label,
		label,
		lists: Array.from({ length: n }, (_, i) => ({
			id: `${label}${i}`,
			handle: `m${i}`,
			title: label,
			rank: 1,
			avatar: { url: null, color: "amber" as const },
		})),
	})
	assert.equal(
		shareListsSummary("Dune", { lists: 2, groups: [group("Comfort rewatches", 2)] }),
		null,
	)
	assert.equal(
		shareListsSummary("Dune", {
			lists: 3,
			groups: [group("Comfort rewatches", 2), group("Worst movies of 2024", 1)],
		}),
		"Dune is in 3 share lists, under 2 different titles.",
	)
})

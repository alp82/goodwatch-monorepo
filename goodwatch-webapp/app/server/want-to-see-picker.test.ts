// The Want to See page's Mood menu counts over what the page's other filters leave: the name, movies or shows.
import assert from "node:assert/strict"
import { test } from "node:test"
import { titleKey } from "../utils/title-key.ts"
import { stubModules } from "./rating-onboarding.test-support.ts"

const MOVIE = titleKey("movie", 1)
const OTHER = titleKey("movie", 2)
const SHOW = titleKey("show", 3)

stubModules({
	"~/server/discover-results.server":
		"export const discoverFilterDefaults = () => ({onMyServices: false, notSeenYet: false});",
	"~/server/viewer.server": `export const getViewerContext = async (request) => ({
		viewer: request.headers.has("x-member") ? {kind: "member", userId: "a"} : {kind: "guest"},
		wishlist: new Map([[${MOVIE}, new Date(1)], [${OTHER}, new Date(2)], [${SHOW}, new Date(3)]]),
	});`,
	"~/server/want-to-see-list.server": `export const wantToSeeList = async (ctx, params) => ({
		ranked: [...ctx.wishlist.keys()].filter(key => params.get("find") !== "one" || key === ${MOVIE}),
	});`,
	"~/server/watch-next.server":
		"export const getTastePicker = async (ctx, options) => ({keys: [...ctx.wishlist.keys()], options});",
})
const { loader } = await import("../routes/api.want-to-see.picker.ts")
const ask = (query: string, headers: Record<string, string> = { "x-member": "1" }) =>
	loader({
		request: new Request(`https://goodwatch.test/api/want-to-see/picker?${query}`, { headers }),
		params: {},
		context: {},
	})
/** What the stubbed picker was asked with. */
const asked = async (query: string) =>
	(await (await ask(query)).json()) as unknown as { keys: string[]; options: unknown }
const keysOf = async (query: string) => (await asked(query)).keys

test("the counts follow the name and Movies & Shows", async () => {
	assert.deepEqual(await keysOf(""), [MOVIE, OTHER, SHOW])
	assert.deepEqual(await keysOf("type=movie"), [MOVIE, OTHER])
	assert.deepEqual(await keysOf("type=show&sort=waiting"), [SHOW])
	assert.deepEqual(await keysOf("find=one"), [MOVIE])
})

test("the picks and the services choice reach the picker", async () => {
	const { options } = await asked(
		"moods=funny&themes=war&styles=animated&taste=movie-603&services=mine",
	)
	assert.deepEqual(options, {
		moods: ["funny"],
		themes: ["war"],
		styles: ["animated"],
		taste: ["movie-603"],
		onMyServices: true,
	})
})

test("only members have a list", async () => {
	assert.equal((await ask("", {})).status, 401)
})

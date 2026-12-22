// A member's own list in the browser's query cache: it is theirs alone, no title is skipped after one was taken off,
// and any write makes it load again when it is next opened.
import assert from "node:assert/strict"
import { test } from "node:test"
import { Window } from "happy-dom"
import "../../server/title-filter/test-alias.ts"
import { stubModules } from "../../server/rating-onboarding.test-support.ts"

const browser = new Window({ url: "https://goodwatch.app/watch/want-to-see" })
for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "localStorage"])
	Object.defineProperty(globalThis, key, {
		configurable: true,
		writable: true,
		value: (browser as unknown as Record<string, unknown>)[key],
	})
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const signedIn = { id: "ana" }
Object.assign(globalThis, { signedIn })
stubModules({
	"~/utils/auth": "export const useUser = () => ({ user: { id: globalThis.signedIn.id } })",
	"~/routes/api.user-settings.set": "export const useSetUserSettings = () => ({ mutate() {} })",
	"~/utils/locale": 'export default () => ({ locale: { language: "en" } })',
	"~/utils/guest-progress": "export const useGuestInteractions = () => []",
})
const { act, createElement } = await import("react")
const { createRoot } = await import("react-dom/client")
const { QueryClientProvider } = await import("@tanstack/react-query")
const { clearLoaderCache } = await import("../../navigation/instant-navigation.ts")
const { createQueryClient } = await import("../../utils/query-client.ts")
const { titleKey } = await import("../../utils/title-key.ts")
const { useDiscoverBrowse } = await import("./useDiscoverBrowse.ts")

type Hook = ReturnType<typeof useDiscoverBrowse>
const movies = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => titleKey("movie", from + i))
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)))

/** One browser: the server keeps a list per member, and the page can be opened, left and scrolled. */
function open(t: { after: (end: () => void) => void }, lists: Record<string, number[]>) {
	const asked: string[] = []
	globalThis.fetch = (async (url: string) => {
		const params = new URL(url, "https://goodwatch.app").searchParams
		asked.push(params.get("from") ?? "none")
		const list = lists[signedIn.id]
		const from = Number(params.get("from"))
		return Response.json({
			keys: list.slice(from, from + 40),
			cards: [],
			total: list.length,
			page: Number(params.get("page")),
			pageSize: 40,
		})
	}) as typeof fetch
	const client = createQueryClient()
	t.after(() => client.clear())
	let hook!: Hook
	const Page = () => {
		hook = useDiscoverBrowse({
			query: "list=want",
			forYou: false,
			member: true,
			guest: null,
			initial: null,
			onList: (key) => lists[signedIn.id].includes(key),
		})
		return null
	}
	let root = createRoot(document.createElement("div"))
	return {
		asked,
		keys: () => hook.data?.pages.flatMap((page) => page.keys) ?? [],
		visit: async () => {
			await act(async () =>
				root.render(createElement(QueryClientProvider, { client }, createElement(Page))),
			)
			await settle()
		},
		/** What the page shows before any answer arrives. */
		firstSight: async () => {
			await act(async () =>
				root.render(createElement(QueryClientProvider, { client }, createElement(Page))),
			)
			return hook.data?.pages.flatMap((page) => page.keys) ?? []
		},
		leave: async () => {
			await act(async () => root.unmount())
			root = createRoot(document.createElement("div"))
		},
		more: async () => {
			await act(async () => void (await hook.fetchNextPage()))
			await settle()
		},
	}
}

test("the next member in the same browser never sees the list of the one before", async (t) => {
	signedIn.id = "ana"
	const page = open(t, { ana: movies(1, 3), bo: movies(50, 51) })
	await page.visit()
	assert.deepEqual(page.keys(), movies(1, 3))
	await page.leave()
	signedIn.id = "bo"
	assert.deepEqual(
		(await page.firstSight()).filter((key) => movies(1, 3).includes(key)),
		[],
	)
	await settle()
	assert.deepEqual(page.keys(), movies(50, 51))
	await page.leave()
})

test("taking titles off while reading skips none, and the list loads again when it is next opened", async (t) => {
	signedIn.id = "ana"
	const lists = { ana: movies(1, 100) }
	const page = open(t, lists)
	await page.visit()
	lists.ana = lists.ana.filter((key) => !movies(2, 4).includes(key))
	clearLoaderCache()
	await page.more()
	assert.deepEqual(page.asked, ["0", "37"])
	assert.deepEqual(page.keys(), movies(1, 77 + 3))
	await page.leave()
	await page.visit()
	assert.deepEqual(page.keys(), lists.ana.slice(0, 80), "the titles taken off are gone")
	await page.leave()
})

test("without a write in between, opening it again asks for nothing", async (t) => {
	signedIn.id = "ana"
	const page = open(t, { ana: movies(1, 100) })
	await page.visit()
	await page.more()
	await page.leave()
	await page.visit()
	assert.deepEqual(page.asked, ["0", "40"])
	await page.leave()
})

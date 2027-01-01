import assert from "node:assert/strict"
import { test } from "node:test"
import { act, createElement, useLayoutEffect } from "react"
import { createRoot } from "react-dom/client"
import type { Roll } from "../../../domain/start-roll/roll.ts"
import type { RollState } from "./useRoll.ts"
import "../test-dom.ts"

const { useRoll } = await import("./useRoll.ts")
const { readRollLocation } = await import("./roll-return.ts")

const keep = "movies.mood-cozy"
const roll = (genre: string, mood = "cozy"): Roll => {
	const id = `movies.mood-${mood}.genre-${genre}`
	return {
		id,
		media: "movie",
		label: id,
		tags: [
			{ kind: "mood", key: mood, name: mood, hue: null, description: null },
			{ kind: "genre", key: genre, name: genre, hue: null, description: null },
		],
		hue: "#fb923c",
		href: `/${id}`,
		titles: [
			{
				tmdb_id: 1,
				media_type: "movie",
				title: "A film",
				href: "/movie/1-a-film",
				poster_path: "",
				release_year: 2000,
				score: 80,
			},
		],
	}
}

test("a shared roll restores its lock, rolls within it, and clears it on unlock", async (t) => {
	const shared = roll("comedy")
	const next = roll("family")
	next.titles[0].poster_path = "/next.jpg"
	let warmed = 0
	const imageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "Image")
	Object.defineProperty(globalThis, "Image", {
		configurable: true,
		value: class {
			constructor() {
				warmed++
			}
		},
	})
	t.after(() => {
		if (imageDescriptor) Object.defineProperty(globalThis, "Image", imageDescriptor)
		else Reflect.deleteProperty(globalThis, "Image")
	})
	const ordinaryDeal = ["action", "drama", "crime", "mystery", "western"].map((genre) =>
		roll(genre, "dark"),
	)
	const params = new URLSearchParams({ utm_source: "test", roll: shared.id, keep })
	window.history.replaceState({ idx: 4 }, "", `/?${params}#posters`)
	const rollRequests: string[] = []
	const lockedDeals: URLSearchParams[] = []
	t.mock.method(globalThis, "fetch", async (input: string) => {
		const url = new URL(input, window.location.origin)
		if (url.pathname === "/api/start/roll") {
			const asked = url.searchParams.get("id")
			if (asked) rollRequests.push(asked)
			return Response.json({ roll: asked === shared.id ? shared : null })
		}
		assert.equal(url.pathname, "/api/start/rolls")
		assert.equal(url.searchParams.get("keep"), keep)
		lockedDeals.push(url.searchParams)
		return Response.json({ rolls: [next] })
	})

	const container = document.createElement("div")
	const root = createRoot(container)
	let state!: RollState
	function Start() {
		state = useRoll(ordinaryDeal, null, { shared: true })
		return createElement("div")
	}
	try {
		await act(async () => root.render(createElement(Start)))
		assert.deepEqual(rollRequests, [shared.id])
		assert.equal(state.roll?.id, shared.id)
		assert.equal(state.kept?.keep, keep)
		assert.equal(lockedDeals[0].get("exclude")?.split(",").at(-1), shared.id)
		assert.deepEqual(readRollLocation(window.location.search), { id: shared.id, keep })
		assert.equal(warmed, 0)

		await act(async () => window.dispatchEvent(new window.Event("pointerdown")))
		assert.equal(warmed, 1)

		await act(async () => state.next())
		assert.equal(state.roll?.id, next.id)
		assert.deepEqual(readRollLocation(window.location.search), { id: next.id, keep })
		assert.equal(window.history.state.idx, 4)

		await act(async () => state.toggleKeep(next.tags[0]))
		assert.deepEqual(readRollLocation(window.location.search), { id: next.id, keep: null })
		assert.equal(new URL(window.location.href).searchParams.get("utm_source"), "test")
		assert.equal(window.location.hash, "#posters")
	} finally {
		await act(async () => root.unmount())
	}
})

test("a lock must name a tag of the requested roll and the same media kind", () => {
	assert.equal(readRollLocation("?roll=invalid&keep=movies.mood-cozy"), null)
	for (const held of ["shows.mood-cozy", "movies.mood-unsettling"])
		assert.deepEqual(readRollLocation(`?roll=movies.mood-cozy.genre-comedy&keep=${held}`), {
			id: "movies.mood-cozy.genre-comedy",
			keep: null,
		})
})

test("a dice press before the mount effect advances exactly once, then Back restores it", async () => {
	window.history.replaceState({ idx: 5 }, "", "/")
	const deal = ["comedy", "family", "drama", "crime", "mystery", "western"].map((genre) =>
		roll(genre),
	)
	let state!: RollState
	function Start({ press }: { press: boolean }) {
		state = useRoll(deal)
		useLayoutEffect(() => {
			if (press) state.next()
		}, [press])
		return null
	}
	for (const press of [true, false]) {
		const root = createRoot(document.createElement("div"))
		try {
			await act(async () => root.render(createElement(Start, { press })))
			assert.equal(state.roll?.id, deal[1].id)
			assert.equal(state.turn, press ? 1 : 0)
			assert.equal(window.history.state.idx, 5)
		} finally {
			await act(async () => root.unmount())
		}
	}
})

test("a guest waiting for a deal stays busy until a later manual choice replaces the press", async (t) => {
	window.history.replaceState({}, "", "/")
	window.localStorage.clear()
	const deal = ["comedy", "family", "drama", "crime", "mystery", "western"].map((genre) =>
		roll(genre),
	)
	let resolve!: (response: Response) => void
	const promise = new Promise<Response>((done) => {
		resolve = done
	})
	t.mock.method(globalThis, "fetch", () => promise)
	const root = createRoot(document.createElement("div"))
	let state!: RollState
	function Start() {
		state = useRoll(deal, null, { shared: true })
		return null
	}
	try {
		await act(async () => root.render(createElement(Start)))
		await act(async () => state.next())
		assert.equal(state.busy, true)
		await act(async () => state.show(deal[2]))
		assert.equal(state.busy, false)
		await act(async () => resolve(Response.json({ rolls: deal.slice(1) })))
		assert.equal(state.roll?.id, deal[2].id)
		assert.equal(state.turn, 1)
	} finally {
		await act(async () => root.unmount())
	}
})

import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { withHint } = await import("./watch-links.ts")

const hint = {
	service: {
		id: 1899,
		ids: [384, 1899],
		name: "HBO Max",
		logo: "/h",
		site: "https://www.hbomax.com",
	},
	type: "flatrate" as const,
	from: Date.parse("2026-12-25"),
}
const link = (id: number, name: string, owned = false) => ({
	id,
	name,
	logoPath: "/x",
	url: "https://example.com/title",
	type: "flatrate" as const,
	owned,
	order: 1,
})
const media = {
	streaming_hint: hint,
	streaming_services: [{ tmdb_id: 1825, name: "HBO Max Amazon Channel " }],
} as unknown as Parameters<typeof withHint>[1]
const names = (links: ReturnType<typeof withHint>) => links.map((l) => l.name)

test("a hint leads when it is the member's service, and else comes after the offers", () => {
	const netflix = link(8, "Netflix", true)
	const mine = withHint([netflix], media, [8, 384])
	assert.deepEqual(names(mine), ["HBO Max", "Netflix"])
	assert.equal(mine[0].owned, true)
	assert.deepEqual(names(withHint([netflix], media, [8])), ["Netflix", "HBO Max"])
})

test("beside a hint the service's Amazon channel keeps its full name", () => {
	assert.deepEqual(names(withHint([link(1825, "HBO Max")], media, [])), [
		"HBO Max Amazon Channel",
		"HBO Max",
	])
})

test("without a hint the offers stay as they are", () => {
	const links = [link(1825, "HBO Max")]
	assert.equal(withHint(links, { ...media, streaming_hint: undefined }, []), links)
})

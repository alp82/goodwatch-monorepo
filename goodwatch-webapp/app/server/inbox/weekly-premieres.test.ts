import assert from "node:assert/strict"
import { test } from "node:test"
import "../title-filter/test-alias.ts"
import type { WeeklyPremiere } from "../../domain/weekly-email.ts"

const { arrivalId, toldPremieres } = await import("./weekly-premieres.ts")

test("a told premiere is kept by title and read back under its line's id", async () => {
	const calls: [string, unknown[]][] = []
	const store = toldPremieres(
		async (sql, args) => {
			calls.push([sql, args])
			return [{ title_key: 2_000_000_224_377, service_ids: [1899] }]
		},
		async (sql, args) => calls.push([sql, args]),
	)
	const id = arrivalId("show", 224377)
	await store.add("me", "2026-W53", [
		{ id, serviceIds: [1899] },
		{ id: arrivalId("movie", 5), serviceIds: [8, 9] },
	] as unknown as WeeklyPremiere[])
	assert.match(calls[0][0], /VALUES \(\?, \?, \?, \?\), \(\?, \?, \?, \?\) ON CONFLICT/)
	assert.deepEqual(calls[0][1], [
		...["me", 2_000_000_224_377, "2026-W53", [1899]],
		...["me", 1_000_000_000_005, "2026-W53", [8, 9]],
	])
	assert.deepEqual(await store.before("me", "2027-W01"), [{ id, serviceIds: [1899] }])
	assert.match(calls[1][0], /user_id = \? AND week < \?/)
})

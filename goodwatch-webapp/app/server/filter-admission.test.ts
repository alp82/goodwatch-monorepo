import { test } from "node:test"
import assert from "node:assert/strict"
import { createFilterAdmission } from "./filter-admission.server.ts"

test("hard caps and rate budget hold even with automatic mode off", () => {
	let now = 0
	const guard = createFilterAdmission(() => now)
	const releases = Array.from({ length: 4 }, () => guard.enter()!)
	assert.equal(guard.enter(), null)
	releases.forEach((r) => {
		r()
		r()
	})
	assert.equal(guard.state().active, 0)
	now = 1000
	assert.ok(guard.enter())
})
test("two bad windows enter protection; rejected demand prevents recovery; missing windows are not healthy", () => {
	let now = 0
	const guard = createFilterAdmission(() => now)
	for (let minute = 0; minute < 3; minute++) {
		for (let n = 0; n < 200; n++) guard.enter()?.()
		now += 60_000
		guard.enter()?.()
	}
	assert.equal(guard.state().protected, true)
	assert.equal(guard.state().cap, 1)
	for (let minute = 0; minute < 12; minute++) {
		for (let n = 0; n < 200; n++) guard.enter()?.()
		now += 60_000
		guard.enter()?.()
	}
	assert.equal(guard.state().protected, true)
	now += 900_000
	guard.enter()?.()
	assert.equal(guard.state().protected, true)
})

test("healthy telemetry recovers gradually after hold, while kill switch preserves hard caps", () => {
	let now = 0
	const guard = createFilterAdmission(() => now)
	for (let minute = 0; minute < 3; minute++) {
		for (let n = 0; n < 200; n++) guard.enter()?.()
		now += 60_000
		guard.enter()?.()
	}
	assert.equal(guard.state().protected, true)
	for (let minute = 0; minute < 14; minute++) {
		now += 60_000
		guard.lag(0)
		guard.enter()?.()
	}
	assert.equal(guard.state().protected, false)
	process.env.FILTER_PRESSURE_MODE = "off"
	try {
		now += 1000
		const releases = Array.from({ length: 4 }, () => guard.enter())
		assert.equal(guard.enter(), null)
		releases.forEach((r) => r?.())
	} finally {
		delete process.env.FILTER_PRESSURE_MODE
	}
})

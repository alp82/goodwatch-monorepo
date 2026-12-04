// The scene's numbers as the stage's custom properties (placement.ts), and the sheets that read them.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { START_ROOM, START_ROOM_PHONE } from "../room/scene.ts"
import { sceneStyle, sceneVars } from "./placement.ts"

const sheet = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

test("each painting hands the sheets its shape, the sofa's middle and the middle of its backrest", () => {
	assert.deepEqual(sceneVars(START_ROOM), { hw: 0.66667, fcx: 0.5, sbx: 0.5, sby: 0.59 })
	assert.deepEqual(sceneVars(START_ROOM_PHONE), { hw: 1.5, fcx: 0.4903, sbx: 0.4903, sby: 0.575 })
	const style = sceneStyle(START_ROOM, START_ROOM_PHONE)
	assert.equal(style["--start-landscape-hw"], "0.66667")
	assert.equal(style["--start-phone-hw"], "1.5")
	assert.equal(style["--start-phone-sby"], "0.575")
	assert.equal(Object.keys(style).length, 8)
})

test("the backrest's middle is on the sofa: under the window, over the seat, near the sofa's middle across", () => {
	for (const scene of [START_ROOM, START_ROOM_PHONE]) {
		assert.ok(Math.abs(scene.sofaBack.x - scene.fcx) < 0.05)
		assert.ok(scene.sofaBack.y > 0.5 && scene.sofaBack.y < 0.65)
	}
})

test("the sheets read every scene number for both paintings, and nothing else of the scene", () => {
	const start = sheet("../start.css")
	const roll = sheet("../roll/roll.css")
	for (const key of Object.keys(sceneVars(START_ROOM))) {
		assert.ok(start.includes(`--start-${key}: var(--start-landscape-${key});`), `landscape ${key}`)
		assert.ok(start.includes(`--start-${key}: var(--start-phone-${key});`), `phone ${key}`)
		assert.ok(`${start}${roll}`.includes(`var(--start-${key})`), `${key} is used`)
	}
	const named = new Set(
		[...`${start}${roll}`.matchAll(/--start-(?:landscape|phone)-([a-z]+)/g)].map(([, key]) => key),
	)
	assert.deepEqual([...named].sort(), Object.keys(sceneVars(START_ROOM)).sort())
})

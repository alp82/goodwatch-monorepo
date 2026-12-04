// The taste sheet (taste.css) against the components that use it: no rule for a class nothing renders, no class
// without a rule, no animation without its keyframes, and nothing left of a look that did not ship.
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const DIR = new URL(".", import.meta.url)
const sheet = readFileSync(new URL("taste.css", DIR), "utf8")
const rules = sheet.replace(/\/\*[\s\S]*?\*\//g, "")
const code = readdirSync(DIR)
	.filter(
		(file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && !/\.test-support\./.test(file),
	)
	.map((file) => readFileSync(new URL(file, DIR), "utf8"))
	.join("\n")

const all = (text: string, pattern: RegExp) =>
	new Set([...text.matchAll(pattern)].map((match) => match[1]))
const styled = all(rules, /\.(taste(?:-[a-z0-9]+)*)/g)
const rendered = all(code, /(?<![a-z0-9/_.-])(taste(?:-[a-z0-9]+)*)(?![a-z0-9_/.-])/g)
const keyframes = all(rules, /@keyframes\s+([a-z-]+)/g)
/** Ids and the like: names the components use that are not classes. */
const NOT_CLASSES = new Set(["taste-recommended", "taste-tray-recommended"])

test("every class the sheet styles is rendered by a component", () => {
	assert.deepEqual(
		[...styled].filter((name) => !rendered.has(name)),
		[],
	)
})

test("every taste class a component renders has a rule", () => {
	assert.deepEqual(
		[...rendered].filter(
			(name) => !styled.has(name) && !keyframes.has(name) && !NOT_CLASSES.has(name),
		),
		[],
	)
})

test("every animation has its keyframes here, and every keyframes rule is used", () => {
	const animated = all(rules, /animation:\s*([a-z-]+)/g)
	animated.delete("none")
	assert.deepEqual(
		[...animated].filter((name) => !keyframes.has(name)),
		[],
	)
	assert.deepEqual(
		[...keyframes].filter((name) => !animated.has(name)),
		[],
	)
})

test("every data attribute the sheet reads is set by a component", () => {
	const read = all(rules, /\[(data-start-[a-z-]+)/g)
	const set = all(code, /(data-start-[a-z-]+)/g)
	for (const [, name] of code.matchAll(/dataset\.start([A-Z][A-Za-z]*)/g))
		set.add(
			`data-start-${name.replace(/[A-Z]/g, (letter, at) => (at ? "-" : "") + letter.toLowerCase())}`,
		)
	// The door is the page's (the stage renders it after the results).
	set.add("data-start-dock-door")
	assert.deepEqual(
		[...read].filter((name) => !set.has(name)),
		[],
	)
})

test("the sheet stands on its own: nothing of the old start page's or another page's classes", () => {
	assert.doesNotMatch(rules, /\.start-|\.fy-|\.sb-|\.spotlight|\.loved-/)
	// The paging pills are the roll's; only their surface inside the taste's own boxes is set here.
	assert.deepEqual([...all(rules, /\.(roll-[a-z-]+)/g)], ["roll-pill"])
})

test("motion honors reduced motion, and no match percentage is styled", () => {
	assert.ok((sheet.match(/prefers-reduced-motion: reduce/g) ?? []).length >= 4)
	assert.doesNotMatch(rules, /match|percent/)
})

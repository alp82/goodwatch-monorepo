// Render the actual image and head descriptors: a mismatch would fetch a second, unused LCP image.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync, statSync } from "node:fs"
import { test } from "node:test"
import { NOT_UPRIGHT_PHONE, UPRIGHT_PHONE } from "../../../utils/upright-phone.ts"
import { WIDE_FROM, WIDE_PICTURE_SHARE, pictureSizes } from "../stage/placement.ts"

type Preload = {
	media: string
	imageSrcSet: string
	imageSizes: string
	type: string
	as: string
	href?: string
	crossOrigin?: string
	fetchpriority: string
}
const { rooms: rendered, cover } = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/start/room/room-resources.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	)
		.split("__ROOM_RESOURCES__")
		.at(-1) ?? "",
) as {
	rooms: Record<string, { html: string; preloads: Preload[] }>
	cover: { text: string; interactive: number }
}

test("shelf covers show hover details without a link or a tap target", () => {
	assert.match(cover.text, /A film/)
	assert.equal(cover.interactive, 0)
})

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1]

test("head preloads match the picture's AVIF candidates, widths, orientation and request mode", () => {
	for (const [host, { html, preloads }] of Object.entries(rendered)) {
		const sources = [...html.matchAll(/<source type="image\/avif"[^>]+>/g)].map(([tag]) => tag)
		const images = [...html.matchAll(/<img[^>]+>/g)].map(([tag]) => tag)
		assert.equal(preloads.length, 2)
		assert.equal(sources.length, 2)
		assert.deepEqual(
			preloads.map((p) => p.media),
			[NOT_UPRIGHT_PHONE, UPRIGHT_PHONE],
		)
		for (const [i, preload] of preloads.entries()) {
			assert.equal(preload.imageSrcSet, attr(sources[i], "srcSet"))
			assert.equal(preload.imageSizes, attr(sources[i], "sizes"))
			assert.equal(preload.imageSizes, attr(images[i], "sizes"))
			assert.equal(
				preload.href,
				undefined,
				"no fixed fallback preload to race responsive selection",
			)
			assert.equal(preload.type, "image/avif", "only the preferred format preloads")
			assert.equal(preload.as, "image")
			assert.equal(preload.fetchpriority, "high")
			assert.equal(attr(images[i], "fetchpriority"), "high")
			assert.equal(attr(images[i], "elementtiming"), "hero")
			assert.equal(preload.crossOrigin, host === "static" ? "anonymous" : undefined)
			assert.equal(attr(images[i], "crossorigin"), preload.crossOrigin)
			assert.equal(preload.imageSrcSet.includes("https://static.example.com/"), host === "static")
		}
		assert.match(preloads[0].imageSrcSet, /800\.avif 800w, .*1280\.avif 1280w, .*1536\.avif 1536w$/)
		assert.match(preloads[1].imageSrcSet, /phone-768\.avif 768w, .*phone\.avif 1024w$/)
		assert.match(attr(images[1], "srcSet") ?? "", /phone-768\.webp 768w, .*phone\.webp 1024w$/)
		assert.match(
			attr(images[0], "srcSet") ?? "",
			/800\.webp 800w, .*1280\.webp 1280w, .*1536\.webp 1536w$/,
		)
	}
})

test("responsive sizes follow the stage: the screen's width while stacked, at most the wide stage's share of it", () => {
	const sheet = readFileSync(new URL("../roll/roll.css", import.meta.url), "utf8")
	for (const { preloads } of Object.values(rendered))
		for (const preload of preloads) assert.equal(preload.imageSizes, pictureSizes())
	assert.equal(pictureSizes(), "(min-width: 1024px) 92vw, 100vw")
	// The sheet draws the painting as wide as the stage while stacked, and caps it at the same share from the same
	// width on.
	assert.match(sheet, /--roll-iw: 100cqw;/)
	assert.ok(sheet.includes(`@media (min-width: ${WIDE_FROM}px)`))
	const caps = [
		...sheet.matchAll(/--roll-ih: min\([^;]*calc\((\d+)cqw \* var\(--start-hw\)\)\s*\);/g),
	].map(([, share]) => Number(share))
	assert.ok(caps.length >= 2, "a member's and a guest's wide stage")
	for (const share of caps) assert.equal(share, WIDE_PICTURE_SHARE * 100)
	// The file a window asks for: the smallest candidate that covers the drawn width.
	const needed = (width: number, dpr: number) =>
		(width >= WIDE_FROM ? width * WIDE_PICTURE_SHARE : width) * dpr
	for (const [width, dpr, expected] of [
		[800, 1, 800],
		[1024, 1, 1280],
		[1365, 1, 1280],
		[1365, 2, 1536],
		[1920, 1, 1536],
	])
		assert.equal(
			[800, 1280, 1536].find((candidate) => candidate >= needed(width, dpr)) ?? 1536,
			expected,
		)
})

test("the largest landscape AVIF stays below 110 KB and smaller candidates save transfer bytes", () => {
	let previous = 0
	for (const width of [800, 1280, 1536]) {
		const bytes = statSync(
			new URL(`../../../img/start-room/start-room-${width}.avif`, import.meta.url),
		).size
		assert.ok(bytes > previous && bytes < 110_000)
		previous = bytes
	}
})

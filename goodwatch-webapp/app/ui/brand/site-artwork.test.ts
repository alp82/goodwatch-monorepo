import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const { shared, standalone, exported } = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/brand/site-artwork.test-support.tsx",
		],
		{ encoding: "utf8" },
	).split("__ARTWORK__")[1],
) as { shared: string; standalone: string; exported: string }

test("each shell defines its artwork once and resolves every reference within that shell", () => {
	const ids = [...shared.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
	assert.equal(new Set(ids).size, ids.length)
	const shells = shared.split(/(?=<svg width="0")/).filter(Boolean)
	assert.equal(shells.length, 2)
	for (const shell of shells) {
		const uses = [...shell.matchAll(/<use href="#([^"]+)"/g)].map(([, id]) => id)
		assert.equal(uses.length, 3)
		assert.equal(uses[0], uses[1])
		for (const id of uses) assert.ok(shell.includes(`id="${id}"`))
		assert.equal(shell.match(/m 188\.93136/g)?.length, 1)
		assert.match(shell, /role="img" aria-label="GoodWatch"/)
		assert.match(shell, /<use [^>]+fill="currentColor"/)
		assert.match(shell, /<button aria-label="Movies"><svg viewBox="0 0 24 24" aria-hidden="true"/)
	}
})

test("standalone artwork retains its own paths, viewBox and paint without a shell", () => {
	assert.doesNotMatch(standalone, /<use/)
	assert.equal(standalone.match(/m 188\.93136/g)?.length, 2)
	assert.match(standalone, /viewBox="0 0 179.84172 189.15848"/)
	assert.match(standalone, /fill="currentColor"/)
})

test("the Satori export embeds the emblem geometry", () => {
	assert.match(exported, /data:image\/svg\+xml/)
	assert.match(exported, /188\.93136,184\.69553/)
	assert.match(exported, /454\.39,509\.36/)
})

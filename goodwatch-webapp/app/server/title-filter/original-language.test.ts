import assert from "node:assert/strict"
import { test } from "node:test"
import { originalLanguageRows } from "./original-language.ts"

test("original language accepts any requested code, ignoring case and excluding unknown rows", () => {
	const match = originalLanguageRows(
		{ codes: ["EN", "it", "ko"], indexes: Uint16Array.of(1, 65535, 0, 2) },
		new Set(["en", "ko"]),
	)
	assert.deepEqual([0, 1, 2, 3].filter(match), [2, 3])
})

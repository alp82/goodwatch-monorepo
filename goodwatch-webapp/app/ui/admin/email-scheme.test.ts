import assert from "node:assert/strict"
import { test } from "node:test"
import { withScheme } from "./email-scheme.ts"

const html = `<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme: dark){
.gw-card{background:#111!important}
}</style><p>A light dark comedy</p>`

test("Dark applies the email's dark rules whatever the viewer's own setting", () => {
	const dark = withScheme(html, "dark")
	assert.match(dark, /@media all\{\n\.gw-card/)
	assert.doesNotMatch(dark, /prefers-color-scheme/)
	assert.match(dark, /content="dark"/)
	assert.match(dark, /:root\{color-scheme:dark;supported-color-schemes:dark\}/)
})

test("Light never applies them, and the words of the email stay as they are", () => {
	const light = withScheme(html, "light")
	assert.match(light, /@media not all\{\n\.gw-card/)
	assert.doesNotMatch(light, /content="light dark"/)
	assert.match(light, /color-scheme:light;/)
	assert.match(light, /<p>A light dark comedy<\/p>/)
})

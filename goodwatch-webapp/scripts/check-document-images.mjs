// Run against saved SSR documents (curl with an ordinary browser UA).
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

assert.ok(process.argv.length > 2, "Pass one or more SSR HTML files")
for (const path of process.argv.slice(2)) {
	const html = readFileSync(path, "utf8")
	assert.ok(html.includes("window.__remixContext = "), `Missing Remix document in ${path}`)
	// Attribute values, srcset candidates, CSS urls, JSON-LD and serialized loader values.
	const bare = html.match(
		/(?:["'\s=(]|&quot;|&#34;)\/(?:[A-Za-z0-9]{20,32})\.(?:jpg|jpeg|png|webp)\b/i,
	)
	assert.ok(!bare, `Root-relative image in ${path}: ${bare?.[0]}`)
}

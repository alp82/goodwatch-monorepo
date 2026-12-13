import assert from "node:assert/strict"
import { test } from "node:test"
import { withoutAddresses } from "./privacy.ts"

test("admin data removes addresses from session fields, nested metadata and quoted HTML, keeping handles and CSS", () => {
	const address = ["test+local", "example.invalid"].join("@")
	const data = {
		email: address,
		metadata: { name: address },
		html: `@media all { }<p>@ana: ${address}</p>`,
	}
	const safe = withoutAddresses(data)
	assert.ok(!JSON.stringify(safe).includes(address))
	assert.match(safe.html, /^@media all \{ \}<p>@ana: /)
	assert.equal(data.email, address)
})

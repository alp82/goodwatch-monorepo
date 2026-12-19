import { test } from "node:test"
import assert from "node:assert/strict"
import { parseFilterTarget } from "./filter-query.server.ts"

test("route semantics normalize once, retain transport and ignore arbitrary unknown strings", () => {
	const result = parseFilterTarget(
		"/shows/top?utm_source=x&with=genre:drama,genre:comedy,genre:drama&page=01&_data=routes%2Fx",
	)!
	assert.equal(result.target, "/shows/top?_data=routes%2Fx&with=genre%3Acomedy%2Cgenre%3Adrama")
	assert.equal(parseFilterTarget(result.target)!.target, result.target)
	assert.equal(result.redirect, true)
	assert.equal(result.location, "/shows/top?with=genre%3Acomedy%2Cgenre%3Adrama")
	assert.equal(parseFilterTarget("/movie/a?x=1"), null)
})
test("real UI windows and fine dials survive", () => {
	for (const url of [
		"/movies/top?page=50",
		"/all/moods/cozy?at=899&fine=heart:62,tone:41&tone=3",
		"/person/example?group=score&expand=unrated",
	])
		assert.equal(parseFilterTarget(url)!.filtered, true)
})
test("malformed, conflicting, oversize and deep queries fail before work", () => {
	for (const q of [
		"page=51",
		"at=900",
		"page=-1",
		"page=2&page=3",
		"_data=a&%5fdata=b",
		"x=%ZZ",
		"with=genre:drama&without=genre:drama",
		`x=${"a".repeat(2049)}`,
	])
		assert.throws(() => parseFilterTarget("/movies/top?" + q))
})

test("Remix can fetch a canonical sort, offset, or both without another redirect", () => {
	const path = "/movies/moods/funny"
	for (const search of ["sort=top", "at=10", "at=10&sort=newest"]) {
		const location = path + "?" + search
		const request = location + "&_data=routes%2F%24type.%24"
		assert.equal(parseFilterTarget(request)!.redirect, false)
		assert.equal(parseFilterTarget(request)!.location, location)
		assert.equal(parseFilterTarget(location)!.target, location)
	}
})

test("the streaming services page takes its own sorts, a service's titles don't", () => {
	assert.equal(
		parseFilterTarget("/movies/streaming/us?sort=name")?.target,
		"/movies/streaming/us?sort=name",
	)
	for (const target of ["/movies/streaming/us?sort=top", "/movies/streaming/us/netflix?sort=name"])
		assert.throws(() => parseFilterTarget(target))
})

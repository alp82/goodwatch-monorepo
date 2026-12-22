import "../tracking-loader.test-support.ts"
import assert from "node:assert/strict"
import { afterEach, it } from "node:test"
import { ImportDb } from "./import-db.test-support.ts"

const { setImportDbForTest } = await import("./store.server.ts")
const { findByTitleAndYear } = await import("./title-year-lookup.server.ts")

afterEach(() => setImportDbForTest())

const catalog = (...titles: [id: number, title: string, year: number][]) => {
	const db = new ImportDb()
	db.catalog = titles.map(([tmdb_id, title, release_year]) => ({
		tmdb_id,
		imdb_id: null,
		title,
		release_year,
	}))
	setImportDbForTest(db)
	return db
}

it("takes only the exact title, ignoring case, from the titles that contain its words", async () => {
	catalog([1, "Heat", 1995], [2, "Dead Heat", 1995], [3, "Heat", 1986])
	const match = await findByTitleAndYear("movie", [
		{ title: " heat ", year: 1995 },
		{ title: "Dead", year: 1995 },
	])
	assert.equal(match({ title: " heat ", year: 1995 })?.tmdb_id, 1)
	assert.equal(match({ title: "Dead", year: 1995 }), null)
})

it("finds a title that has no word", async () => {
	catalog([1, "$", 1971], [2, "…", 1971])
	const match = await findByTitleAndYear("movie", [{ title: "$", year: 1971 }])
	assert.equal(match({ title: "$", year: 1971 })?.tmdb_id, 1)
})

it("leaves a name that several titles of the year share without a match", async () => {
	catalog([1, "Butterfly", 2018], [2, "butterfly", 2018])
	const match = await findByTitleAndYear("movie", [{ title: "Butterfly", year: 2018 }])
	assert.equal(match({ title: "Butterfly", year: 2018 }), null)
})

it("counts a title once when two queries return it", async () => {
	const fillers = Array.from({ length: 49 }, (_, i) => ({ title: `Filler ${i}`, year: 2020 }))
	const db = catalog([1, "Screened Out", 2020])
	const match = await findByTitleAndYear("movie", [
		{ title: "Screened Out", year: 2020 },
		...fillers,
		{ title: "Out", year: 2020 },
	])
	assert.equal(db.catalogQueries.length, 2)
	assert.equal(match({ title: "Screened Out", year: 2020 })?.tmdb_id, 1)
})

it("asks for nothing when no title needs a match", async () => {
	const db = catalog([1, "Heat", 1995])
	await findByTitleAndYear("movie", [])
	assert.equal(db.catalogQueries.length, 0)
})

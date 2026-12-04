// A roll's label from Browse's name for the blend (labels.ts).
import assert from "node:assert/strict"
import { test } from "node:test"

const { decadeInFront, joinTwoTropes, rollLabel, shortDecade, tidyWording } =
	await import("./labels.ts")

test("wording fixes", () => {
	assert.equal(tidyWording("Tense movies about future"), "Tense movies about the future")
	assert.equal(tidyWording("Sad movies about true stories"), "Sad movies based on true stories")
	assert.equal(tidyWording("Funny shows about showbiz"), "Funny shows about show business")
	assert.equal(tidyWording("Movies set after the end"), "Movies set after the end of the world")
	assert.equal(
		tidyWording("Movies set after the end of the world"),
		"Movies set after the end of the world",
	)
	assert.equal(
		tidyWording("Animated movies with true companions"),
		"Animated movies with a found family",
	)
	assert.equal(tidyWording("History movies from the 1960s"), "Historical movies from the 1960s")
	assert.equal(tidyWording("Dark history movies"), "Dark historical movies")
	assert.equal(tidyWording("Cozy comedies"), "Cozy comedies")
})

test("two tropes are said as one phrase, in either order", () => {
	const says = ["with a red herring", "with an unreliable narrator"]
	assert.equal(
		joinTwoTropes("Movies with a red herring with an unreliable narrator", says),
		"Movies with a red herring and an unreliable narrator",
	)
	assert.equal(
		joinTwoTropes("Movies with an unreliable narrator with a red herring", says),
		"Movies with an unreliable narrator and a red herring",
	)
	// A phrase that doesn't start with "with" can't be joined this way.
	assert.equal(
		joinTwoTropes("Movies set in a haunted house with a final girl", [
			"set in a haunted house",
			"with a final girl",
		]),
		"Movies set in a haunted house with a final girl",
	)
	assert.equal(
		joinTwoTropes("Movies with a red herring", ["with a red herring"]),
		"Movies with a red herring",
	)
})

test("a decade behind a trope's phrase goes in front", () => {
	assert.equal(shortDecade("1970s"), "70s")
	assert.equal(shortDecade("2010s"), "2010s")
	assert.equal(
		decadeInFront("Movies where someone misses the point from the 1970s", "1970s"),
		"70s movies where someone misses the point",
	)
	assert.equal(
		decadeInFront("Japanese movies with a final girl from the 2000s", "2000s", true),
		"2000s Japanese movies with a final girl",
	)
	assert.equal(decadeInFront("Cozy comedies", "1990s"), "Cozy comedies")
})

test("the whole label: join, then wording, then the decade (only beside a trope)", () => {
	assert.equal(
		rollLabel("Movies with true companions with an anti-hero", {
			tropeSays: ["with true companions", "with an anti-hero"],
		}),
		"Movies with a found family and an anti-hero",
	)
	assert.equal(
		rollLabel("Horror movies with a final girl from the 1980s", {
			tropeSays: ["with a final girl"],
			decade: "1980s",
		}),
		"80s horror movies with a final girl",
	)
	assert.equal(
		rollLabel("Japanese movies with a final girl from the 1980s", {
			tropeSays: ["with a final girl"],
			decade: "1980s",
			demonym: "Japanese",
		}),
		"80s Japanese movies with a final girl",
	)
	// Without a trope Browse's own order stands.
	assert.equal(
		rollLabel("Cozy comedies from the 1990s", { decade: "1990s" }),
		"Cozy comedies from the 1990s",
	)
	assert.equal(rollLabel("Dark comedies"), "Dark comedies")
})

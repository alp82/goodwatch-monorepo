import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { isSensitiveTrope, mayLead } = await import("./sensitive.ts")
const { TROPES } = await import("./catalog.ts")

const trope = (id: string, label: string, line = "") => ({ id, label, line })

test("suicide, sexual violence, child abuse, slurs and gore never lead", () => {
	for (const t of [
		trope("DrivenToSuicide", "Driven to Suicide"),
		trope("AteHisGun", "Ate His Gun"),
		trope("SelfHarm", "Self-Harm"),
		trope("RapeAsDrama", "Rape as Drama"),
		trope("PrisonRape", "Prison Rape"),
		trope("BrotherSisterIncest", "Brother–Sister Incest"),
		trope("AbusiveParents", "Abusive Parents"),
		trope("WouldHurtAChild", "Would Hurt a Child"),
		trope("MistakenForPedophile", "Mistaken for a Pedophile"),
		trope("NWordPrivileges", "N-Word Privileges"),
		trope("FantasticSlurs", "Fantastic Slurs"),
		trope("EyeScream", "Eye Scream"),
		trope("Fingore", "Fingore"),
		trope("Gorn", "Gorn"),
		trope("BloodierAndGorier", "Bloodier and Gorier"),
		trope("OffWithHisHead", "Off with His Head!"),
		trope("Plain", "Plain", "They see no way out but to end their own life."),
	])
		assert.equal(isSensitiveTrope(t), true, t.id)
})

test("names that say who somebody is, and words that only sound like it, aren't held back", () => {
	for (const t of [
		trope("BlackDudeDiesFirst", "Black Dude Dies First"),
		trope("GayBestFriend", "Gay Best Friend"),
		trope("DirtyCommunists", "Dirty Communists"),
		trope("JewishMother", "Jewish Mother"),
		trope("ActionGirl", "Action Girl"),
		trope("LoopholeAbuse", "Loophole Abuse"),
		trope("CameraAbuse", "Camera Abuse"),
		trope("SceneryGorn", "Scenery Gorn"),
		trope(
			"MyGreatestFailure",
			"My Greatest Failure",
			"One mistake they spend their life making up for.",
		),
		trope("ColonelKilgore", "Colonel Kilgore"),
		trope("CategoryTraitor", "Category Traitor"),
		trope("Grapes", "Grapes of Wrath"),
		trope("PimpedOutDress", "Pimped-Out Dress"),
	])
		assert.equal(isSensitiveTrope(t), false, t.id)
})

test("a covered name doesn't lead either", () => {
	assert.equal(mayLead(trope("RichBitch", "Rich Bitch")), false)
	assert.equal(mayLead(trope("BigBad", "Big Bad")), true)
})

test("no hand-written trope is held back", () => {
	assert.deepEqual(TROPES.filter(isSensitiveTrope), [])
})

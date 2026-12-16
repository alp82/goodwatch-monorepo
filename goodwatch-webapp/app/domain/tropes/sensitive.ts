// Tropes that never lead: no spotlight, no group's lead, no rail of best-known tropes. They are about suicide or
// self-harm, sexual violence, child abuse, slurs, or gore. Search and the full lists have them. A name that says who
// somebody is (a faith, an origin, an orientation) isn't held back. The only place that says so; pure.
import { isCrudeTrope } from "./crude.ts"

/** Read from the trope's page name, its name and our one-liner. */
const ABOUT = new RegExp(
	[
		// Suicide and self-harm.
		"suicid",
		"seppuku",
		"self[- ]?harm",
		"self[- ]?mutilat",
		"\\b(?:ends?|ending|takes?|taking) (?:his|her|their) (?:own )?li(?:fe|ves)",
		"kills? (?:him|her|them)sel",
		"ate his gun",
		// Sexual violence.
		"\\brap(?:e|ed|es|ist|ists|ing)\\b",
		"sexual(?:ly)? (?:assault|abus|violen|harass|predat|boundary)",
		"molest",
		"incest\\b",
		"incest-",
		"twincest",
		"bestiality",
		"necrophil",
		"\\bgrop(?:e|es|ed|ing)\\b",
		// Child abuse.
		"abusive",
		"\\babus(?:e|ed|er|ers|es|ing)\\b",
		"pa?edo(?:phil|bear)",
		"lolicon",
		"shotacon",
		"jail ?bait",
		"statutory",
		"preying on kids",
		"child (?:porn|brid)",
		"(?:hurts?|harms?|hurting|harming) (?:a |the )?(?:child|kid)",
		// Slurs.
		"\\bslurs?\\b",
		"n-word",
		// Gore.
		"\\bgor(?:e|y|n|ier)\\b",
		"fingore",
		"eye scream",
		"impal(?:e|ed|ement|ing)\\b",
		"disembowel",
		"eviscerat",
		"dismember",
		"mutilat",
		"flay",
		"entrails",
		"decapitat",
		"behead",
		"off with (?:his|her) head",
		"severed",
		"\\bgibs\\b",
		"gruesome",
		"cruel and unusual death",
		"bleeding eyes",
		"torture porn",
	].join("|"),
	"i",
)

/** The words name one of those, the trope is about something else. */
const FINE: ReadonlySet<string> = new Set([
	"LoopholeAbuse",
	"CameraAbuse",
	"SensoryAbuse",
	"SceneryGorn",
	"DecapitatedArmy",
	"DecapitationStrike",
	"GruesomeGoat",
	"GruesomeGrandparent",
	"FinancialAbuse",
	"MuseAbuse",
	"SmartJerkAndNiceMoron",
	"DrunkOnMilk",
	"PlayingDrunk",
])

interface Named {
	id: string
	label: string
	line: string
}

/** A page name as words: "EyeScream" is "Eye Scream". */
const words = (id: string) => id.replace(/([a-z0-9])(?=[A-Z])/g, "$1 ")

export const isSensitiveTrope = (t: Named): boolean =>
	!FINE.has(t.id) && ABOUT.test(`${words(t.id)} ${t.label} ${t.line}`)

/** Whether a trope may lead a spotlight, a group or a rail: not a sensitive one, and not one whose name is covered. */
export const mayLead = (t: Named): boolean => !isCrudeTrope(t.id) && !isSensitiveTrope(t)

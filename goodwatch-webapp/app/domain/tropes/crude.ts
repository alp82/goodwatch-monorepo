// Which tropes have a crude name: a swear word, a slur or a crude term. This list is the only place that says so; the
// page covers these names wherever it shows them (ui/tropes/TropeName.tsx). Pure: browser and server.

/** Their TV Tropes page names (`https://tvtropes.org/pmwiki/pmwiki.php/Main/<id>`). */
export const CRUDE_TROPES: readonly string[] = `
	ADickInName AcademicAlphaBitch AccidentalPornomancer AlphaBitch AnalProbing AnuscapePlan ArmyOfThievesAndWhores
	AsianHookerStereotype AssPull AssholeVictim AttentionWhore BackstabbingTheAlphaBitch BallsGag BallsOfSteel
	BeAWhoreToGetYourMan Beergasm BetaBitch BigBreastPride BigPrickBigProblems BitchAlert BitchInSheepsClothing
	BitchSlap BlackIsBiggerInBed BlackJezebelStereotype BlondeRepublicanSexKitten BoobBasedGag BoobsAndButtPose
	BrassBalls BrosBeforeHoes ButterFace CallingYourOrgasms ComedicLolicon CoppingAFeel CorruptingPornography
	CrotchGlanceSexCheck CrotchGrabSexCheck DesignStudentsOrgasm DublinSkanger EroticAsphyxiation EskimoLand
	EthicalSlut EvilCripple FagHag FakeBoobs FatBitch FetishFuelFuture FlirtatiousSmackOnTheAss ForcedOrgasm
	FormerFriendOfAlphaBitch FunbagAirbag GagPenis Gasshole GeniusCripple GentileJewChaser GirlOnGirlIsHot GreedyJew
	GypsyCurse HalfBreedDiscrimination HappyEndingMassage HookersAndBlow HornySailors HotGypsyWoman HuskyRusskie
	IBangedYourMom IHaveBoobsYouMustObey InnocentBetaBitch InscrutableOriental JailBaitWait JailbaitMistake
	JailbaitTaboo JewishAmericanPrincess JizzedInMyPants KinkyRolePlaying KinkySpanking LOL69 LiteralAssKissing
	LovableAlphaBitch MadonnaWhoreComplex MagicalNegro Mammy ManipulativeBitch MasturbationMeansSexualFrustration
	MightyWhiteyAndMellowYellow MistakenForMasturbating Multiboobage MyGirlIsASlut MyGirlIsNotASlut
	MySensorsIndicateYouWantToTapThat NeedAHandOrAHandjob Orgasmatron OrgasmicCombat OrgasmicallyDelicious
	PainToTheAss PantyFighter PantyShot PimpingTheOffspring PissTakeRap PlasticBitch PornNames PornWithPlot
	RagingStiffie RevengePornBlackmail RichBitch RubberOrifice ScrewYourself SecondLawMyAss SexIsEvilAndIAmHorny
	ShiksaGoddess ShotInTheAss Sideboob SlutShaming SonOfAWhore SuperDickery SuperSexOrgans SuperSexualStamina
	TeenyWeenie TestesTest TheGruntingOrgasm TheImmodestOrgasm TheModestOrgasm ThePornomancer TheSavageIndian
	ThisIsForEmphasisBitch TorpedoTits TripleNipple Twincest Underboobs UsurpingTheAlphaBitch VaginaDentata
	VulvalFlora WallBangHer WhoMurderedTheAsshole YouNeedToGetLaid
`
	.trim()
	.split(/\s+/)

/** Other names the same tropes go by on TV Tropes: redirects and variants that have the crude word. */
const ALIASES = `
	ArseholeVictim BigFuckingGun DaughterOfAWhore EntitledBitch KickTheSonOfABitch LovablephaBitch MagicNegro
	UngratefulBitch VirginWhoreComplex
`
	.trim()
	.split(/\s+/)

/** "TheRichBitch", "rich-bitch" and "Rich Bitch!" are the same name. */
const keyOf = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "")
		.replace(/^the/, "")

const KEYS = new Set([...CRUDE_TROPES, ...ALIASES].map(keyOf))
const isCrudeName = (name: string) => {
	const key = keyOf(name)
	return KEYS.has(key) || KEYS.has(key.replace(/s$/, "")) || KEYS.has(key.replace(/es$/, ""))
}

const TV_TROPES_PAGE =
	/^https?:\/\/(?:www\.)?tvtropes\.org\/pmwiki\/(?:pmwiki\.php\/)?([^/?#]+)\/([^/?#]+)/i

/**
 * Whether a trope's name is crude. Takes whatever names the trope: its TV Tropes address, its page name
 * (`RichBitch`), our address segment (`rich-bitch`), a `label:` identity, or the name as people say it. Any case.
 */
export function isCrudeTrope(of: string): boolean {
	const page = TV_TROPES_PAGE.exec(of)
	if (!page) return isCrudeName(of.replace(/^label:/, ""))
	// `Main/RichBitch` is the trope; `RichBitch/Film` is a page of its examples; `Film/RichBitch` is something else.
	return isCrudeName(page[1].toLowerCase() === "main" ? page[2] : page[1])
}

/** A trope's name for a label a screen reader says, where the name can't be covered. */
export const spokenTrope = (of: string, label: string) =>
	isCrudeTrope(of) ? "a trope with a covered name" : label

/** The words of a page name as a text writes them: "Rich Bitch", "Sheep's", "Son-of-a". */
const inText = (id: string) =>
	id
		.replace(/^The(?=[A-Z])/, "")
		.replace(/([a-z0-9])(?=[A-Z])|([A-Z])(?=[A-Z][a-z])|([A-Za-z])(?=[0-9])/g, "$1$2$3 ")
		.split(" ")
		.map((word) => word.replace(/s$/i, "['’]?s"))
		.join("[^a-z0-9]{0,3}")

let names: RegExp | null = null
/** Every crude name, longest first, so "Lovable Alpha Bitch" isn't found as "Alpha Bitch". Built on first use. */
const crudeNames = () =>
	(names ??= new RegExp(
		`(^|[^a-z0-9])(?:${[...CRUDE_TROPES, ...ALIASES]
			.sort((a, b) => b.length - a.length)
			.map(inText)
			.join("|")})(?:e?s)?(?![a-z0-9])`,
		"gi",
	))

/** A quick look before the search: almost no text has one, and building the search takes a while. */
const mayName = (text: string) => {
	const key = keyOf(text)
	for (const name of KEYS) if (key.includes(name)) return true
	return false
}

/** Where a text says crude trope names, as character ranges. For texts that are about tropes: some names are words. */
export const crudeRanges = (text: string): [number, number][] =>
	mayName(text)
		? [...text.matchAll(crudeNames())].map((m) => [m.index + m[1].length, m.index + m[0].length])
		: []

/** A text without its crude trope names, for labels and tooltips, where a name can't be covered. */
export const withoutCrudeNames = (text: string) =>
	mayName(text) ? text.replace(crudeNames(), "$1a covered name") : text

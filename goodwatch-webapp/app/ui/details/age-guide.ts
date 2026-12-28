import type { MovieResult, ShowResult } from "~/server/types/details-types"
import { GUIDE } from "./fingerprint/viewing-guide"

type Media = MovieResult | ShowResult

/** Use the same certification for the title bar, the guide and the questions. */
export function certification(media: Media, country: string) {
	const ratings = media.details.age_certifications ?? []
	for (const cc of [country, "US"]) {
		const prefix = cc + "_"
		const cert = ratings
			.find((r) => r.startsWith(prefix) && r.length > prefix.length)
			?.slice(prefix.length)
		if (cert) return { cc, cert }
	}
	return { cc: "US", cert: undefined }
}

// Word codes follow the title snapshot's WORD_AGES. The same letter can mean
// different things by country (e.g. A in India and Mexico).
const adult = new Set([
	"US_R",
	"PR_R",
	"NZ_R",
	"CA_R",
	"CA_A",
	"IN_A",
	"IN_S",
	"PH_X",
	"ZA_XX",
	"HK_III",
	"MX_C",
	"MX_D",
	"BG_X",
	"VN_C",
	"AR_C",
	"ES_X",
	"HU_X",
	"LT_S",
	"KR_RESTRICTEDSCREENING",
])
const teen = new Set(["AU_M", "IN_UA", "IN_U/A", "HK_II", "HK_IIA", "MX_B", "BG_C"])
const allAges = new Set([
	"AL",
	"ALL",
	"TP",
	"U",
	"T",
	"AA",
	"L",
	"G",
	"ATP",
	"SU",
	"EA",
	"TE",
	"TV-Y",
	"TV-G",
])
const localAllAges = new Set([
	"AU_P",
	"AU_C",
	"CA_C",
	"ZA_A",
	"HK_I",
	"MX_A",
	"BG_A",
	"BG_B",
	"VN_P",
	"ES_A",
	"ES_AI",
	"ES_APTA",
	"HU_KN",
	"LT_V",
	"FI_S",
	"SE_BTL",
	"GR_K",
	"PT_PÚBLICOS",
])

const olderTeens = new Set(["HK_IIB", "BG_D", "NZ_M"])
const normalized = (cert: string) => cert.toUpperCase().replace(/\s/g, "")
export function middleRating(cert: string) {
	return ["PG", "PG-13", "TV-PG", "TV-14", "12A", "12", "6"].includes(normalized(cert))
}

export function audience({ cc, cert }: ReturnType<typeof certification>) {
	const code = cert && normalized(cert)
	if (!code) return null
	const key = cc + "_" + code
	if (adult.has(key) || code === "TV-MA") return "Adults"
	if (olderTeens.has(key)) return "older"
	if (teen.has(key)) return "Teens"
	if (allAges.has(code) || localAllAges.has(key)) return GUIDE.kids
	if (code === "PG" || code === "TV-PG" || key === "VN_K") return "guidance"
	const age = code.match(
		/^(?:(?:PG|TV|TV-Y|NC|FSK|MA|AV|R|X|C|B|K|M|U\/A|UA|A|T|N|P|L|S)-?)?(\d{1,2})(?:\+|A|FV)?$/,
	)?.[1]
	if (age == null) return null
	const n = Number(age)
	return n >= 17
		? "Adults"
		: n === 16
			? "older"
			: n >= 12
				? "Teens"
				: n > 0
					? "guidance"
					: GUIDE.kids
}

export function excludesFamily(group: ReturnType<typeof audience>) {
	return group === "Adults" || group === "Teens" || group === "older"
}

/** Correct existing audience tags in place. Never add a Good for card or an occasion. */
export function withRatedGuide(media: Media, country: string): Media {
	const fp = media.fingerprint
	if (!fp) return media
	const group = audience(certification(media, country))
	const socialSuitability: typeof fp.socialSuitability = []
	for (const entry of fp.socialSuitability) {
		const { name } = entry
		if (name === GUIDE.familyNight && (!group || excludesFamily(group))) continue
		if (name !== "Adults" && name !== "Teens" && name !== GUIDE.kids) {
			socialSuitability.push(entry)
			continue
		}
		if (!group || group === "guidance" || group === "older") continue
		const label = group === "Teens" && name === "Adults" ? "Adults" : group
		if (!socialSuitability.some((item) => item.name === label))
			socialSuitability.push({ name: label })
	}
	return { ...media, fingerprint: { ...fp, socialSuitability } }
}

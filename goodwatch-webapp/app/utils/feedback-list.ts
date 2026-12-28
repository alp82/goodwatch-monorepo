// AreaFlow sends list reports as plain bugs. Keep the validation shared with
// the endpoint, including reports from older clients using the two-line format.
export const titleProblems = new Set([
	"a-title-to-rate-is-wrong-for-me",
	"a-title-is-on-the-wrong-island",
	"a-title-shouldn-t-be-here",
	"a-post-is-about-another-title",
	"wrong-year",
	"a-title-isn-t-similar",
	"a-title-is-for-a-different-audience",
	"it-s-not-on-a-service-listed-here",
	"a-service-has-it-but-it-s-missing",
	"a-link-opens-the-wrong-page",
	"wrong-streaming-service-on-a-title",
	"a-score-looks-wrong",
	"wrong-poster",
	"wrong-genre",
	"a-title-doesn-t-fit-the-filters",
	"a-title-doesn-t-belong-here",
	"a-title-is-missing",
	"a-title-is-ranked-too-high-or-low",
	"wrong-year-or-poster-on-a-title",
	"a-title-shows-that-wasn-t-added",
	"a-score-shows-wrong",
	"a-title-isn-t-on-this-service",
	"a-service-is-missing-a-title",
	"a-pick-doesn-t-fit-its-row",
	"wrong-next-episode-or-air-date",
	"wrong-streaming-service",
	"a-title-i-added-is-missing",
	"wrong-runtime",
	"a-pick-doesn-t-fit-my-taste",
	"i-ve-seen-it-already",
	"it-s-not-on-my-services",
	"it-s-not-on-that-service",
	"a-title-i-expected-is-missing",
])
export function listPrompt(problem: string, path: string) {
	if (!titleProblems.has(problem)) return null
	const kind = /^(?:\/watch)?\/shows(?:\/|$)/.test(path)
		? "show"
		: /^(?:\/watch)?\/movies(?:\/|$)/.test(path)
			? "movie"
			: "title"
	return `Which ${kind}? ${problem === "wrong-year" ? "What year should it show?" : "What should change?"}`
}
export function missingListNote(message: string) {
	const match = /^Page part: [^\r\n]+\r?\nProblem: [^\r\n]+ \(([\w-]+)\)$/.exec(message.trim())
	return !!match && titleProblems.has(match[1])
}

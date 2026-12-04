// PROTOTYPE (start page, round 1) - throwaway, never merge. The kit, for the variants (browser-safe: no server code).
// See README.md beside this file.
export * from "./types"
export { useSparks, distinctTitles, type UseSparks } from "./useSparks"
export { useSparkResults, type UseSparkResults } from "./useSparkResults"
export { EndlessSentinel } from "./EndlessSentinel"
export { SparkPoster, SPARK_POSTER_SIZES } from "./SparkPoster"
export { DiscoverLink } from "./DiscoverLink"
export { useProtoState, type ProtoState } from "./proto-state"
export { useMemberData } from "./useMemberData"
// Round 3
export { useTagChoices, type UseTagChoices } from "./useTagChoices"
export {
	useQuiz,
	QuizCard,
	QuizTapThree,
	QuizPicks,
	quizCard,
	type Quiz,
	type QuizInput,
	type QuizPicks as QuizPicksState,
} from "./quiz"
// Round 4
export { TagPicker, type TagPickerProps } from "./TagPicker"
export {
	useTagPicker,
	choicesOfTab,
	pickerUrl,
	PICKER_TAB_NAME,
	type UseTagPicker,
	type PickerTab,
} from "./useTagPicker"
export {
	useRecs,
	fetchRecs,
	recsUrl,
	matchFor,
	useMatches,
	MatchBadge,
	LovePoster,
	type RecsInput,
	type UseRecs,
	type UseMatches,
	type MatchAt,
} from "./recs"
export { DEMO_TASTES } from "./demo-tastes"
// Round 7: the taste read (always two or three diverse traits). README.md, "Round 7".
export {
	readTaste,
	rankFor,
	traitsOf,
	strengthOf,
	allTraitsOf,
	has as hasTrait,
	NO_TASTE,
	type TasteTrait,
	type TasteRead,
	type TastePart,
	type TasteFact,
	type TasteFacts,
	type TasteRanked,
} from "./taste-read"
export {
	useTasteRead,
	ensureTasteFacts,
	tasteFactsKnown,
	useTasteFactsVersion,
	TASTE_FACTS,
	type UseTasteRead,
} from "./useTasteRead"

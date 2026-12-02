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

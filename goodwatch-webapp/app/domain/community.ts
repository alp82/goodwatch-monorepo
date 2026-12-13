export const BLOCKS_PER_DAY = 50
export const FOLLOW_GATE_SCORES = 10
export const FOLLOW_LIMIT = 1000
export const FOLLOW_WINDOWS = [
	{ limit: 30, seconds: 3600 },
	{ limit: 100, seconds: 86400 },
]
export const PAIR_WINDOWS = [{ limit: 5, seconds: 86400 }]
export type FollowState = "none" | "followsYou" | "following" | "friends"
export function followStateOf(youFollow: boolean, followsYou: boolean): FollowState {
	return youFollow ? (followsYou ? "friends" : "following") : followsYou ? "followsYou" : "none"
}
export type GateMissing = "handle" | "email" | "scores"
export type GateFailure = { ok: false; missing: GateMissing[]; scored: number }

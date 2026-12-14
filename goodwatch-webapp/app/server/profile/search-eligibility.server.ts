import { owesProfilesStrip } from "../../domain/profile.ts"

/** A profile with at least this many scores may be indexed (owner decision Q5); scores are always public (Q97). */
export const INDEX_MIN_SCORES = 20
/** Shared by /u/:handle's shell.indexable and the public member search index. */
export function publicProfileSearchable(
	scores: number,
	claimedAt: string | null,
	noticeSeen: boolean,
): boolean {
	return scores >= INDEX_MIN_SCORES && !owesProfilesStrip(claimedAt, noticeSeen)
}

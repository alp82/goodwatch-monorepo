// During schema rollout, only the new relation may be absent. Permission and transport errors must propagate.
export function missingActivityClaims(error: unknown) {
	return (
		error instanceof Error &&
		/^RelationUnknown\[Relation '(?:doc\.)?badge_activity_reaction' unknown/.test(error.message)
	)
}

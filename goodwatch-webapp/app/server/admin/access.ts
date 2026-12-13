// Who may open the admin pages (/admin/*) and see them in the account menu. The owner is the first id in the staff
// list (`FEEDBACK_STAFF_MEMBER_IDS`), never an address in code. Every admin page today is the owner's alone: anyone
// else gets a 404, checked first so nobody else learns the page exists, and the menu never names it for them.

type Env = Record<string, string | undefined>

/** The owner: the first id in the staff list. */
export function ownerId(env: Env) {
	return (
		(env.FEEDBACK_STAFF_MEMBER_IDS ?? "")
			.split(",")
			.map((id) => id.trim())
			.find(Boolean) ?? null
	)
}

export type AdminPage = "weekly-email"

/** The admin pages this member may open, for the account menu's Admin group; none for everyone but the owner. */
export function adminPages(userId: string | null | undefined, env: Env): AdminPage[] {
	return userId && userId === ownerId(env) ? ["weekly-email"] : []
}

/**
 * Whether to refuse an admin page: 404 for anyone but the owner, 403 for the owner's post from another site (pass
 * `cross` on posts), null to go ahead.
 */
export function adminRefusal(
	userId: string | null | undefined,
	env: Env,
	cross?: { origin: string | null; expected: string },
): 404 | 403 | null {
	if (!userId || userId !== ownerId(env)) return 404
	if (cross?.origin && cross.origin !== cross.expected) return 403
	return null
}

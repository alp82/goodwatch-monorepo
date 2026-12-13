import { execute } from "~/utils/crate"

export const removeFollow = (from: string, to: string) =>
	execute("DELETE FROM doc.user_follow WHERE follower_id = ? AND followee_id = ?", [from, to])

// Lists and counts are index reads. Settle them before returning to the UI.
export const refreshFollows = () => execute("REFRESH TABLE doc.user_follow", [])

export async function endFollows(a: string, b: string) {
	await Promise.all([removeFollow(a, b), removeFollow(b, a)])
	await refreshFollows()
}

export async function deleteFollows(id: string) {
	await execute("DELETE FROM doc.user_follow WHERE follower_id = ? OR followee_id = ?", [id, id])
	await refreshFollows()
}

// The owner's one-time badge notice (#810): "Badges are here. Everyone can see yours unless you change it." It waits as
// the first card on the Badges tab, and the tab carries a New mark until Got it is saved. Pure and browser-safe.

/** Whether the viewer still has the notice: the owner in their own view (not ?as=visitor) who hasn't pressed Got it. */
export function badgeNoticeDue({
	viewer,
	asVisitor,
	seen,
}: {
	viewer: "owner" | "member" | "guest"
	asVisitor: boolean
	seen: boolean
}) {
	return viewer === "owner" && !asVisitor && !seen
}

/** Got it's save, as a fetcher reports it. */
export interface NoticeSave {
	state: "idle" | "submitting" | "loading"
	data?: { ok: boolean }
}

/** Where the notice stands: open until Got it is saved; a failed save keeps it open with the error. */
export function badgeNotice(due: boolean, save: NoticeSave) {
	return {
		open: due && save.data?.ok !== true,
		busy: save.state !== "idle",
		failed: save.data?.ok === false,
	}
}

/** The Badges tab's New mark (the sky badge of something new behind a tab) while the notice is open. */
export function badgesTabNews(open: boolean): { badge: string; label: string } | undefined {
	return open ? { badge: "New", label: "New: who can see your badges" } : undefined
}

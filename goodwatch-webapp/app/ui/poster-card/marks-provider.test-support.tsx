import assert from "node:assert/strict"
import { Window } from "happy-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, useContext } from "react"
import type { User } from "@supabase/supabase-js"

const browser = new Window()
Object.assign(globalThis, {
	window: browser,
	document: browser.document,
	localStorage: browser.localStorage,
	Event: browser.Event,
	IS_REACT_ACT_ENVIRONMENT: true,
})
const { createRoot } = await import("react-dom/client")
const { AuthContext } = await import("~/utils/auth")
const { guestUserData, updateGuestInteraction } = await import("~/utils/guest-progress")
const { PosterMarksProvider, useTitleMarks } = await import("./marks")
const { TitleScorePill } = await import("./ScorePill")
const client = new QueryClient({
	defaultOptions: { queries: { staleTime: Infinity, retry: false } },
})
const host = document.createElement("div")
const root = createRoot(host)

function Mark() {
	const { score } = useTitleMarks("movie", 42)
	return <span>{score ?? "empty"}</span>
}
function Page({ user }: { user: User | null }) {
	const auth = useContext(AuthContext)
	return (
		<AuthContext.Provider value={{ ...auth, user, loading: false }}>
			<QueryClientProvider client={client}>
				<PosterMarksProvider>
					<Mark />
					<Mark />
					<TitleScorePill mediaType="movie" tmdbId={43} goodwatch={null} />
				</PosterMarksProvider>
			</QueryClientProvider>
		</AuthContext.Provider>
	)
}
try {
	await act(async () => root.render(<Page user={null} />))
	assert.equal(host.textContent, "emptyempty")
	await act(async () => {
		updateGuestInteraction("movie", 42, "score", 8)
	})
	assert.equal(host.textContent, "88")
	const member = { id: "fixture", aud: "", app_metadata: {}, user_metadata: {}, created_at: "" }
	const key = ["user-data", member.id]
	client.setQueryData(key, guestUserData([]))
	await act(async () => root.render(<Page user={member} />))
	assert.equal(host.textContent, "emptyempty")
	assert.equal(client.getQueryCache().find({ queryKey: key })?.getObserversCount(), 1)
	await act(async () => {
		const data = guestUserData([])
		data.scores["movie-42"] = { score: 9, updatedAt: new Date(), review: null }
		client.setQueryData(key, data)
		await new Promise((resolve) => setTimeout(resolve, 5))
	})
	assert.equal(host.textContent, "99")
	await act(async () => {
		const data = guestUserData([])
		data.notInterested["movie-43"] = { updatedAt: new Date() }
		client.setQueryData(key, data)
		await new Promise((resolve) => setTimeout(resolve, 5))
	})
	assert.ok(
		host.querySelector('[data-score-pill] svg[aria-label="Not interested"][aria-hidden="false"]'),
	)
} finally {
	await act(async () => root.unmount())
	client.clear()
	await browser.happyDOM.close()
}

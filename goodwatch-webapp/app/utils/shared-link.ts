// Opaque proof of the shared page. A fragment stays out of HTTP requests, logs and referrers.
async function send(data: Record<string, string>) {
	return fetch("/api/share-visit", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(data),
		keepalive: true,
	})
}
export async function sharedLink(url: string) {
	try {
		const { pathname } = new URL(url)
		const response = await send({ action: "share", path: pathname })
		if (response.ok) {
			const token = await response.text()
			if (/^[\w-]{43}$/.test(token)) return url.split("#")[0] + "#gw-share=" + token
		}
	} catch {
		/* Sharing still works if counting is unavailable. */
	}
	return url
}

let pending: Promise<void> | undefined
// Strip the proof before hydration and analytics. Link preview fetches never open a visit.
export function consumeShare() {
	const token = location.hash.match(/^#gw-share=([\w-]{43})$/)?.[1]
	if (!token) return
	const path = location.pathname
	history.replaceState(history.state, "", path + location.search)
	if (navigator.webdriver) return
	pending = send({ action: "land", path, token })
		.then((response) => {
			if (response.status === 201) sessionStorage.setItem("gw-share", path)
		})
		.catch(() => {})
}

export async function exploreShare(path: string) {
	try {
		await pending
		const from = sessionStorage.getItem("gw-share")
		if (!from || from === path || !/^\/(?:movie\/\d+-|show\/\d+-|u\/[^/]+$)/.test(path)) return
		const response = await send({ action: "explore", path })
		if (response.ok) sessionStorage.removeItem("gw-share")
	} catch {
		/* Cookies or tab storage may be disabled. */
	}
}

export const RYBBIT_SITE = "6db9c53b8b45"
export const RYBBIT_API = "https://a.alperortac.com/api"

type Properties = Record<string, unknown>

// Rybbit accepts at most 2048 characters for events and 2048 bytes for traits.
// Omit oversized fields whole so remaining properties stay valid JSON.
export function fitProperties(properties: Properties) {
	const result: Properties = {}
	const encoder = new TextEncoder()
	let remaining = 2046
	for (const [key, value] of Object.entries(properties)) {
		if (value === undefined) continue
		const size = encoder.encode(JSON.stringify({ [key]: value })).length - 1
		if (size > remaining) continue
		result[key] = value
		remaining -= size
	}
	return result
}

interface Rybbit {
	identify(id: string, traits: Properties): void
	clearUserId(): void
	event(name: string, properties: Properties): void
}

function withRybbit(call: (client: Rybbit) => void) {
	if (
		typeof window === "undefined" ||
		!["goodwatch.app", "www.goodwatch.app"].includes(window.location.hostname)
	)
		return
	const browser = window as Window & { rybbit?: Rybbit; __RYBBIT_OPTOUT__?: boolean }
	const run = () => {
		try {
			if (
				browser.rybbit &&
				!browser.__RYBBIT_OPTOUT__ &&
				browser.localStorage.getItem("disable-rybbit") !== "true"
			)
				call(browser.rybbit)
		} catch {
			/* A blocked tracker must never break navigation. */
		}
	}
	// The deferred script queues calls internally while fetching site settings.
	if (browser.rybbit) run()
	else if (document.readyState !== "complete")
		document
			.querySelector(`script[data-site-id="${RYBBIT_SITE}"]`)
			?.addEventListener("load", run, { once: true })
}

export function identifyRybbit(id: string | null, traits: Properties = {}) {
	withRybbit((client) => {
		if (id) client.identify(id, fitProperties(traits))
		else client.clearUserId()
	})
}

export function captureRybbit(name: string, properties: Properties) {
	withRybbit((client) =>
		client.event(
			name,
			fitProperties({
				user_id: properties.user_id,
				is_guest: properties.is_guest,
				is_internal: properties.is_internal,
				...properties,
			}),
		),
	)
}

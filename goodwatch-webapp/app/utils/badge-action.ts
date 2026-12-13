let profileTrope: string | null = null
export function followProfileTrope(url: URL) {
	profileTrope = url.searchParams.get("trope")
}
export function fromProfileTrope() {
	return !!profileTrope && profileTrope === new URLSearchParams(window.location.search).get("trope")
}
export function badgeAction(action: object) {
	void fetch("/api/badge-action", {
		method: "POST",
		headers: { "X-GoodWatch-Action": "1", "Content-Type": "application/json" },
		body: JSON.stringify(action),
		keepalive: true,
	}).catch(() => {})
}

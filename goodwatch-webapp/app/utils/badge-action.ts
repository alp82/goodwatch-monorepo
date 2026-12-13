export function badgeAction(action: object) {
	void fetch("/api/badge-action", {
		method: "POST",
		headers: { "X-GoodWatch-Action": "1", "Content-Type": "application/json" },
		body: JSON.stringify(action),
		keepalive: true,
	}).catch(() => {})
}

// The weekly admin document includes root session data as well as member-written quotes.
// Apply this only to JSON data going to the browser, never to the session or outgoing mail.
export function withoutAddresses<T>(data: T): T {
	return JSON.parse(
		JSON.stringify(data, (_, value) =>
			typeof value === "string" && value.includes("@")
				? value.replace(/[^\s<>"@]{1,254}@[\p{L}\d.-]+\.[\p{L}\d-]+/gu, "[redacted]")
				: value,
		),
	)
}

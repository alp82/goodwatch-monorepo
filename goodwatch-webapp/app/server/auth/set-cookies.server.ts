// remix-serve's polyfilled Headers (no v3_singleFetch) has no getSetCookie(); its raw() keeps the cookies apart.
export function setCookiesOf(headers: Headers): string[] {
	if (typeof headers.getSetCookie === "function") return headers.getSetCookie()
	const raw = (headers as Headers & { raw?: () => Record<string, string[]> }).raw?.()
	return raw?.["set-cookie"] ?? []
}

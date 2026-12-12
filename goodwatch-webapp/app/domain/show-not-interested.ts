// Browser preference shared by server-rendered Browse lists and Discover search.
const cookie = "gw_show_not_interested"

export function showsNotInterested(cookies: string | null) {
	return cookies?.split(";").some((part) => part.trim() === cookie + "=1") ?? false
}

export function saveShowNotInterested(on: boolean) {
	document.cookie = `${cookie}=${on ? 1 : 0}; Path=/; Max-Age=${on ? 31536000 : 0}; SameSite=Lax`
}

export function withNotInterested(query: string, show: boolean) {
	return show ? `${query}${query ? "&" : ""}showNotInterested=1` : query
}

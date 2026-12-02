// HARNESS: preview session - never merge.
import { redirect, type LoaderFunctionArgs } from "@remix-run/node"

export function loader({ request }: LoaderFunctionArgs) {
	if (process.env.NODE_ENV === "production" || !process.env.LOCAL_PREVIEW_USER_ID)
		throw new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } })
	const off = new URL(request.url).searchParams.has("off")
	// PROTOTYPE (start page): `?to=/path` comes back to that page of this site (the switcher's Guest | Member toggle).
	const to = new URL(request.url).searchParams.get("to") ?? ""
	return redirect(/^\/(?![/\\])/.test(to) ? to : "/", {
		headers: {
			"Cache-Control": "private, no-store",
			"Set-Cookie": `gw_preview=${off ? "" : "1"}; Path=/; HttpOnly; SameSite=Lax${off ? "; Max-Age=0" : ""}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`,
		},
	})
}

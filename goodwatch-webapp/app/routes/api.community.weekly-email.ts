// The sample Weekly email the Community Overview shows in a frame: the real template on a quiet sample week, the same
// for everyone, so browsers and the CDN keep it for an hour.
import { weeklyEmailSample } from "~/server/community/weekly-email-sample.server"

export function loader() {
	const email = weeklyEmailSample()
	if (!email) throw new Response("Not found", { status: 404 })
	return new Response(email.html, {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
			"X-Robots-Tag": "noindex",
		},
	})
}

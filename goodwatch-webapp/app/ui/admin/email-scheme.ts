// The Weekly email admin preview's Light and Dark: the email's own dark rules (server/inbox/weekly-email-html.ts sits
// them in a `prefers-color-scheme: dark` block) always or never apply, so the preview shows the picked scheme whatever
// the viewer's system setting, the way a mail app in that scheme shows it.

export type EmailScheme = "light" | "dark"

const swap = (text: string, from: string, to: string) => text.split(from).join(to)

export function withScheme(html: string, scheme: EmailScheme) {
	const media = scheme === "dark" ? "@media all" : "@media not all"
	return swap(
		swap(
			swap(html, "@media (prefers-color-scheme: dark)", media),
			'content="light dark"',
			`content="${scheme}"`,
		),
		":light dark",
		`:${scheme}`,
	)
}

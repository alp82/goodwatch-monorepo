// Sharing a link from a labelled Share button: the phone's share sheet where there is one, else a copy of the link.

export type SharedLink = { url: string; title?: string }
type Sharer = {
	share?: (data: SharedLink) => Promise<void>
	clipboard: { writeText: (text: string) => Promise<void> }
}

/**
 * "shared" through the sheet, "closed" when the member closed it (not an error, nothing copied), "copied" without a
 * sheet, "failed" when copying failed too, so the caller can open the link instead.
 */
export async function shareOrCopy(
	link: SharedLink,
	sharer: Sharer,
): Promise<"shared" | "closed" | "copied" | "failed"> {
	if (sharer.share) {
		try {
			await sharer.share(link)
			return "shared"
		} catch {
			return "closed"
		}
	}
	try {
		await sharer.clipboard.writeText(link.url)
		return "copied"
	} catch {
		return "failed"
	}
}

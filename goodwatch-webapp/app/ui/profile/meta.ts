// The profile pages' meta: title "@handle · GoodWatch" (a tab adds its name), a description from the bio, the canonical
// address, the link-preview card (/og/u/<handle>…, or a section's own card for a shared section address), and ProfilePage
// structured data on a public Overview. No profile is in the sitemap, so none is indexed: a public profile (enough public
// scores) says noindex, follow, any other noindex, nofollow.
import type { MetaDescriptor } from "@remix-run/node"
import { type ProfilePart, type ProfileShell, canSee, seesPart } from "~/domain/profile"
import { profileLinkUrl as linkUrl } from "~/domain/profile-settings"
import { buildMeta, ogImageUrl } from "~/utils/meta"
import { PROFILE_TAB_PARTS, type ProfileTab, profileTabPath } from "./paths"

const TAB_NAMES: Record<ProfileTab, string> = {
	overview: "",
	seen: "Seen",
	scores: "Scores",
	reviews: "Reviews",
	wishlist: "Want to See",
	shows: "Shows",
	lists: "Lists",
	stats: "Stats",
	tropes: "Tropes",
	badges: "Badges",
}

export function profileMeta(
	shell: ProfileShell | undefined,
	tab: ProfileTab,
	line?: string,
	/** A section of the tab with a card of its own (/u/<handle>/stats/<view>): the page is the tab, the card the section's. */
	section?: string,
): MetaDescriptor[] {
	if (!shell)
		return [
			{ title: "Profile not found · GoodWatch" },
			{ name: "robots", content: "noindex, nofollow" },
		]
	const handle = shell.handle
	const url = `https://goodwatch.app${profileTabPath(handle, tab)}`
	const name = TAB_NAMES[tab]
	const title = name ? `${name} · @${handle} · GoodWatch` : `@${handle} · GoodWatch`
	const description = line || shell.bio || fallbackDescription(shell)
	const open =
		shell.indexable &&
		PROFILE_TAB_PARTS[tab].every((part) => canSee(shell.visibility, part, "guest"))
	const profilePage =
		open && tab === "overview"
			? [
					{
						"@context": "https://schema.org",
						"@type": "ProfilePage",
						url,
						mainEntity: {
							"@type": "Person",
							name: `@${handle}`,
							alternateName: handle,
							url,
							...(shell.avatar.url
								? {
										image: new URL(shell.avatar.url, "https://goodwatch.app").href,
									}
								: {}),
							...(shell.bio ? { description: shell.bio } : {}),
							...(shell.links.length ? { sameAs: shell.links.map(linkUrl) } : {}),
						},
					},
				]
			: []
	const meta = buildMeta({
		pageMeta: {
			title,
			description,
			url,
			image: "",
			alt: `@${handle}'s profile on GoodWatch`,
		},
		robots: open ? "noindex, follow" : "noindex, nofollow",
		structuredData: profilePage,
	}) as MetaDescriptor[]
	if (!section) return meta
	const card = ogImageUrl(`${url}/${section}`)
	return meta.map((tag) =>
		"property" in tag && tag.property === "og:image"
			? { ...tag, content: card }
			: "name" in tag && tag.name === "twitter:image"
				? { ...tag, content: card }
				: tag,
	)
}

/** "@handle on GoodWatch: 1,008 scores, taste and lists.", naming only what this visitor may see. */
function fallbackDescription(shell: ProfileShell) {
	const parts: [ProfilePart, string][] = [
		["taste", "taste"],
		["lists", "lists"],
	]
	const shown = [
		`${shell.counts.rated.toLocaleString("en-US")} scores`,
		...parts.filter(([part]) => seesPart(shell, part)).map(([, words]) => words),
	]
	if (!shown.length) return `@${shell.handle} on GoodWatch.`
	const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0]
	return `@${shell.handle} on GoodWatch: ${list}.`
}

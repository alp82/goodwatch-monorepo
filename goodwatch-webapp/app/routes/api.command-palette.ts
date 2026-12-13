import { blockedHandles } from "~/server/community/block.server"
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { getPaletteAnswer } from "~/server/command-palette.server"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { getUserIdFromRequest } from "~/utils/auth"
import type { PaletteAnswer } from "~/utils/command-palette"

// Grouped matches, plus the unchanged legacy title fields for tabs opened before this deployment.
// Page destinations remain matched in the browser.

const headers = { "Cache-Control": "private, no-store" }

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const started = performance.now()
	const q = new URL(request.url).searchParams.get("q") ?? ""
	let answer: PaletteAnswer = { titles: [], more: 0, groups: [] }
	try {
		const shared = await getPaletteAnswer(q)
		answer = shared
		if (shared.groups.some((g) => g.key === "members")) {
			// Never modify a shared answer. If the visibility check fails, omit the group.
			answer = { ...shared, groups: shared.groups.filter((g) => g.key !== "members") }
			const viewer = await getUserIdFromRequest({ request })
			const hidden = new Set(viewer ? await blockedHandles(viewer, true) : [])
			answer = {
				...shared,
				groups: shared.groups.flatMap((group) => {
					if (group.key !== "members" || !hidden.size) return [group]
					const items = group.items.filter((item) => !hidden.has(item.label.slice(1)))
					return items.length ? [{ ...group, items, total: items.length }] : []
				}),
			}
		}
	} catch (error) {
		// The palette still offers "Search for …" and the destinations without titles.
		console.error("Command palette title lookup failed:", error)
	}
	return json<PaletteAnswer>(answer, {
		headers: {
			...headers,
			"Server-Timing": `titles;dur=${(performance.now() - started).toFixed(1)}`,
		},
	})
}

export const loader = presentCatalogLoader(canonicalLoader, { live: true })

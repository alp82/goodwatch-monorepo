// Loader consumers choose a responsive TMDB size from a path. In a document that same path
// would resolve against GoodWatch. Give it a fetchable URL on the wire and restore the
// consumer's original value before hydration. Existing absolute URLs pass through unchanged.
import { TMDB_IMAGE_BASE } from "./tmdb-image.ts"

const imageField =
	/^(?:(?:poster|backdrop|profile|logo|still|file|photo)(?:s|_path|Path)?|hero|p|b|portrait|image)$/
const imageFile = /^\/[a-zA-Z0-9]{20,32}\.(?:jpg|jpeg|png|webp|svg)$/
const prefix = TMDB_IMAGE_BASE + "/"
type RecordData = Record<string, unknown>

export function documentImages(data: unknown, restore = false, field = ""): void {
	if (!data || typeof data !== "object") return
	const obj = data as RecordData
	for (const key of Object.keys(obj)) {
		const value = obj[key]
		const name = Array.isArray(data) ? field : key
		if (imageField.test(name)) {
			if (!restore && typeof value === "string" && imageFile.test(value)) {
				const size = /^(?:backdrop|still|hero$|b$)/.test(name) ? "w780" : "w185"
				obj[key] = { tmdbDocumentImage: prefix + size + value }
				continue
			}
			if (restore && value && typeof value === "object") {
				const url = (value as RecordData).tmdbDocumentImage
				if (typeof url === "string" && url.startsWith(prefix)) {
					const path = url.slice(url.indexOf("/", prefix.length))
					if (imageFile.test(path)) {
						obj[key] = path
						continue
					}
				}
			}
		}
		documentImages(value, restore, name)
	}
}

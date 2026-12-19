import { normalizePersonQuery } from "./person-query.server.ts"
import { WINDOW } from "../domain/browse/window.ts"

const browseKeys = new Set(
	"with without sort page at mine unseen year level k tone pace world mind reach yr love age m1 m2 fine peek letter group when from".split(
		" ",
	),
)
const personKeys = new Set(
	"type anime role genre decade trait minScore group order expand".split(" "),
)
const titleSorts = ["popular", "top", "newest"]
// A country's streaming services, which the browser sorts itself (ui/browse/streaming/pieces.tsx).
const streamingIndex = /^\/(?:movies|shows|all)\/streaming\/[a-z]{2}\/?$/
const streamingSorts = ["popular", "titles", "great", "new", "name"]
export const filterRoute = (path: string) =>
	/^\/(?:movies|shows|all)(?:\/|$)/.test(path) || /^\/person\/[^/]+\/?$/.test(path)

/** Before work/cache lookup. Bounds follow Top's 250 cards and Place's 25 x 36 window. */
export function parseFilterTarget(target: string) {
	const [path, raw = ""] = target.split("?", 2)
	if (!filterRoute(path)) return null
	const bad = () => {
		throw new Response("Unsupported filter query", {
			status: 400,
			headers: { "Cache-Control": "private, no-store" },
		})
	}
	if (Buffer.byteLength(raw) > 2048 || /%(?![\da-f]{2})/i.test(raw)) bad()
	const input = new URLSearchParams(raw)
	const person = path.startsWith("/person/")
	const allowed = person ? personKeys : browseKeys
	const out = new URLSearchParams()
	for (const key of new Set(input.keys())) {
		const values = input.getAll(key)
		if (values.length > 10 || new Set(values).size > 1) bad()
		if (key !== "_data" && !allowed.has(key)) continue
		let value = values[0]
		if (value.includes("\ufffd") || value.length > 1024) bad()
		if (key === "with" || key === "without") {
			const parts = [...new Set(value.split(",").filter(Boolean))].sort()
			if (parts.length > 10 || parts.some((p) => !/^[a-z]+:[a-z0-9_-]+$/.test(p))) bad()
			value = parts.join(",")
		}
		if (
			key === "year" &&
			(!/^\d{4}$/.test(value) ||
				Number(value) < 1870 ||
				Number(value) > new Date().getFullYear() + 10)
		)
			bad()
		if (
			key === "sort" &&
			!(streamingIndex.test(path) ? streamingSorts : titleSorts).includes(value)
		)
			bad()
		if (key === "level" && !["touch", "plenty", "full"].includes(value)) bad()
		if (["mine", "unseen", "peek"].includes(key) && value !== "1") bad()
		if (
			["tone", "pace", "world", "mind", "reach", "love", "age"].includes(key) &&
			!/^[1-5]$/.test(value)
		)
			bad()
		if (["m1", "m2"].includes(key) && !["touch", "plenty", "full"].includes(value)) bad()
		if (key === "yr" && !/^\d{4}$/.test(value)) bad()
		if (key === "k" && !/^[\w-]{1,64}$/.test(value)) bad()
		if (key === "fine") {
			const parts = value.split(",")
			if (
				parts.length > 10 ||
				parts.some((p) => !/^[a-z][a-z0-9]*:(?:100|\d{1,2})(?:\.\d)?$/.test(p))
			)
				bad()
			value = [...new Set(parts)].sort().join(",")
		}
		if (["page", "at"].includes(key)) {
			if (
				!/^\d+$/.test(value) ||
				Number(value) > (key === "page" ? 50 : 25 * WINDOW - 1) ||
				(key === "page" && Number(value) < 1)
			)
				bad()
			value = String(Number(value))
		}
		if (
			(key === "page" && value === "1") ||
			(key === "at" && value === "0") ||
			(key === "sort" && value === "popular")
		)
			continue
		if (value || key === "_data") out.set(key, value)
	}
	if ([...out.keys()].filter((k) => k !== "_data").length > 16) bad()
	const yes = out.get("with")?.split(",") ?? []
	if (
		out
			.get("without")
			?.split(",")
			.some((p) => yes.includes(p))
	)
		bad()
	const query = person ? normalizePersonQuery(out) : out
	if (!person) query.sort()
	const semantic = new URLSearchParams(query)
	semantic.delete("_data")
	const search = query.toString(),
		clean = semantic.toString()
	const canonical = path + (search ? "?" + search : "")
	// Remix adds _data back after the document query whenever it follows a loader redirect.
	input.delete("_data")
	return {
		redirect: query.has("_data") ? input.toString() !== clean : target !== canonical,
		path,
		query,
		filtered: !!clean,
		target: canonical,
		location: path + (clean ? "?" + clean : ""),
	}
}

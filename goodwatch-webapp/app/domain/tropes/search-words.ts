// A text as the trope search reads it. Pure: the server searches with it, the browser marks the found words with it.

export function norm(text: string): string {
	return text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/['’`´]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

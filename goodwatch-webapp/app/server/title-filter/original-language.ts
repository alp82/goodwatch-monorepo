import type { OriginalLanguages } from "../title-snapshot/languages.server"

export function originalLanguageRows(column: OriginalLanguages, languages: ReadonlySet<string>) {
	const accepted = new Set<number>()
	column.codes.forEach((code, index) => {
		if (languages.has(code.toLowerCase())) accepted.add(index)
	})
	return (row: number) => accepted.has(column.indexes[row])
}

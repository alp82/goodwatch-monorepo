import { createHash } from "node:crypto"

export function pageDirectoryHash(ids: Iterable<string>): string {
	return createHash("sha256")
		.update([...new Set(ids)].sort().join("\n"))
		.digest("hex")
}

// The list's window: at most this many titles from the
// offset, the most a tall screen fits. Shared by the loader and the grid.
export const WINDOW = 36

// Numbered category pages show twelve titles at every viewport width.
export const CATEGORY_STEP = 12

export function categoryPagePath(path: string) {
	return /^\/(?:movies|shows)\/(?:moods|genres)\/[a-z0-9-]+$/.test(path)
}

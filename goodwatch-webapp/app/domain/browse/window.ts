// The list's window: at most this many titles from the
// offset, the most a tall screen fits. Shared by the loader and the grid.
export const WINDOW = 36

// The initial grid and its crawlable page links use twelve titles per step.
// Measured grids can still move by their exact visible count with an offset.
export const CATEGORY_STEP = 12

export function categoryPagePath(path: string) {
	return /^\/(?:movies|shows)\/(?:moods|genres)\/[a-z0-9-]+$/.test(path)
}

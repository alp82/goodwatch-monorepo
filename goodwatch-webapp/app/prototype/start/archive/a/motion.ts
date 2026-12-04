// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// The wall's open and close motion: a same-document View Transition. A tile and the panel it grows into share a
// name, so the browser morphs one into the other; the tile's posters and its label are named for the moment of the
// move, so each flies to its place in the results. Without the API, or with reduced motion, the change is instant.
type Transition = { finished: Promise<void>; ready: Promise<void> }
type TransitionDocument = Document & { startViewTransition?: (update: () => void) => Transition }

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

export const canTransition = () =>
	typeof document !== "undefined" &&
	typeof (document as TransitionDocument).startViewTransition === "function" &&
	!reducedMotion()

let running = 0

/** The site's fixed chrome: named for the transition, so it stays on top of the tiles that fly under it. */
const CHROME = ["[data-site-header]", "[data-mobile-dock]", "[data-proto-switcher]"]
let chrome: HTMLElement[] = []
function nameChrome() {
	if (chrome.length) return
	CHROME.forEach((selector, i) => {
		const part = document.querySelector<HTMLElement>(selector)
		if (!part || part.style.getPropertyValue("view-transition-name")) return
		part.style.setProperty("view-transition-name", `a-chrome-${i}`)
		chrome.push(part)
	})
}
function unnameChrome() {
	for (const part of chrome) part.style.removeProperty("view-transition-name")
	chrome = []
}

/** Runs `update` (which must change the DOM before it returns) inside a view transition; resolves when it is over. */
export function viewTransition(update: () => void): Promise<void> {
	if (!canTransition()) {
		update()
		return Promise.resolve()
	}
	const root = document.documentElement
	// a.css's transition rules only count while this class is on (the site has view transitions of its own).
	root.classList.add("a-vt")
	nameChrome()
	running++
	let done = false
	const once = () => {
		// Never twice, and never zero times: an update the browser skipped still has to happen.
		if (done) return
		done = true
		update()
	}
	let transition: Transition
	try {
		transition = (document as TransitionDocument).startViewTransition?.(once) as Transition
	} catch {
		once()
		running--
		if (!running) {
			root.classList.remove("a-vt")
			unnameChrome()
		}
		return Promise.resolve()
	}
	transition.ready.catch(() => {})
	return transition.finished
		.catch(() => {})
		.then(() => {
			once()
			running--
			if (!running) {
				root.classList.remove("a-vt")
				unnameChrome()
			}
		})
}

/**
 * Names the flying parts under `root` (`data-a-fly="movie-603"`, `"label"`) for a transition; with `only`, just
 * those. Hidden parts are skipped. Returns the undo.
 */
export function nameFlying(root: Element | null | undefined, only?: ReadonlySet<string>): () => void {
	const named: HTMLElement[] = []
	if (root) {
		for (const part of root.querySelectorAll<HTMLElement>("[data-a-fly]")) {
			const id = part.dataset.aFly
			if (!id || (only && !only.has(id))) continue
			// display: none (a poster this width doesn't show).
			if (!part.offsetParent) continue
			part.style.setProperty("view-transition-name", `a-f-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`)
			named.push(part)
		}
	}
	return () => {
		for (const part of named) part.style.removeProperty("view-transition-name")
	}
}

/** The flying parts showing under `root`. */
export function flyingIds(root: Element | null | undefined): Set<string> {
	const ids = new Set<string>()
	if (root)
		for (const part of root.querySelectorAll<HTMLElement>("[data-a-fly]"))
			if (part.dataset.aFly && part.offsetParent) ids.add(part.dataset.aFly)
	return ids
}

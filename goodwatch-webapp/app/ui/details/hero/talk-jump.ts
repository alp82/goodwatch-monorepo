// From the people you follow beside the score to one review's card in Talk. The page lays out every section first (so
// Talk's reserved height is real), lands on the card, or on Talk while the member stream loads, and follows the card
// while Talk fills in. The card is marked (its hash set, which lights it up) only once the page stops: the router
// scrolls to a hash's element at once, and by then the page is already there. Landing uses the element's own scroll
// margin, the same one the router's hash scroll uses, so the two agree and the sticky bars never cover the card.
/** How long the page keeps following a card that loads or moves while Talk fills in. */
export const FOLLOW_MS = 8000
/** Movement smaller than this counts as already there. */
const SLACK = 2

export interface TalkPage {
	/** Lays out every section now, so positions below the fold are where they will stay. */
	layOutAll(): void
	/** An element by id: its top in the viewport and its scroll margin. */
	find(id: string): { top(): number; margin(): number } | null
	scrollY(): number
	scrollTo(top: number): void
	/** Calls back when Talk's content changes; returns a stop. */
	watch(cb: () => void): () => void
	/** Calls back on the reader's own wheel, touch, key or pointer input; returns a stop. */
	onInput(cb: () => void): () => void
	/** Calls back once the page has stopped scrolling; returns a stop. */
	afterScroll(cb: () => void): () => void
	later(cb: () => void, ms: number): () => void
}

/** Takes the page to a review's card in Talk and marks it there. Returns a stop. */
export function toReview(page: TalkPage, anchor: string, mark: (anchor: string) => void) {
	page.layOutAll()
	if (!page.find("talk")) return () => {}
	const land = (el: { top(): number; margin(): number }) =>
		page.scrollTo(Math.round(el.top() + page.scrollY() - el.margin()))
	let marked = false
	let stopMark = () => {}
	const markWhenStopped = () => {
		if (marked) return
		stopMark()
		stopMark = page.afterScroll(() => {
			marked = true
			mark(anchor)
		})
	}
	const card = page.find(anchor)
	land(card ?? page.find("talk")!)
	if (card) markWhenStopped()

	const stops: (() => void)[] = []
	const stop = () => {
		stopMark()
		for (const s of stops.splice(0)) s()
	}
	stops.push(
		page.watch(() => {
			const now = page.find(anchor)
			if (!now) return
			if (Math.abs(now.top() - now.margin()) > SLACK) land(now)
			markWhenStopped()
		}),
		page.onInput(stop),
		page.later(stop, FOLLOW_MS),
	)
	return stop
}

const box = (el: HTMLElement) => ({
	top: () => el.getBoundingClientRect().top,
	margin: () => Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0,
})

/** The title page in the browser; `behavior` keeps reduced motion instant. */
export function titlePage(layOutAll: () => void, behavior: () => ScrollBehavior): TalkPage {
	return {
		layOutAll,
		find: (id) => {
			const el = document.getElementById(id)
			return el ? box(el) : null
		},
		scrollY: () => window.scrollY,
		scrollTo: (top) => window.scrollTo({ top, behavior: behavior() }),
		watch: (cb) => {
			const talk = document.getElementById("talk")
			if (!talk) return () => {}
			const observer = new MutationObserver(cb)
			observer.observe(talk, { childList: true, subtree: true })
			return () => observer.disconnect()
		},
		onInput: (cb) => {
			const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const
			for (const e of events) window.addEventListener(e, cb, { passive: true, capture: true })
			return () => {
				for (const e of events) window.removeEventListener(e, cb, { capture: true })
			}
		},
		afterScroll: (cb) => {
			// A page already in place never fires scrollend; the timer covers it and browsers without the event.
			let done = false
			const once = () => {
				if (done) return
				done = true
				stop()
				cb()
			}
			const timer = window.setTimeout(once, 1200)
			window.addEventListener("scrollend", once)
			const stop = () => {
				window.clearTimeout(timer)
				window.removeEventListener("scrollend", once)
			}
			return () => {
				done = true
				stop()
			}
		},
		later: (cb, ms) => {
			const t = window.setTimeout(cb, ms)
			return () => window.clearTimeout(t)
		},
	}
}

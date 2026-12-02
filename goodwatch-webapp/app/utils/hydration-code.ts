// A page whose server HTML holds a lazy part (code of its own chunk) has the browser load that code before it
// hydrates, the way `loadShellCode` (app.tsx) does for the shell's lazy parts. A part that suspends while the page
// hydrates makes React drop server markup and draw it again (React errors 418 and 421).
//
// A route says which code its page needs with `hydrationCode` in its handle. It gets the route's loader data and
// returns the load, or null when the page has no lazy part.

/** A route handle's part: the lazy code its page's server HTML needs, given the route's loader data. */
export interface HydrationCodeHandle {
	hydrationCode?: (data: unknown) => Promise<unknown> | null
}

/** What the browser entry reads from the document: Remix's route modules and the loader data of the first page. */
export interface HydrationWindow {
	__remixRouteModules?: Record<string, { handle?: unknown } | undefined>
	__remixContext?: { state?: { loaderData?: Record<string, unknown> } }
}

/** The loads of every matched route's `hydrationCode`. A failed load is `lazy`'s to handle when it renders. */
export function loadHydrationCode(win: HydrationWindow): Promise<unknown>[] {
	const modules = win.__remixRouteModules ?? {}
	const loaderData = win.__remixContext?.state?.loaderData ?? {}
	const loads: Promise<unknown>[] = []
	for (const [id, module] of Object.entries(modules)) {
		const handle = module?.handle as HydrationCodeHandle | undefined
		const load = handle?.hydrationCode?.(loaderData[id])
		if (load) loads.push(load.catch(() => {}))
	}
	return loads
}

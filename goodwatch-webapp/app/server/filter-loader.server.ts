import { counter } from "./metrics/registry.server.ts"
import { isbot } from "isbot"
import { cacheIdentity } from "./cache-identity.server.ts"
import { parseFilterTarget } from "./filter-query.server.ts"
import { publicFilterCache } from "./filter-result.server.ts"
const requests = counter(
	"goodwatch_filter_loader_requests_total",
	"Eligible filter loader requests including cache hits and coalesced callers.",
	[],
	1,
)

/** Canonical loader data only, before presentation. Auth-cookie requests never share results.
 * These routes resolve guest context without client-supplied progress. Do not use for personalized guest APIs.
 */
export function boundedFilterLoader<A extends { request: Request }, R>(
	loader: (args: A) => Promise<R>,
) {
	return (args: A): Promise<R> => {
		const url = new URL(args.request.url)
		const target = parseFilterTarget(url.pathname + url.search)
		if (!target?.filtered) return loader(args)
		requests.inc([])
		const identity = cacheIdentity(args.request)
		const key =
			/\/top$/.test(url.pathname) && identity.cacheable && identity.audience === "anon"
				? JSON.stringify([
						"filter-loader",
						target.location,
						identity.key,
						isbot(args.request.headers.get("user-agent")),
					])
				: null
		return publicFilterCache
			.run(key, () => loader(args), args.request.signal)
			.then(
				(value) => (value instanceof Response ? (value.clone() as R) : value),
				(error) => {
					throw error instanceof Response ? error.clone() : error
				},
			)
	}
}

import { counter, gauge } from "./metrics/registry.server.ts"

const outcomes = counter(
	"goodwatch_filter_admission_total",
	"Cold filter compute admission after data-cache hits and coalescing.",
	["outcome"],
	4,
)
/** Fixed partition: two page instances, four outstanding filter requests each. No cookie/UA grants priority.
 * No waiting queue: rejected demand remains visible and slots remain owned until computation finishes, including after client disconnect.
 */
export function createFilterAdmission(now = Date.now) {
	let active = 0,
		tokens = 4,
		refill = now(),
		protectedUntil = 0,
		healthy = 0,
		bad = 0
	let windowAt = now(),
		eligible = 0,
		rejected = 0,
		lag = 0
	let ramp = 4
	let lagAt = Number.NEGATIVE_INFINITY
	function roll() {
		const at = now()
		if (at - windowAt < 60_000) return
		// Gaps cannot count as healthy windows.
		const complete = at - windowAt < 120_000
		const unhealthy = eligible >= 100 && rejected / eligible > 0.02
		bad = unhealthy ? bad + 1 : 0
		if (bad >= 2 || (lag >= 200 && rejected > 0)) {
			protectedUntil = at + 600_000
			healthy = 0
			ramp = 1
		} else if (protectedUntil) {
			healthy =
				complete && rejected === 0 && lag < 100 && at - lagAt < 2000 && active < 1 ? healthy + 1 : 0
			if (at >= protectedUntil && healthy >= 10) {
				ramp = Math.min(4, ramp + 1)
				if (ramp === 4) protectedUntil = 0
			}
		}
		windowAt = at
		eligible = rejected = 0
		lag = 0
	}
	return {
		lag(value: number) {
			lagAt = now()
			lag = Math.max(lag, value)
			if (value >= 200 && rejected > 0) {
				protectedUntil = now() + 600_000
				ramp = 1
				healthy = 0
			}
			// Fresh loop samples advance recovery even when every request is a cache hit.
			roll()
		},
		enter() {
			roll()
			eligible++
			const cap = process.env.FILTER_PRESSURE_MODE === "off" ? 4 : ramp
			const at = now()
			tokens = Math.min(cap, tokens + ((at - refill) * cap) / 1000)
			refill = at
			if (active >= cap || tokens < 1) {
				rejected++
				outcomes.inc(["rejected"])
				return null
			}
			active++
			tokens--
			outcomes.inc(["admitted"])
			let released = false
			return () => {
				if (!released) {
					released = true
					active--
				}
			}
		},
		state: () => ({
			active,
			protected: process.env.FILTER_PRESSURE_MODE !== "off" && protectedUntil > 0,
			cap: process.env.FILTER_PRESSURE_MODE === "off" ? 4 : ramp,
			rejected,
		}),
	}
}
export const filterAdmission = createFilterAdmission()
gauge(
	"goodwatch_filter_pressure",
	"Local pressure mode; aggregate max across page instances.",
	[],
	() => [{ labels: [], value: Number(filterAdmission.state().protected) }],
	1,
)
gauge(
	"goodwatch_filter_active",
	"Active uncached filter requests; aggregate sum across exactly two page instances.",
	[],
	() => [{ labels: [], value: filterAdmission.state().active }],
	1,
)

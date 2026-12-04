// Keep the real entry, rendering, every route loader, and request gate. No frozen loader payloads.
const STARTUPS = [
	"startTmdbConnectionCleanup",
	"startImportResolutionReconciler",
	"startPlexConnectionCleanup",
	"startFingerprintPopulation",
	"startHotOnSocialsWarmup",
	"startNewPagesRefresh",
	"startStatsRefresh",
]
export default function replayStartup() {
	return {
		name: "isolated-application-background-jobs",
		enforce: "pre",
		transform(source, id) {
			if (!id.replaceAll("\\", "/").endsWith("/app/entry.server.tsx")) return null
			for (const name of STARTUPS) {
				const call = `${name}()`
				if (source.split(call).length !== 2) throw new Error(`Startup changed: ${name}`)
				source = source.replace(call, "void 0 /* unrelated job disabled only in isolated replay */")
			}
			for (const name of [
				"startOverloadShedder",
				"startPageCache",
				"startBrowserGate",
				"startTitleSnapshot",
				"startLifecycle",
				"renderToPipeableStream",
			])
				if (!source.includes(`${name}(`)) throw new Error(`Real application entry missing ${name}`)
			return { code: source, map: null }
		},
	}
}

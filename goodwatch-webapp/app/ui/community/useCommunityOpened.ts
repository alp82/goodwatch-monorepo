import { useEffect, useRef } from "react"
import type { ActivityScope } from "~/domain/activity"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"

export function useCommunityOpened(
	tab: "overview" | "activity" | "leaderboards" | "find",
	scope: ActivityScope | undefined,
) {
	const { user, loading } = useUser()
	const opened = useRef(false)
	useEffect(() => {
		if (!scope || loading || opened.current) return
		opened.current = true
		captureProductEvent("community opened", { tab, scope }, user?.id ?? null)
	}, [scope, loading, user?.id, tab])
}

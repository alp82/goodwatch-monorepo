// PROTOTYPE (start page, round 1) - throwaway, never merge.
// A member's start with the lists that come later in the response (For you, Hot on socials), as MemberStart joins them
// (ui/start/member/MemberStart.tsx `useArrived`, which isn't exported).
import { useEffect, useMemo, useState } from "react"
import {
	type ArrivedLists,
	type MemberStartData,
	type MemberStartLater,
	withArrived,
} from "~/ui/start/member/member-data"

/**
 * `start` with `forYou` and `hot` filled in once their promises settle. The first render is the server's (both still
 * undefined: on their way), so the page hydrates as sent. `undefined` = on its way, `null` = couldn't be read.
 */
export function useMemberData(start: MemberStartData, later: MemberStartLater | undefined): MemberStartData {
	const [arrived, setArrived] = useState<ArrivedLists>({})
	const forYou = later?.forYou
	const hot = later?.hot
	useEffect(() => {
		let live = true
		const join = <K extends keyof ArrivedLists>(
			key: K,
			list: Promise<MemberStartData[K]> | undefined,
		) =>
			list?.then(
				(value) => {
					if (live) setArrived((now) => ({ ...now, [key]: { from: list, value } }))
				},
				() => {
					if (live) setArrived((now) => ({ ...now, [key]: { from: list, value: null } }))
				},
			)
		join("forYou", forYou)
		join("hot", hot)
		return () => {
			live = false
		}
	}, [forYou, hot])
	return useMemo(() => withArrived(start, { forYou, hot }, arrived), [start, forYou, hot, arrived])
}

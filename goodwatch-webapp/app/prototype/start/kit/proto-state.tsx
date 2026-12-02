// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The switcher's state readout: a variant says what state it is in, the switcher shows it.
import {
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"

export type ProtoState = Record<string, string | number | boolean | null | undefined>

const Context = createContext<{
	state: ProtoState
	report: (id: number, state: ProtoState | null) => void
} | null>(null)

let nextId = 0

/** Around the variant and the switcher (the route does this). */
export function ProtoStateProvider({ children }: { children: ReactNode }) {
	const [reports, setReports] = useState<Record<number, ProtoState>>({})
	const report = useCallback((id: number, state: ProtoState | null) => {
		setReports((all) => {
			if (!state) {
				if (!(id in all)) return all
				const { [id]: _gone, ...rest } = all
				return rest
			}
			const old = all[id]
			if (old && JSON.stringify(old) === JSON.stringify(state)) return all
			return { ...all, [id]: state }
		})
	}, [])
	const state = useMemo(() => Object.assign({}, ...Object.values(reports)) as ProtoState, [reports])
	const value = useMemo(() => ({ state, report }), [state, report])
	return <Context.Provider value={value}>{children}</Context.Provider>
}

/**
 * Shows these values in the switcher's readout while the calling component is mounted:
 * `useProtoState({ open: spark?.label ?? "none", shown: titles.length })`. Several components may report; their
 * values are merged. Outside the provider it does nothing.
 */
export function useProtoState(state: ProtoState): void {
	const context = useContext(Context)
	const id = useRef<number | null>(null)
	if (id.current === null) id.current = nextId++
	const report = context?.report
	const text = JSON.stringify(state)
	useEffect(() => {
		report?.(id.current as number, JSON.parse(text) as ProtoState)
	}, [report, text])
	useEffect(
		() => () => {
			report?.(id.current as number, null)
		},
		[report],
	)
}

/** What the variants reported (for the switcher). */
export const useReportedState = (): ProtoState => useContext(Context)?.state ?? {}

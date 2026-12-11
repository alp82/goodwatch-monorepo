// PROTOTYPE - throwaway. The inbox's state for one visit: which entries are read, who you follow back, and the
// settings (which kinds reach the inbox, the weekly email). In memory only; switching People starts over.
import { type ReactNode, createContext, useContext, useMemo, useState } from "react"
import { type Entry, type Kind, NEW_BEFORE, type People, counts, entriesFor } from "./data"

export type EmailFrequency = "off" | "weekly"

interface Inbox {
	people: People
	/** Entries of the kinds switched on, newest first. */
	entries: Entry[]
	isNew: (e: Entry) => boolean
	/** Unread entries that count toward the number. */
	unread: number
	open: (id: string) => void
	readAll: () => void
	on: Record<Kind, boolean>
	setOn: (kind: Kind, value: boolean) => void
	email: EmailFrequency
	setEmail: (f: EmailFrequency) => void
	followsBack: Record<string, boolean>
	setFollowBack: (handle: string, value: boolean) => void
}

const Ctx = createContext<Inbox | null>(null)

const ALL_ON: Record<Kind, boolean> = {
	follow: true,
	reaction: true,
	reply: true,
	neighbor: true,
	achievement: true,
	available: true,
}

export function InboxProvider({ people, children }: { people: People; children: ReactNode }) {
	const [read, setRead] = useState<Set<string>>(() => new Set())
	const [on, setOnState] = useState(ALL_ON)
	const [email, setEmail] = useState<EmailFrequency>("off")
	const [followsBack, setFollows] = useState<Record<string, boolean>>({})
	const value = useMemo<Inbox>(() => {
		const entries = entriesFor(people).filter((e) => on[e.kind])
		const isNew = (e: Entry) => e.ago < NEW_BEFORE && !read.has(e.id)
		return {
			people,
			entries,
			isNew,
			unread: entries.filter((e) => isNew(e) && counts(e)).length,
			open: (id) => setRead((s) => new Set(s).add(id)),
			readAll: () => setRead(new Set(entries.map((e) => e.id))),
			on,
			setOn: (kind, v) => setOnState((s) => ({ ...s, [kind]: v })),
			email,
			setEmail,
			followsBack,
			setFollowBack: (handle, v) => setFollows((s) => ({ ...s, [handle]: v })),
		}
	}, [people, read, on, email, followsBack])
	return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useInbox() {
	const inbox = useContext(Ctx)
	if (!inbox) throw new Error("useInbox outside InboxProvider")
	return inbox
}

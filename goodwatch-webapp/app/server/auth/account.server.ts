// One account read by its id, from the sign-in tables. The auth module loads on first use, so importing this stays light.
export type Account = { id: string; createdAt: Date; emailVerified?: boolean }

export async function accountById(id: string): Promise<Account | null> {
	const { getBetterAuth } = await import("~/server/auth/runtime.server")
	const { adapter } = await (await getBetterAuth()).$context
	return adapter.findOne<Account>({
		model: "user",
		where: [{ field: "id", value: id }],
		select: ["id", "createdAt", "emailVerified"],
	})
}

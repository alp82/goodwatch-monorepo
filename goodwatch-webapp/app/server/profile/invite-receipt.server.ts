import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"

type PickScore = { key: string; score: number }
type Receipt = { id: string; at: number; picks: PickScore[] }
const lifetime = 3600
function signature(secret: string, body: string) {
	return createHmac("sha256", secret)
		.update("gw-invite-v1:" + body)
		.digest("base64url")
}
// Only called for five distinct, validated selections from the public deck.
export function signInvitation(secret: string, picks: PickScore[]) {
	const body = Buffer.from(JSON.stringify({ id: randomUUID(), at: Date.now(), picks })).toString(
		"base64url",
	)
	return body + "." + signature(secret, body)
}
export function readInvitation(secret: string, token: string, now = Date.now()): Receipt | null {
	if (!secret || token.length > 1024 || !/^[-\w]+\.[-\w]{43}$/.test(token)) return null
	const [body, mac] = token.split(".")
	if (!timingSafeEqual(Buffer.from(mac), Buffer.from(signature(secret, body)))) return null
	const receipt: Receipt = JSON.parse(Buffer.from(body, "base64url").toString())
	return receipt.at <= now && now - receipt.at < lifetime * 1000 && receipt.picks.length === 5
		? receipt
		: null
}

export const invitationClaim = (id: string) => "invite:" + id
// Only the account creation hook can claim a receipt. A second signup cannot rebind it.
export async function bindInvitation(
	secret: string,
	cookie: string,
	user: string,
	storage: { claim: (key: string, user: string, ttl: number) => Promise<unknown> },
) {
	const token = cookie.match(/(?:^|;\s*)__Host-gw-invite=([^;]+)/)?.[1]
	const receipt = token && readInvitation(secret, token)
	if (receipt) await storage.claim(invitationClaim(receipt.id), user, lifetime)
}

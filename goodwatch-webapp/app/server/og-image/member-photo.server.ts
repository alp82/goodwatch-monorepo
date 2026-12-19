// Members' pictures for the cards. Uploaded and sign-in provider photos are stored as WebP, which satori can't decode:
// they are read from the store and turned into JPEG data URIs. Other pictures (a favorite's poster, a provider's own
// image URL) stay URLs, which the renderer inlines (og-image.server.tsx).
import sharp from "sharp"
import type { Face } from "~/server/community/overview"
import { readProviderAvatar } from "~/server/profile/provider-avatar.server"
import { readAvatar } from "~/server/profile/avatar.server"
import { getProfileByHandle } from "~/server/share-lists/view.server"
import { AVATAR_GRADIENTS } from "~/ui/account/AccountAvatar"
import type { OgCommunityFace } from "~/ui/og-image/CommunityCards"

/** The photo as a JPEG data URI: satori can't decode the WebP it's stored as. */
export async function photoDataUri(userId: string, provider: boolean): Promise<string | null> {
	const photo = provider ? await readProviderAvatar(userId) : await readAvatar(userId)
	if (!photo) return null
	const jpeg = await sharp(photo.data).jpeg({ quality: 85 }).toBuffer()
	return `data:image/jpeg;base64,${jpeg.toString("base64")}`
}

/**
 * A feed face as a card draws it: a stored photo (served by /api/avatar/<handle>) as a data URI, any other picture as
 * its URL, the initial's colours always. A picture that can't be read falls back to the initial.
 */
export async function cardFace(face: Face): Promise<Omit<OgCommunityFace, "initial">> {
	const gradient = AVATAR_GRADIENTS[face.avatar?.color ?? "amber"] ?? AVATAR_GRADIENTS.amber
	const colors: OgCommunityFace["colors"] = [gradient.from, gradient.to, gradient.ink]
	const url = face.avatar?.url ?? null
	if (!url?.startsWith("/api/avatar/")) return { avatar: url, colors }
	const avatar = await getProfileByHandle(face.handle)
		.then((profile) =>
			profile
				? photoDataUri(
						profile.userId,
						new URL(url, "https://goodwatch.app").searchParams.get("source") === "google",
					)
				: null,
		)
		.catch((error) => {
			console.warn("[og-image] member photo unavailable", face.handle, error)
			return null
		})
	return { avatar, colors }
}

import { inviteQuestion } from "~/domain/taste-invite"
import type { LoaderFunctionArgs } from "@remix-run/node"
import { inviteOwner, inviteTitles } from "~/server/profile/taste-invite.server"
import { Brand, Frame, AMBER } from "~/ui/og-image/parts"
import { OG_IMAGE } from "~/ui/og-image/format"
import { getRedisCluster } from "~/utils/cache"
import { tmdbImageUrl } from "~/utils/tmdb-image"

export async function loader({ request, params }: LoaderFunctionArgs) {
	const { owner, handle } = await inviteOwner(request, params.handle ?? "")
	const five = (await inviteTitles(owner)).slice(0, 5)
	const redis = getRedisCluster()
	const key = "taste-invite:v2:" + handle + ":" + five.map((t) => t.key).join(":")
	let image = await redis?.getBuffer(key).catch(() => null)
	if (!image) {
		const { renderOgCard, toDataUri } = await import("~/server/og-image/render.server")
		const posters = await Promise.all(
			five.map((t) => toDataUri(t.poster ? tmdbImageUrl(t.poster, "w342") : null)),
		)
		image = await renderOgCard(
			<Frame bg="#101827">
				<div
					style={{ display: "flex", flexDirection: "column", padding: "40px 64px", width: 1200 }}
				>
					<div
						style={{
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							fontSize: 36,
						}}
					>
						<Brand size={48} />@{handle}
					</div>
					<div style={{ display: "flex", fontSize: 80, fontWeight: 900, marginTop: 16 }}>
						{inviteQuestion}
					</div>
					<div style={{ display: "flex", gap: 14, marginTop: 16 }}>
						{posters.map((src, i) =>
							src ? (
								<img
									key={five[i].key}
									src={src}
									width={202}
									height={300}
									style={{ borderRadius: 14, objectFit: "cover" }}
									alt=""
								/>
							) : (
								<div
									key={five[i].key}
									style={{
										display: "flex",
										width: 202,
										height: 300,
										backgroundColor: "#243049",
										padding: 16,
										fontSize: 26,
										overflow: "hidden",
									}}
								>
									{five[i].title}
								</div>
							),
						)}
					</div>
					<div
						style={{ display: "flex", color: AMBER, fontSize: 40, fontWeight: 700, marginTop: 16 }}
					>
						Score five titles to find out
					</div>
				</div>
			</Frame>,
		)
		await redis?.setex(key, 3600, image).catch(() => {})
	}
	return new Response(image, {
		headers: { "Content-Type": OG_IMAGE.type, "Cache-Control": "private, no-store" },
	})
}

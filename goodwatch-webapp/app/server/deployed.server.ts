// Whether this process is a deployed production server: NODE_ENV production and the 40-character SOURCE_COMMIT that
// Coolify supplies at runtime. NODE_ENV alone is also production for a local `npm start`, and a local run against the
// production .env must never write what production adopts (snapshots, frozen recaps, exposure records).
export const isDeployed = (env: Record<string, string | undefined> = process.env) =>
	env.NODE_ENV === "production" && /^[a-f0-9]{40}$/.test(env.SOURCE_COMMIT ?? "")

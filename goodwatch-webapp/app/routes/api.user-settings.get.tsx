import { type LoaderFunction, json } from "@remix-run/node"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useStreamingProviders } from "~/routes/api.streaming-providers"
import { useSetUserSettings } from "~/routes/api.user-settings.set"
import { getUserSettings } from "~/server/user-settings.server"
import { getUserIdFromRequest, useUser } from "~/utils/auth"

// type definitions

export type UserSettingsMap = {
	cookie_consent: "yes" | "no"
	country_default: string
	for_you: "yes" | "no"
	onboarding_country_completed: "yes" | "no"
	onboarding_streaming_completed: "yes" | "no"
	onboarding_ratings_completed: "yes" | "no"
	streaming_providers_default: string
	// The member profile (server/profile/settings.server.ts). JSON values are stored as text.
	profile_bio: string
	profile_links: string
	profile_avatar: string
	profile_cover: string
	profile_visibility: string
	profile_public_notice_seen: "yes" | "no"
	profile_badge_notice_seen: "yes"
	similar_taste_notice_seen: "yes"
	/** The sign-in provider's photo URL, saved when the member picks it, so others can see it. */
	profile_provider_photo: string
	/** The owner dismissed the import card on their profile (ui/profile/ImportCta.tsx). */
	import_cta_ratings_dismissed: "yes" | "no"
	import_cta_wishlist_dismissed: "yes" | "no"
	/** What reaches the member's Inbox (Settings › Inbox and email). No row means on. */
	inbox_follow: "on" | "off"
	inbox_reply: "on" | "off"
	inbox_reaction: "on" | "off"
	inbox_list_comment: "on" | "off"
	inbox_badge: "on" | "off"
	inbox_available: "on" | "off"
	/** The Weekly email: off until the member turns it on (Inbox spec, section 5). Members can't set it before #842. */
	weekly_email: "off" | "weekly"
}

type StringSetting = { type: "string" }
type EnumSetting<T extends string> = { type: "enum"; options: T[] }
type SettingType = StringSetting | EnumSetting<string>

export const UserSettingsSchema: Record<keyof UserSettingsMap, SettingType> = {
	cookie_consent: { type: "enum", options: ["yes", "no"] },
	country_default: { type: "string" },
	for_you: { type: "enum", options: ["yes", "no"] },
	onboarding_country_completed: { type: "enum", options: ["yes", "no"] },
	onboarding_streaming_completed: { type: "enum", options: ["yes", "no"] },
	onboarding_ratings_completed: { type: "enum", options: ["yes", "no"] },
	streaming_providers_default: { type: "string" },
	profile_bio: { type: "string" },
	profile_links: { type: "string" },
	profile_avatar: { type: "string" },
	profile_cover: { type: "string" },
	profile_visibility: { type: "string" },
	profile_public_notice_seen: { type: "enum", options: ["yes", "no"] },
	profile_badge_notice_seen: { type: "enum", options: ["yes"] },
	similar_taste_notice_seen: { type: "enum", options: ["yes"] },
	profile_provider_photo: { type: "string" },
	import_cta_ratings_dismissed: { type: "enum", options: ["yes", "no"] },
	import_cta_wishlist_dismissed: { type: "enum", options: ["yes", "no"] },
	inbox_follow: { type: "enum", options: ["on", "off"] },
	inbox_reply: { type: "enum", options: ["on", "off"] },
	inbox_reaction: { type: "enum", options: ["on", "off"] },
	inbox_list_comment: { type: "enum", options: ["on", "off"] },
	inbox_badge: { type: "enum", options: ["on", "off"] },
	inbox_available: { type: "enum", options: ["on", "off"] },
	weekly_email: { type: "enum", options: ["off", "weekly"] },
} as const

export type UserSettingsSchema = {
	[K in keyof typeof UserSettingsSchema]: (typeof UserSettingsSchema)[K]
}

export type GetUserSettingsResult = Partial<UserSettingsMap>

// API endpoint

export const loader: LoaderFunction = async ({ request }) => {
	const userId = await getUserIdFromRequest({ request })
	const userSettings = await getUserSettings({ userId })

	return json<GetUserSettingsResult>(userSettings)
}

// Query hook

export const queryKeyUserSettings = ["user-settings"] as const

export const getQueryKeyUserSettings = (userId?: string) =>
	userId ? [...queryKeyUserSettings, userId] : queryKeyUserSettings

export const useUserSettings = () => {
	const { user, loading } = useUser()

	const url = "/api/user-settings/get"
	return useQuery<GetUserSettingsResult>({
		queryKey: getQueryKeyUserSettings(user?.id),
		queryFn: async () => await (await fetch(url)).json(),
		enabled: !loading && Boolean(user?.id),
	})
}

type CookieConsent = "undecided" | "yes" | "no"

export const useCookieConsent = () => {
	const { data: userSettings } = useUserSettings()

	const [consentGiven, setConsentGiven] = useState<CookieConsent | "">("")
	useEffect(() => {
		// We want this to only run once the client loads
		// or else it causes a hydration error
		const localConsent = localStorage.getItem("cookie_consent") || ""
		if (userSettings?.cookie_consent) {
			setConsentGiven(userSettings.cookie_consent)
		} else if (["yes", "no"].includes(localConsent)) {
			setConsentGiven(localConsent as "yes" | "no")
		} else {
			setConsentGiven("undecided")
		}
	}, [userSettings?.cookie_consent])

	return { consentGiven, setConsentGiven }
}

// Derived from individual step completion
export const useOnboardingCompleted = () => {
	const { data: userSettings } = useUserSettings()

	if (!userSettings) return false

	// Onboarding is complete when country and streaming are set
	// Ratings are optional and done via /quiz
	return (
		userSettings.onboarding_country_completed === "yes" &&
		userSettings.onboarding_streaming_completed === "yes"
	)
}

export const useOnboardingRequired = () => {
	const { user, loading: userLoading } = useUser()
	const {
		data: userSettings,
		isLoading: userSettingsLoading,
		isFetched: userSettingsFetched,
	} = useUserSettings()
	const loading = userLoading || userSettingsLoading || !userSettingsFetched
	const onboardingCompleted = useOnboardingCompleted()

	const setUserSettings = useSetUserSettings()
	useEffect(() => {
		if (
			!loading &&
			user?.id &&
			typeof userSettings === "object" &&
			userSettings.onboarding_country_completed === undefined
		) {
			// Initialize new users with incomplete onboarding
			setUserSettings.mutate({
				settings: {
					onboarding_country_completed: "no",
					onboarding_streaming_completed: "no",
				},
			})
		}
	}, [loading, userSettings, user, setUserSettings.mutate])

	return !onboardingCompleted
}

export const useUserStreamingProviders = () => {
	const userSettings = useUserSettings()
	const streamingProviderIds = (userSettings.data?.streaming_providers_default || "")
		.split(",")
		.filter(Boolean)
	const streamingProviders = useStreamingProviders({
		country: userSettings.data?.country_default,
		include: streamingProviderIds,
		// Without a saved country there is nothing to match; skip the full list.
		enabled: Boolean(userSettings.data?.country_default),
	})

	return (streamingProviders?.data || []).filter((provider) => {
		return streamingProviderIds.includes(provider.id.toString())
	})
}

export const useUserCountry = () => {
	const userSettings = useUserSettings()
	return userSettings.data?.country_default
}

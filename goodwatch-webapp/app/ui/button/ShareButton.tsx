import { sharedLink } from "~/utils/shared-link"
import { ClipboardDocumentCheckIcon, ShareIcon } from "@heroicons/react/24/solid"
import { useLocation } from "@remix-run/react"
import React, { type CSSProperties, useRef, useState } from "react"
import { toast } from "~/ui/toast"
import { useReplayedTap } from "~/utils/useReplayedTap"
import { shareOrCopy } from "./share"

const isBrowser = typeof window !== "undefined"

export interface ShareButtonProps {
	link?: string
	/**
	 * A labelled button ("Share") that copies the link and says "Link copied" in place, in the caller's `className` and
	 * `style` (the earned badge banner); with `sheet`, the share sheet first. Without it, the round icon that opens the
	 * share sheet where there is one.
	 */
	label?: string
	/** With `label`: open the phone's share sheet where there is one, copying the link elsewhere (the year recap). */
	sheet?: boolean
	/** The title the share sheet offers with the link. */
	title?: string
	className?: string
	style?: CSSProperties
}

export default function ShareButton({
	link,
	label,
	sheet,
	title,
	className,
	style,
}: ShareButtonProps) {
	const location = useLocation()
	const button = useRef<HTMLButtonElement>(null)
	// On a title page a tap from before the app was there shares once the button is ready (utils/replay-tap.ts).
	// The browser's share sheet needs the tap's activation, which lasts a few seconds.
	useReplayedTap("share", (el) => el === button.current)

	const hasShareFunctionality = isBrowser && navigator.share
	const linkToShare = link || `https://goodwatch.app${location.pathname}${location.search}`

	const handleShare = () => {
		if (hasShareFunctionality) {
			handleOpenShareMenu()
		} else {
			handleCopyLink()
		}
	}

	const [isSharing, setIsSharing] = useState(false)
	const handleOpenShareMenu = async () => {
		if (isSharing) return

		try {
			setIsSharing(true)
			const shareData = {
				url: linkToShare,
			}
			await navigator.share(shareData)
		} catch (error) {
			console.error("Error while sharing:", error)
		} finally {
			setIsSharing(false)
		}
	}

	const handleCopyLink = () => {
		navigator.clipboard.writeText(linkToShare)
		toast(
			<div className="flex gap-2">
				<ClipboardDocumentCheckIcon className="h-4 w-auto" />
				Copied link to clipboard
			</div>,
			{
				position: "top-center",
				autoClose: 5000,
				hideProgressBar: false,
				closeOnClick: true,
				pauseOnHover: true,
				draggable: true,
				progress: undefined,
				theme: "dark",
			},
		)
	}

	const [copied, setCopied] = useState(false)
	const shareLabelled = async () => {
		const url = await sharedLink(linkToShare)
		const result = await shareOrCopy(
			title ? { url, title } : { url },
			sheet ? navigator : { clipboard: navigator.clipboard },
		)
		if (result === "copied") setCopied(true)
		if (result === "failed") window.open(url, "_blank", "noopener")
	}
	if (label)
		return (
			<button type="button" onClick={shareLabelled} className={className} style={style}>
				<ShareIcon aria-hidden className="size-4" />
				<span aria-live="polite">{copied ? "Link copied" : label}</span>
			</button>
		)

	return (
		<button
			ref={button}
			type="button"
			data-replay-tap="share"
			className="p-2 border-2 rounded-full border-gray-700 bg-gray-800/50 hover:bg-gray-800 cursor-pointer"
			aria-label="Share this page"
			title="Share this page"
			onClick={handleShare}
		>
			<ShareIcon className="h-3 md:h-4" />
		</button>
	)
}

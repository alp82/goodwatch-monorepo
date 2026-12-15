import { useEffect, useRef } from "react"

/** A linked post may render long before it scrolls into view. Fade only its border. */
export function TalkHighlight() {
	const border = useRef<HTMLSpanElement>(null)
	useEffect(() => {
		const el = border.current
		if (!el) return
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return
				el.style.animationPlayState = "running"
				observer.disconnect()
			},
			{ rootMargin: "-64px 0px -48px" },
		)
		observer.observe(el)
		return () => observer.disconnect()
	}, [])
	return (
		<span
			ref={border}
			aria-hidden
			className="pointer-events-none absolute -inset-3 animate-fade-out rounded-lg border-2 border-amber-400/50 [animation-play-state:paused] [animation-delay:3s] [animation-duration:2s] sm:-inset-x-3.5 motion-reduce:[animation-duration:1ms]"
		/>
	)
}

import { useInView } from "react-intersection-observer"

/** A linked post may render long before it scrolls into view. Fade only its border. */
export function TalkHighlight() {
	const { ref, inView } = useInView({ triggerOnce: true, rootMargin: "-64px 0px -48px" })
	return (
		<span
			ref={ref}
			aria-hidden
			className="pointer-events-none absolute -inset-3 animate-fade-out rounded-lg border-2 border-amber-400/50 [animation-delay:3s] [animation-duration:2s] sm:-inset-x-3.5 motion-reduce:[animation-duration:1ms]"
			style={{ animationPlayState: inView ? "running" : "paused" }}
		/>
	)
}

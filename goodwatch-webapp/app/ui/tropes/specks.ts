// The specks over a hidden run of words: drifting light, each speck placed by a seeded random walk per line fragment,
// so nothing tiles or repeats; on reveal they scatter and fade while the words come in. Drawn only while the host is on
// screen; with reduced motion it draws still frames and changes without easing. A hidden run is a `[data-spoil]`
// element inside the host, shown once it has `data-shown`. Loaded when there is something to cover (useSpecks.ts); the
// words themselves are hidden by `.gw-sp` (main.css).

const LIGHT = "rgb(234 238 252)"
const DARK = "rgb(17 24 39)"
/** How long a reveal takes; `.gw-sp` fades the words in over the same time. */
const REVEAL_MS = 520

type Frag = { x: number; y: number; w: number; h: number }
type Speck = {
	x: number
	y: number
	vx: number
	vy: number
	s: number
	a: number
	tw: number
	ph: number
}
type Run = {
	el: HTMLElement
	frags: Frag[]
	level: number
	from: number
	to: number
	start: number
	specks: Speck[][]
}

/** Seeded random numbers (mulberry32), so a run looks the same between frames and never like its neighbor. */
function rng(seed: number) {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = a
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

const easeOut = (t: number) => 1 - (1 - t) ** 3

function build(el: HTMLElement, frags: Frag[], seed: number): Run {
	const level = el.hasAttribute("data-shown") ? 0 : 1
	const specks = frags.map((f, i) => {
		const r = rng(seed * 131 + i * 7919 + Math.round(f.w))
		const n = Math.max(6, Math.min(1400, Math.round((f.w * f.h) / 9)))
		return Array.from({ length: n }, () => {
			const ang = r() * Math.PI * 2
			const sp = 3 + r() * 11
			return {
				x: r() * f.w,
				y: r() * f.h,
				vx: Math.cos(ang) * sp,
				vy: Math.sin(ang) * sp,
				s: r() < 0.18 ? 1.6 : r() < 0.55 ? 1.1 : 0.8,
				a: 0.35 + r() * 0.65,
				tw: 1.5 + r() * 3.5,
				ph: r() * Math.PI * 2,
			}
		})
	})
	return { el, frags, level, from: level, to: level, start: 0, specks }
}

/** Light specks, or dark ones where the host's text is near black (a white chip). */
function ink(host: HTMLElement): string {
	const probe = document.createElement("canvas").getContext("2d")
	if (!probe) return LIGHT
	// Painted and read back: a computed color can be in any color space.
	probe.fillStyle = getComputedStyle(host).color
	probe.fillRect(0, 0, 1, 1)
	const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
	return a > 128 && r + g + b < 180 ? DARK : LIGHT
}

/** Draws the specks over the host's hidden runs until the returned function is called. */
export function drawSpecks(host: HTMLElement, c: HTMLCanvasElement): () => void {
	const ctx = c.getContext("2d")
	if (!ctx) return () => {}
	const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
	const color = ink(host)
	let runs: Run[] = []
	let raf = 0
	let visible = false
	/** The last frame drew specks: there is something to keep moving. */
	let drawn = false
	let last = performance.now()

	const measure = () => {
		const dpr = Math.min(2, window.devicePixelRatio || 1)
		const box = c.getBoundingClientRect()
		c.width = Math.max(1, Math.round(box.width * dpr))
		c.height = Math.max(1, Math.round(box.height * dpr))
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		const els = Array.from(host.querySelectorAll<HTMLElement>("[data-spoil]"))
		runs = els.map((el, i) => {
			const frags = Array.from(el.getClientRects())
				.filter((r) => r.width > 1)
				.map((r) => ({ x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }))
			const old = runs[i]
			const run = build(el, frags, i + 1 + (el.textContent?.length ?? 0) * 31)
			if (old)
				Object.assign(run, { level: old.level, from: old.from, to: old.to, start: old.start })
			return run
		})
	}

	const paint = (now: number, dt: number) => {
		ctx.clearRect(0, 0, c.width, c.height)
		let busy = false
		drawn = false
		for (const run of runs) {
			const to = run.el.hasAttribute("data-shown") ? 0 : 1
			if (to !== run.to) {
				run.from = run.level
				run.to = to
				run.start = now
			}
			if (run.level !== run.to) {
				const t = reduce ? 1 : Math.min(1, (now - run.start) / REVEAL_MS)
				run.level = run.from + (run.to - run.from) * easeOut(t)
				if (t >= 1) run.level = run.to
				busy = true
			}
			const lv = run.level
			if (lv <= 0.001) continue
			drawn = true
			run.frags.forEach((f, i) => {
				ctx.save()
				ctx.beginPath()
				ctx.rect(f.x - 6, f.y - 6, f.w + 12, f.h + 12)
				ctx.clip()
				ctx.fillStyle = color
				const scatter = (1 - lv) * 14
				for (const s of run.specks[i] ?? []) {
					if (!reduce) {
						s.x = (s.x + s.vx * dt + f.w) % f.w
						s.y = (s.y + s.vy * dt + f.h) % f.h
					}
					const tw = reduce ? 1 : 0.55 + 0.45 * Math.sin((now / 1000) * s.tw + s.ph)
					ctx.globalAlpha = s.a * tw * lv
					const len = Math.hypot(s.vx, s.vy) || 1
					ctx.fillRect(
						f.x + s.x + (s.vx / len) * scatter,
						f.y + s.y + (s.vy / len) * scatter,
						s.s,
						s.s,
					)
				}
				ctx.restore()
			})
		}
		return busy
	}

	const loop = (now: number) => {
		raf = 0
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now
		const busy = paint(now, dt)
		if (visible && (busy || (drawn && !reduce))) raf = requestAnimationFrame(loop)
	}
	const kick = () => {
		if (!raf) {
			last = performance.now()
			raf = requestAnimationFrame(loop)
		}
	}

	measure()
	paint(performance.now(), 0)
	const io = new IntersectionObserver((entries) => {
		visible = entries.some((e) => e.isIntersecting)
		if (visible) kick()
	})
	io.observe(host)
	const ro = new ResizeObserver(() => {
		measure()
		kick()
	})
	ro.observe(host)
	// A run flipped (its data-shown changed): animate it.
	const mo = new MutationObserver(kick)
	mo.observe(host, { attributes: true, subtree: true, attributeFilter: ["data-shown"] })
	let done = false
	document.fonts?.ready.then(() => {
		if (done) return
		measure()
		kick()
	})
	return () => {
		done = true
		cancelAnimationFrame(raf)
		io.disconnect()
		ro.disconnect()
		mo.disconnect()
	}
}

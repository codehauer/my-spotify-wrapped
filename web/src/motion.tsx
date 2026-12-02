import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { ChartValue, DomChartDefinition } from '@tanstack/charts'
import { motion } from '@tanstack/charts/motion'
import { Chart as RendererChart } from '@tanstack/charts/react/core'

/** True when the user asked the OS for reduced motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** Becomes true once the element has scrolled into view (and stays true). */
export function useInView<T extends Element>(margin = '0px 0px -8% 0px') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || inView) return
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: margin },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [inView, margin])
  return [ref, inView] as const
}

/** Fades and slides its content in when it scrolls into view; `delay` (ms) staggers siblings. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className={`reveal ${inView ? 'is-visible' : ''} ${className}`}
      style={{ '--reveal-delay': `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  )
}

/** Animates a number from 0 to `value` once it is visible. */
export function CountUp({ value, format, duration = 1400 }: { value: number; format: (n: number) => string; duration?: number }) {
  const [ref, inView] = useInView<HTMLSpanElement>()
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!inView) return
    if (prefersReducedMotion()) {
      setShown(value)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 4) // ease-out quart
      setShown(t < 1 ? value * eased : value)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [inView, value, duration])
  // The final value is always in the accessibility tree; the animated digits are decorative.
  return (
    <span ref={ref} className="count-up" aria-label={format(value)}>
      <span aria-hidden="true">{format(shown)}</span>
    </span>
  )
}

/**
 * A chart that is only mounted once it scrolls into view, rendered by the motion
 * renderer: bars grow from their baseline, arcs sweep in and radar shapes grow
 * from the centre (all skipped when reduced motion is requested).
 */
export function AnimatedChart<TDatum, TX extends ChartValue, TY extends ChartValue>({ definition, height, ariaLabel, className = 'chart' }: {
  definition: DomChartDefinition<TDatum, TX, TY>
  height: number
  ariaLabel: string
  className?: string
}) {
  const [ref, inView] = useInView<HTMLDivElement>('0px 0px -12% 0px')
  const renderer = useMemo(
    () => motion<TDatum, TX, TY>({ transition: { type: 'spring', stiffness: 110, damping: 17, mass: 1 } }),
    [],
  )
  return (
    <div ref={ref} style={{ minHeight: height }}>
      {inView && (
        <RendererChart definition={definition} renderer={renderer} height={height} ariaLabel={ariaLabel} className={className} />
      )}
    </div>
  )
}

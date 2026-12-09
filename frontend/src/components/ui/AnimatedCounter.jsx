import { useEffect, useRef, useState } from 'react'

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export default function AnimatedCounter({ value, duration = 480, format }) {
  const numeric = Number(value)
  const isValid = Number.isFinite(numeric)
  const [display, setDisplay] = useState(isValid ? numeric : 0)
  const prevRef = useRef(isValid ? 0 : 0)

  useEffect(() => {
    if (!isValid) return

    if (prefersReducedMotion() || duration <= 0) {
      prevRef.current = numeric
      const frame = requestAnimationFrame(() => setDisplay(numeric))
      return () => cancelAnimationFrame(frame)
    }

    const from = prevRef.current
    const diff = numeric - from
    if (diff === 0) return

    let frameId = 0
    const start = performance.now()

    function step(now) {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = from + diff * eased
      setDisplay(progress >= 1 ? numeric : next)

      if (progress < 1) {
        frameId = requestAnimationFrame(step)
      } else {
        prevRef.current = numeric
      }
    }

    frameId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameId)
  }, [numeric, isValid, duration])

  if (!isValid) {
    return <>{value}</>
  }

  if (typeof format === 'function') {
    return <>{format(display)}</>
  }

  return <>{Math.round(display).toLocaleString()}</>
}

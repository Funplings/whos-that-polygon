import { useLayoutEffect, useRef } from 'react'

/**
 * One line of text that shrinks its font until it fits its box, instead of
 * wrapping. For guess names like "Urshifu (Single Strike Gmax)" that are
 * too long for a phone-width row at the row's normal size.
 *
 * The box should take its width from the layout (flex-1 min-w-0), not from
 * the text, or there's nothing to fit to.
 */
export function FitText({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      // Measure at the inherited size, then scale down in proportion.
      el.style.fontSize = ''
      const over = el.scrollWidth / el.clientWidth
      if (over > 1) {
        const base = parseFloat(getComputedStyle(el).fontSize)
        el.style.fontSize = `${Math.floor((base / over) * 10) / 10}px`
      }
    }
    fit()
    // The row's width changes with the viewport, and the bundled font can
    // finish loading after the first measure, changing every glyph's width.
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    document.fonts?.ready.then(fit)
    return () => observer.disconnect()
  }, [children])

  return (
    <span
      ref={ref}
      className={`block min-w-0 flex-1 overflow-hidden whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  )
}

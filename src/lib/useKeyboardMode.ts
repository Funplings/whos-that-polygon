import { useEffect, useState } from 'react'

/** Phones and tablets: where focusing a text field brings up an on-screen
 *  keyboard. A desktop never condenses. */
const TOUCH = window.matchMedia('(pointer: coarse)').matches

interface KeyboardMode {
  /** The guess field has focus on a touch device, so the keyboard is up. */
  condensed: boolean
  /** The visible area above the keyboard, for sizing the condensed layout. */
  height: number
  /** How far iOS has panned the page to keep the field in view. */
  offsetTop: number
}

/**
 * Tracks the on-screen keyboard while `input` has focus. iOS doesn't shrink
 * the layout (h-dvh stays full height) — it overlays the keyboard and pans
 * the page up instead — so the visible region comes from `visualViewport`,
 * which both iOS and Android report correctly.
 */
export function useKeyboardMode(
  input: React.RefObject<HTMLInputElement | null>,
): KeyboardMode {
  const [focused, setFocused] = useState(false)
  const [viewport, setViewport] = useState(readViewport)

  useEffect(() => {
    if (!TOUCH) return
    const sync = () => setFocused(document.activeElement === input.current)
    document.addEventListener('focusin', sync)
    document.addEventListener('focusout', sync)
    return () => {
      document.removeEventListener('focusin', sync)
      document.removeEventListener('focusout', sync)
    }
  }, [input])

  useEffect(() => {
    const vv = window.visualViewport
    if (!TOUCH || !vv) return
    const update = () => setViewport(readViewport())
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  return { condensed: focused, ...viewport }
}

function readViewport() {
  const vv = window.visualViewport
  return {
    height: vv?.height ?? window.innerHeight,
    offsetTop: vv?.offsetTop ?? 0,
  }
}

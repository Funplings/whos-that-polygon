import { useEffect, useState } from 'react'

/** Phones and tablets: where focusing a text field brings up an on-screen
 *  keyboard. A desktop never condenses. */
const TOUCH = window.matchMedia('(pointer: coarse)').matches

/** Less than this between the visible area and the page bottom is browser
 *  chrome, not a keyboard. */
const KEYBOARD_MIN = 80

/** The keyboard's height the last time it was measured. The first time,
 *  before any measurement, half the screen — about what iOS takes with its
 *  autofill bar. */
let lastKeyboard: number | null = null

interface KeyboardMode {
  /** The guess field has focus on a touch device, with the keyboard up. */
  condensed: boolean
  /** Padding that fits the page's content into the visible area: `top`
   *  undoes iOS panning the page up, `bottom` clears the keyboard. The page
   *  itself stays full height, so its backdrop runs on under the keyboard. */
  insets: { top: number; bottom: number }
}

/**
 * Tracks the on-screen keyboard while `input` has focus. iOS doesn't shrink
 * the page for it (h-dvh stays full height) — it overlays the keyboard and
 * pans the page up — so the visible region comes from `visualViewport`,
 * measured against `page`.
 *
 * The keyboard's size is only known once it has finished opening, which is
 * too late to start moving: so on focus the layout heads straight for the
 * last measured size (a guess the first time) and corrects when the real one
 * arrives.
 */
export function useKeyboardMode(
  input: React.RefObject<HTMLInputElement | null>,
  page: React.RefObject<HTMLElement | null>,
): KeyboardMode {
  const [focused, setFocused] = useState(false)
  const [insets, setInsets] = useState({ top: 0, bottom: 0 })

  useEffect(() => {
    if (!TOUCH) return
    const vv = window.visualViewport
    // Whether this focus has seen the keyboard open yet: once it has, the
    // keyboard closing without a blur (Android's back button, a hardware
    // keyboard) ends the condensed view too.
    let opened = false

    function measure() {
      const field = input.current
      if (!field || document.activeElement !== field) {
        opened = false
        setFocused(false)
        setInsets({ top: 0, bottom: 0 })
        return
      }
      const pageHeight = page.current?.clientHeight ?? window.innerHeight
      const top = vv?.offsetTop ?? 0
      const keyboard = pageHeight - top - (vv?.height ?? pageHeight)
      setFocused(true)
      if (keyboard >= KEYBOARD_MIN) {
        opened = true
        lastKeyboard = keyboard
        setInsets({ top, bottom: keyboard })
      } else if (opened) {
        field.blur() // keyboard dismissed; focusout resets the rest
      } else {
        // Still on its way up: aim for where it will be.
        setInsets({ top, bottom: lastKeyboard ?? pageHeight * 0.5 })
      }
    }

    document.addEventListener('focusin', measure)
    document.addEventListener('focusout', measure)
    vv?.addEventListener('resize', measure)
    vv?.addEventListener('scroll', measure)
    return () => {
      document.removeEventListener('focusin', measure)
      document.removeEventListener('focusout', measure)
      vv?.removeEventListener('resize', measure)
      vv?.removeEventListener('scroll', measure)
    }
  }, [input, page])

  return { condensed: focused, insets }
}

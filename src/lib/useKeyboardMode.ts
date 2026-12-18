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

/** How long after focus to trust that guess while the keyboard opens. */
const GUESS_MS = 700

/** How long the page must hold still, out of typing mode, before checking it
 *  came back to the top: iOS takes about 350ms to undo its own pan. */
const SETTLE_MS = 400

interface KeyboardMode {
  /** The guess field has focus on a touch device, with the keyboard up. */
  condensed: boolean
  /** Padding that fits the page's content into the visible area: `top`
   *  undoes iOS panning the page up, `bottom` clears the keyboard. The page
   *  itself stays full height, so its backdrop runs on under the keyboard.
   *  `top` applies even when not condensed: it follows the pan both ways,
   *  including iOS panning back after the keyboard goes. */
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
 *
 * `active` is false once the puzzle is over. A win removes the focused field
 * from the page, which not every browser reports as a focusout.
 */
export function useKeyboardMode(
  input: React.RefObject<HTMLInputElement | null>,
  page: React.RefObject<HTMLElement | null>,
  active: boolean,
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
    // Until when to keep guessing the keyboard's height before it reports in
    // (see below), and the check that ends the guess.
    let guessUntil = 0
    let guessTimer: ReturnType<typeof setTimeout> | undefined

    function onFocusIn() {
      if (document.activeElement === input.current) {
        guessUntil = performance.now() + GUESS_MS
        clearTimeout(guessTimer)
        guessTimer = setTimeout(measure, GUESS_MS + 50)
      }
      measure()
    }

    function measure() {
      const field = input.current
      if (!field || document.activeElement !== field) {
        opened = false
        setFocused(false)
        // iOS takes ~100ms to pan back after the blur. Dropping `top` to 0
        // now left the game that far above the screen's top for those
        // frames; tracking the pan (visualViewport scroll calls back here)
        // lands it at 0 in step with iOS.
        setInsets({ top: vv?.offsetTop ?? 0, bottom: 0 })
        return
      }
      const pageHeight = page.current?.clientHeight ?? window.innerHeight
      const visible = vv?.height ?? pageHeight
      const top = vv?.offsetTop ?? 0
      // The keyboard is whatever the visible area lost. iOS also pans the
      // page up by about as much, but that's separate: `top` absorbs it.
      // (Subtracting the pan here made the keyboard measure ~0 the moment
      // it opened.)
      const keyboard = pageHeight - visible
      if (keyboard >= KEYBOARD_MIN) {
        opened = true
        lastKeyboard = keyboard
        setFocused(true)
        setInsets({ top, bottom: pageHeight - top - visible })
      } else if (opened) {
        // Keyboard put away with the field still focused: back to the full
        // view, without blurring (a mistaken blur would shut the keyboard).
        // It reopening fires a resize, which condenses again. `top` keeps
        // following iOS's pan back down, as after a blur.
        setFocused(false)
        setInsets({ top, bottom: 0 })
      } else if (performance.now() < guessUntil) {
        // Still on its way up: aim for where it will be.
        setFocused(true)
        setInsets({
          top,
          bottom: Math.max(0, (lastKeyboard ?? pageHeight * 0.5) - top),
        })
      } else {
        // No on-screen keyboard came (a hardware one is attached): stop
        // guessing and fit what's really visible, or the guess's gap stays.
        setFocused(true)
        setInsets({ top, bottom: Math.max(0, pageHeight - top - visible) })
      }
    }

    // While typing, the page doesn't move under a finger at all. iOS lets a
    // drag pan the visible area over the page (the keyboard leaves room for
    // it), and the insets can only follow that a frame late, so it lagged.
    // Lists that genuinely scroll (the suggestions) still do.
    function onTouchMove(e: TouchEvent) {
      if (document.activeElement !== input.current) return
      for (let el = e.target as Element | null; el; el = el.parentElement) {
        if (el === document.body) break
        const { overflowY } = getComputedStyle(el)
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          el.scrollHeight > el.clientHeight
        )
          return
      }
      e.preventDefault()
    }

    document.addEventListener('touchmove', onTouchMove, { passive: false })
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', measure)
    vv?.addEventListener('resize', measure)
    vv?.addEventListener('scroll', measure)
    return () => {
      clearTimeout(guessTimer)
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', measure)
      vv?.removeEventListener('resize', measure)
      vv?.removeEventListener('scroll', measure)
    }
  }, [input, page])

  const condensed = focused && active

  // iOS makes room for the keyboard by scrolling the whole page up, and
  // sometimes doesn't scroll it back when the keyboard closes, leaving the
  // game stranded half off the top. The page never scrolls otherwise, so
  // whenever nobody is typing it belongs at 0.
  useEffect(() => {
    if (!TOUCH || condensed) return
    const vv = window.visualViewport
    let timer: ReturnType<typeof setTimeout> | undefined

    function settle() {
      clearTimeout(timer)
      timer = setTimeout(() => {
        // Another field (the Dex's search) may have the keyboard up, and
        // pinch-zoomed the player is panning on purpose.
        if (document.activeElement?.matches('input, textarea')) return
        if (vv && vv.scale > 1.01) return
        if (window.scrollY !== 0) window.scrollTo(0, 0)
      }, SETTLE_MS)
    }

    settle()
    document.addEventListener('focusout', settle)
    window.addEventListener('scroll', settle)
    vv?.addEventListener('resize', settle)
    vv?.addEventListener('scroll', settle)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('focusout', settle)
      window.removeEventListener('scroll', settle)
      vv?.removeEventListener('resize', settle)
      vv?.removeEventListener('scroll', settle)
    }
  }, [condensed])

  return { condensed, insets }
}

import { useEffect, useState } from 'react'

/** Phones and tablets: where focusing a text field brings up an on-screen
 *  keyboard. A desktop never condenses. */
const TOUCH = window.matchMedia('(pointer: coarse)').matches

/** iOS (Safari, and Chrome and the rest, which run on its WebKit) makes
 *  room for the keyboard by panning the page up, rather than resizing it.
 *  iPadOS reports itself as a Mac, so it's told apart by its touch screen. */
const IOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

/** Less than this between the visible area and the page bottom is browser
 *  chrome, not a keyboard. */
const KEYBOARD_MIN = 80

/** The keyboard's height the last time it was measured on a page this
 *  tall, kept across visits so only the very first opening has to guess. */
const keyboardKey = (pageHeight: number) => `keyboard-height:${pageHeight}`
function lastKeyboard(pageHeight: number): number | null {
  try {
    const saved = Number(localStorage.getItem(keyboardKey(pageHeight)))
    return saved >= KEYBOARD_MIN ? saved : null
  } catch {
    return null
  }
}
function saveKeyboard(pageHeight: number, height: number) {
  try {
    localStorage.setItem(keyboardKey(pageHeight), String(Math.round(height)))
  } catch {
    // Private mode: the guess just stays a guess.
  }
}

/** The first guess, before any measurement: iOS's keyboard with its
 *  autofill bar takes about this share of the page. */
const FIRST_GUESS = 0.42

/** How long after focus to trust that guess while the keyboard opens. On
 *  an iPhone it reports in within ~400ms. iOS sometimes focuses the field
 *  without showing a keyboard at all (taps in quick succession), and the
 *  game sits laid out for one until this runs out, so it's kept short. */
const GUESS_MS = 800

/** How long after the keyboard reports in to wait for iOS's pan: it comes
 *  ~150ms later, or not at all (focus while the keyboard is still on screen
 *  from before). Waiting on it for as long as the guess held the game low
 *  under a pan that wasn't coming. */
const PAN_WAIT_MS = 250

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
 * The keyboard's size and iOS's pan are only reported once the keyboard has
 * finished opening, which is too late to start moving. But the pan is
 * predictable. iOS leaves the page alone if the field is well clear of the
 * keyboard (the top of the page, where the layout keeps it); otherwise it
 * scrolls the field towards the middle of what stays visible, which from low
 * on the page means as far as it can, the keyboard's full height. So on
 * focus the layout heads straight for whichever applies — `bottom` the
 * keyboard's height, or `top` it — using the last measured height (a guess
 * the very first time). It eases there alongside the keyboard and
 * iOS's pan, which keeps the game pinned to the top of the screen while it
 * shrinks, and when they report in there's nothing left to correct.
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
    // When this focus first saw the keyboard, and the check that stops
    // waiting for the pan.
    let keyboardAt: number | null = null
    let panTimer: ReturnType<typeof setTimeout> | undefined
    // Whether iOS will pan for this focus. It only does when the field
    // would end up near or under the keyboard: from the top half of the
    // page it opens the keyboard without moving anything.
    let panExpected = false

    function onFocusIn() {
      if (document.activeElement === input.current) {
        guessUntil = performance.now() + GUESS_MS
        const pageHeight = page.current?.clientHeight ?? window.innerHeight
        panExpected =
          IOS &&
          input.current!.getBoundingClientRect().bottom > pageHeight / 2
        keyboardAt = null
        clearTimeout(panTimer)
        clearTimeout(guessTimer)
        guessTimer = setTimeout(measure, GUESS_MS + 50)
      }
      measure()
    }

    function measure() {
      const field = input.current
      if (!field || document.activeElement !== field) {
        opened = false
        keyboardAt = null
        setFocused(false)
        // Eases back down alongside iOS panning back.
        setInsets({ top: 0, bottom: 0 })
        return
      }
      const pageHeight = page.current?.clientHeight ?? window.innerHeight
      const visible = vv?.height ?? pageHeight
      // iOS reports the keyboard's height ~150ms before the pan that goes
      // with it. Taking the pan as 0 meanwhile laid the page out for no pan,
      // then again for the pan: the game shot up and back down. The pan
      // ends at the keyboard's height (see above), so until it's in, take
      // that as read, for PAN_WAIT_MS at most.
      // The keyboard is whatever the visible area lost. iOS also pans the
      // page up by about as much, but that's separate: `top` absorbs it.
      // (Subtracting the pan here made the keyboard measure ~0 the moment
      // it opened.)
      const keyboard = pageHeight - visible
      const reported = vv?.offsetTop ?? 0
      if (keyboard >= KEYBOARD_MIN && keyboardAt === null) {
        keyboardAt = performance.now()
        panTimer = setTimeout(measure, PAN_WAIT_MS + 20)
      }
      const expectPan =
        panExpected &&
        reported < 1 &&
        keyboardAt !== null &&
        performance.now() - keyboardAt < PAN_WAIT_MS
      const top = expectPan ? keyboard : reported
      if (keyboard >= KEYBOARD_MIN) {
        opened = true
        saveKeyboard(pageHeight, keyboard)
        setFocused(true)
        setInsets({ top, bottom: pageHeight - top - visible })
      } else if (opened) {
        // Keyboard put away with the field still focused: back to the full
        // view, without blurring (a mistaken blur would shut the keyboard).
        // It reopening fires a resize, which condenses again.
        keyboardAt = null
        setFocused(false)
        setInsets({ top: 0, bottom: 0 })
      } else if (performance.now() < guessUntil) {
        // Still on its way up: aim for where it (and on iOS, its pan) will
        // be.
        setFocused(true)
        const guess = lastKeyboard(pageHeight) ?? pageHeight * FIRST_GUESS
        setInsets(
          panExpected ? { top: guess, bottom: 0 } : { top, bottom: guess },
        )
      } else {
        // No on-screen keyboard came (iOS skipped it, or a hardware one is
        // attached): back to the full view, which has the field too. A
        // keyboard that turns up after all fires a resize, which condenses.
        setFocused(false)
        setInsets({ top: 0, bottom: 0 })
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
      clearTimeout(panTimer)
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

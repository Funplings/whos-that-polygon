import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

// Load the real image globs and use staging's in-memory game storage.
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
  define: { 'import.meta.env.VITE_STAGING': '"true"' },
})
after(() => vite.close())
const { useGame } = await vite.ssrLoadModule('/src/game/useGame.ts')
const { puzzleForDate, puzzlesThrough } = await vite.ssrLoadModule(
  '/src/game/puzzle.ts',
)
const { saveResult } = await vite.ssrLoadModule('/src/lib/storage.ts')

const date = '2026-12-24'

function reopen(result) {
  const saved = { date, puzzleNumber: 130, ...result }
  saveResult(saved)
  let game
  function Game() {
    game = useGame(saved.date)
    return null
  }
  renderToStaticMarkup(createElement(Game))
  return game
}

test('a legacy Dusknoir win survives the #130 schedule change in game and Dex', () => {
  const guesses = ['stunfisk', 'pyukumuku', 'dusknoir']
  const { puzzle, status } = reopen({ status: 'won', guesses })
  assert.equal(status, 'won')
  assert.equal(puzzle.answer, 'dusknoir')
  assert.match(puzzle.image, /dusknoir\.png$/)
  assert.equal(puzzle.rescheduled, true)
  assert.deepEqual(puzzlesThrough(date).at(-1), puzzle)
  assert.equal(puzzleForDate(date).answer, 'grotle')
})

test('a wrong Dusknoir guess on the published puzzle stays wrong', () => {
  const { puzzle, status } = reopen({ status: 'playing', guesses: ['dusknoir'] })
  assert.equal(status, 'playing')
  assert.equal(puzzle.answer, 'grotle')
})

test('a legacy miss on Grotle cannot become a win after the switch', () => {
  const { puzzle, status } = reopen({ status: 'playing', guesses: ['grotle'] })
  assert.equal(status, 'playing')
  assert.equal(puzzle.answer, 'dusknoir')
})

test('a later schedule change cannot turn a miss into a win', () => {
  const day = puzzleForDate('2026-12-23')
  for (const guesses of [[day.answer], [day.answer, '_skip', 'stunfisk']]) {
    const status = guesses.length === 3 ? 'lost' : 'playing'
    const game = reopen({
      date: day.date,
      puzzleNumber: day.number,
      answer: 'dusknoir',
      guesses,
      status,
    })
    assert.equal(game.status, status)
    assert.equal(game.puzzle.answer, 'dusknoir')
  }
})

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Vite dev server on :5173
npm run build    # tsc -b && vite build
npm run lint     # oxlint
npm run preview  # serve the production build
```

There is no test framework in this project.

Five generator scripts produce committed assets. They are run by hand, never
as part of the build:

```bash
node scripts/build-pokemon-list.mjs   # regenerates src/data/pokemon.json from PokeAPI
node scripts/fetch-artwork.mjs        # downloads missing reveal images
node scripts/build-eyecatch.mjs       # regenerates the red-rays backdrop SVG
node scripts/build-og-image.mjs       # renders the link-preview cards (needs Chrome)
node scripts/build-pieces.mjs         # renders src/resources/images/pieces/ from the Figma export
```

`build-pieces.mjs` reads `scripts/figma/mons.svg`: the designer's Figma
"Mons" group exported as SVG at **1x** with "Include 'id' attribute" ticked.
Re-export it over that file when the art changes. A scaled export (the Figma
MCP's downloads cap at 4096px) mangles every stroked shape, so it won't do.
Pass slugs to rebuild just those (`node scripts/build-pieces.mjs pikachu`);
`--add` also renders `polygons/<slug>.png` for art that has no puzzle yet
(never overwriting an existing one). A new puzzle then still needs
`fetch-artwork.mjs` and a day in `puzzles.json`.

Link previews (Open Graph / Twitter card) show the shared day's puzzle as a
silhouette. Previewers never run JS, so this happens on Vercel's side:

- **`middleware.ts`** (Vercel Routing Middleware, matcher `/`) re-serves
  `index.html` with its `og:` tags pointed at `/api/og?n=<N>` — `?n=` from
  the URL if that puzzle is out, otherwise today's. If anything fails it
  falls through to the static page.
- **`api/og.ts`** draws puzzle N's polygon, tinted to ink, onto
  `api/_og/base.png` (the card with an empty starburst) using `@vercel/og`.
  Unreleased numbers 404, so the URL can't preview future puzzles. The files
  it reads ship via `includeFiles` in `vercel.json`.
- **The share text links to `/?n=<N>`**, because previewers cache by page
  URL — a bare link shared daily would keep its first card. Following it
  opens puzzle N, as if picked from the Dex (`sharedPuzzleDate`, live in
  production; unreleased numbers open today), then strips `n` from the
  address bar.
- `api/_og/day.ts` duplicates the ET rollover / day-number maths from
  `puzzle.ts` (which can't run outside Vite). Change both together.

`build-og-image.mjs` renders both `api/_og/base.png` and
`public/og-image.png` (the static fallback, still named in `index.html`,
showing puzzle #1's Togepi). Re-run it after changing the starburst,
backdrop, or font; `ART_BOX` in `api/og.ts` must match its layout. The `og:`
tags in `index.html` hard-code `https://whosthatpolygon.app` (the middleware
swaps in the request's origin) — update them if the domain changes.

None of this runs under `npm run dev`/`preview`; check it on a Vercel
deployment. `api/tsconfig.json` type-checks both. Don't `import` JSON in
`middleware.ts`: Vercel runs it as unbundled Node ESM (needs
`with { type: 'json' }`) but its build step can't parse that syntax — it
uses `createRequire` instead.
`@vercel/og` is pinned to 0.11.1 — 1.0.3 crashes under plain
Node ESM.

`node scripts/build-schedule-sheet.mjs [out.xlsx]` writes the schedule as a
spreadsheet for adding commentary (default `exports/puzzle-schedule.xlsx`,
gitignored): date, Pokémon, a thumbnail of the puzzle art, and a Commentary
column. Re-running over the same file keeps the commentary, matched by the
Pokémon's display name so it follows a Pokémon if the schedule changes;
notes for a Pokémon dropped from the schedule move to an "Unscheduled notes"
sheet. Re-run it after editing `puzzles.json`.

Polygon exports usually arrive with uneven transparent padding, which shows up
in-game as the puzzle sitting small and off-centre (object-contain centres the
canvas, not the drawing). `python3 scripts/trim-polygons.py` crops every
polygon PNG to its alpha bounding box in place; it is idempotent, so run it
after dropping in new art.

The Dex draws every thumbnail from one sprite sheet so opening it costs one
CDN request, not one per box. `scripts/build-dex-sheet.mjs` packs every PNG in
`polygons/` into it, and runs by itself before `npm run dev` and at the start
of `npm run build` (so on every deploy), ahead of `tsc`, which needs its JSON.
Its output (`src/resources/images/dex/sheet.webp`, `src/data/dex-sheet.json`)
is gitignored, so there's nothing to re-run after adding art. Art dropped in
while the dev server is running shows from its own PNG until the next start.
Running Vite directly (`npx vite`) skips it.

## Generated files — do not hand-edit

`src/data/pokemon.json` and `src/resources/images/misc/burst-red.svg` are
script output. A re-run overwrites them wholesale, so edits made directly to
them disappear silently. Change the generator instead:

| Want to change | Edit in `build-pokemon-list.mjs` |
| --- | --- |
| Drop a form from the guess list | `BLOCKLIST` |
| Rename an entry's slug | `RENAMES` |
| Show a default variety under its plain name | `DEFAULT_SUFFIXES` |
| Fix display text | `FORM_LABELS` / `SPECIAL_NAMES` |
| Change a reveal image | `ART_IDS` / `ART_URLS` / `HOME_FALLBACK` |
| Fix an entry's generation | the `formGen` / `speciesGen` lookups |

Both generators are seeded/deterministic — re-running reproduces byte-identical
output. After changing a generator, re-run it and diff.

## The slug contract

One string ties four things together, and nothing enforces it:

```
src/resources/images/polygons/<slug>.png   the puzzle art
src/resources/images/artwork/<slug>.png    the reveal image
pokemon.json  → { name: "<slug>" }         what the search bar can produce
puzzles.json  → order: ["<slug>"]          the schedule
```

`polygons.ts` globs the directory, so the filename minus `.png` *becomes* the
answer. Consequences worth knowing:

- **Art with no `pokemon.json` entry is an unwinnable puzzle.** The scheduler
  picks answers from the art on disk; guesses can only produce slugs from the
  list. Nothing errors — the day just can't be won.
- **A scheduled slug with no art is silently dropped**, shifting every
  subsequent day in `puzzles.json`.

Check both before committing schedule or asset changes — the README has
copy-paste one-liners under "Adding a puzzle" and "Checking the reveal images".

## Architecture

`src/game/` holds all logic and is React-free except `useGame`:

- **`polygons.ts` / `artwork.ts`** — `import.meta.glob` over the two image
  directories. Dropping a file in is the whole registration step.
- **`puzzle.ts`** — date → puzzle: day N is `puzzles.json`'s `order[N]`, which
  now spells out the whole schedule (hand-picked opening, then a one-off
  seeded shuffle of the rest, written out by hand once). Cycles when it runs
  out. Also owns the URL overrides.
- **`useGame.ts`** — guess state, clue stage, persistence.
- **`pokemon.ts`** — search, name normalisation, guess matching, reveal URLs.
- **`pieces.ts`** — globs `pieces/<slug>/`, each puzzle's art as its separate
  shapes. They load only once a puzzle is over: `PuzzleImage` layers them
  over the PNG, hides the PNG when they're ready (stacked, they're the same
  picture), and shows the Split/Join toggle. A puzzle without pieces just
  keeps its PNG and gets no toggle.

**Rollover is Eastern time, not local** (`RESET_ZONE` in `puzzle.ts`), so
everyone is on the same puzzle simultaneously. The DST-safe part is
`nextResetAt`, which resolves the UTC offset twice — once at "now", once at the
candidate instant — because the offset differs either side of a boundary. Any
date shown in the UI should come from the puzzle's own ET date, not
`new Date()`, or it will disagree with the rollover for most of the world.

**`id` vs `artId` in `pokemon.json`.** `id` is the National Dex number, shared
by every form of a species. `artId` is the variety id and is what reveal images
are named after. Keying a reveal off `id` shows base-species art for every Mega,
regional, and Gigantamax form — about a third of the list.

**`gen` is the form's debut, not the species'.** Mega Charizard X is Gen 6,
Hisuian Growlithe Gen 8. The generator takes the later of the species'
generation and the form's PokeAPI version group.

## Global results (the one backend)

Finished games report to a Supabase project (`whos-that-polygon`), and the
Stats button beside Share opens a popup (`StatsModal`) with the day's tally
and its most common wrong guesses. `src/lib/globalResults.ts` calls three SQL functions over plain `fetch`
(no SDK); the schema is in `supabase/schema.sql`. The table has RLS on and no
policies — `submit_result` / `get_results` / `get_top_guesses` (security definer) are the only
way in, so the Supabase advisor's "anon can execute security definer" warnings
are expected. One row per anonymous device id per day; first result stands.
Previews never submit or show results; `/MM-DD-YYYY` probes read but don't
submit. **Local dev submits to the real database** — today's game played on
localhost counts.

### URL overrides

`/<slug>` or `?pokemon=` plays a specific Pokémon; `/MM-DD-YYYY` or `?date=`
plays a specific day's scheduled puzzle. Both read the same path segment — a
date-shaped path wins, anything else is a slug. Neither touches `localStorage`.
Local-only (`import.meta.env.DEV` or a localhost hostname): on the deployed
site these URLs load the day's normal puzzle, so players can't preview future
answers.

### Staging (`staging` branch)

Every push to the `staging` branch deploys to
`whos-that-polygon-git-staging-funplings-projects.vercel.app`, built with
`VITE_STAGING=true`, a Vercel env var scoped to Preview + that branch only.
`STAGING` in `puzzle.ts` then:

- lists the **whole schedule** in the Dex's calendar view, future days
  included, so upcoming puzzles can be played and checked;
- turns on the URL overrides above;
- never submits results or guesses to Supabase (`submitResult` refuses
  outright; it still reads the real tally);
- keeps results and hint flags in memory only (`storage.ts`), so a refresh
  shows every puzzle unsolved again. Rules-seen and notices still persist;
- shows a red "Staging" banner.

Staging tracks `main` automatically: `.github/workflows/sync-staging.yml`
force-pushes `main` over `staging` on every push to main (or on demand from
the Actions tab). To try an unmerged change there, push it by hand
(`git push origin HEAD:staging --force`); the next push to `main` replaces
it. Access is gated by the project's Vercel Authentication
(Standard Protection covers every non-production URL). Don't give staging a
custom domain without checking it stays protected. Locally,
`VITE_STAGING=true npm run dev` reproduces it.

### The birthday level (`/alex-birthday`)

A one-off custom puzzle, **live in production** (unlike the overrides above).
Its answer, Luckstep, is a made-up Pokémon defined in `src/game/birthday.ts`
and added to `POKEMON` only on that path. Its art lives in
`src/resources/images/birthday/`, outside the polygons/artwork/pieces globs,
so the normal game, Dex and `/<slug>` previews never see it. Nothing is
persisted or submitted; Stats opens a "Happy Birthday" popup instead, and a
win plays Happy Birthday (`playBirthdayJingle`) with `Confetti`. Source art:
`scripts/figma/birthday/luckstep.svg`. It's outside `scripts/figma/`'s
top level, so `build-pieces.mjs` skips it.

### The backdrop and the starburst

- **Red lines** — page background on `.eyecatch`, generated by
  `build-eyecatch.mjs`. Their vanishing point is *outside* the SVG, so only
  near-parallel lines are on screen. Every line spans the full visible depth;
  one ending mid-screen shows as a hard cut.
- **The starburst** — a hand-drawn designer asset
  (`src/resources/images/assets/Starburst.svg`), placed by `PuzzleImage`. The
  white outline and offset shadow are baked into the SVG — which also means
  the grey face's centre is NOT the SVG's centre (the shadow pads the
  bottom-right); the puzzle-art overlay carries a translate compensating for
  that. It sizes itself as the largest square that fits the space between top
  bar and bottom controls (`fit-square` container-query units), which is what
  keeps the whole game on one screen at any height.

Everything visual the design mockups reference (tab icons, Dex box states,
logo, palette) lives in `src/resources/images/assets/` — designer-exported,
never generated. Several filenames contain spaces: quote them in CSS `url()`s.

Clue-stage filters go on the `<img>`, never a wrapper, so the starburst behind
it stays unfiltered. Polygon PNGs **must** have transparent backgrounds for the
silhouette stage to work.

### The tab drawer

Help and the Dex share one left-edge drawer (`SideTabs`): the ?/pokeball tabs
are attached to the sliding panel's right edge, so closed they poke out of the
screen edge and open they ride beside the panel. The Dex's unreleased boxes
appear only in dex-number view — calendar view stops at today so nobody
scrolls through empty future boxes.

## Deployment

Vercel, configured in `vercel.json`. The SPA rewrite there is load-bearing —
`/gengar` and `/08-17-2026` are read from the path but don't exist on disk, so
without it every such URL 404s in production while working fine in dev (Vite
falls back to index.html on its own). Test path routes against `npm run preview`
rather than `npm run dev` when touching anything routing-related.

## Fonts

Pokemon Classic (all text — the wordmark is now `assets/Logo.svg`) is bundled
at `src/resources/fonts/` and declared with `@font-face` — it must not rely on
a system install. Nothing loads from Google Fonts; the only third-party
runtime requests are the global-results calls to Supabase.

It ships a single 400 weight; bolding only triggers faux-bold smearing, so
text must stay at `font-normal`.

Pokemon Classic's © maps to an unrecognisable custom glyph, so `.glyph-pixel`
renders that character in a bundled Press Start 2P subset out of
`press-start-2p-copyright.woff2` — the whole file is just the © glyph
(~2 KB); re-subset with `pyftsubset --unicodes=…` to add more.

Its `@` was a placeholder box too; that one is fixed in the font itself.
`python3 scripts/patch-font-at.py` draws a pixel `@` (the bitmap is in the
script) straight into `pokemon-classic.woff2`. It is idempotent and
byte-identical on re-runs. Re-run it if the font file is ever replaced.

## Assets are vendored deliberately

Reveal images (~28 MB) were downloaded rather than hotlinked from
`raw.githubusercontent.com`. Only slugs with a polygon need one, which is why
`fetch-artwork.mjs` iterates the polygons directory rather than `pokemon.json`.
The images are Nintendo/Game Freak assets mirrored by the community PokeAPI
sprite repo — fine for something personal, worth a thought before anything
public.

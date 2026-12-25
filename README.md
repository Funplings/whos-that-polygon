# Who's That Polygon?

A daily guessing game: a Pokémon rendered as a low-poly vector shape, three
guesses to name it. Everyone gets the same puzzle on the same day.

Each wrong guess reveals a little more of the artwork:

| Guess | Clue |
| ----- | ---- |
| 1 | Shadow (pure black) |
| 2 | Grayscale |
| 3 | Full color |

The game is a static front-end — React + TypeScript + Vite, styled with
Tailwind v4. The Pokémon list is committed as static data and progress lives in
`localStorage`. The one backend is a small Supabase table for the end-of-game
"everyone's results" tally (schema in `supabase/schema.sql`).

## Getting started

```bash
npm install
```

```bash
npm run dev
```

Use `npm test` for the puzzle regression tests and `npm run lint` for Oxlint.
`npm run build` typechecks and builds the app. `npm run preview` serves that build.

## How it fits together

```
src/
  game/          Game logic, no React except useGame
    polygons.ts  Auto-discovers the puzzle art via import.meta.glob
    artwork.ts   Same, for the downloaded reveal images
    puzzle.ts    Date -> puzzle resolution, URL preview overrides
    pokemon.ts   Search, name normalization, guess matching
    useGame.ts   Guess state, clue stage, persistence
    types.ts     Shared types + MAX_GUESSES
  components/    Presentational; PuzzleImage applies the clue-stage filters
  data/
    pokemon.json The guessable list (generated, committed)
    puzzles.json Start date + hand-picked opening order
  resources/images/polygons/*.png   One file per puzzle
  resources/images/artwork/*.png    Reveal image per puzzle (downloaded)
  lib/storage.ts localStorage wrapper (safe in private mode)
```

### Adding Pokémon from Figma

The usual route. The designer's Figma file keeps every Pokémon inside the
**Mons** group, one **Gen N** frame per generation, each Pokémon a group named
by its exact slug (`charizard-mega-x`, not "Mega Charizard X") holding its
shapes. One export of that group feeds both the puzzle images and the
Split/Join pieces.

1. **Export Mons from Figma.** In the Layers panel select the **Mons** group.
   In the right sidebar under **Export**, click **+**, set it to **SVG** at
   **1x**, open the export settings (the **…** beside it) and tick **Include
   "id" attribute**. Click **Export Mons** and save it over
   `scripts/figma/mons.svg`.

   Both settings matter. Without the ids the script can't tell which shapes
   belong to which Pokémon, and a scaled export mangles every shape with a
   stroke. That rules out the Figma MCP's download, which caps large frames
   at 4096px.

2. **Render the new Pokémon.** `--add` makes the puzzle PNG
   (`polygons/<slug>.png`) and its pieces (`pieces/<slug>/`):

   ```bash
   node scripts/build-pieces.mjs --add shiinotic
   ```

   Name several slugs at once, or none to rebuild everything (about a minute
   and a half). Existing puzzle PNGs are never overwritten. A misspelled slug
   prints `!! not in the export`. Without `--add`, new art is skipped and
   listed at the end.

3. **Fetch its reveal image:**

   ```bash
   node scripts/fetch-artwork.mjs
   ```

4. **Give it a day.** Append the slug to the end of `order` in
   `src/data/puzzles.json`. Adding it anywhere else pushes back every later
   day, and a day that has already happened would change for everyone who
   played it.

5. **Check it.** Run the orphan check below, then play it locally at
   `http://localhost:5173/<slug>`, or at `/MM-DD-YYYY` for its scheduled day.
   Neither submits a result.

If existing art changes in Figma, re-export and run
`node scripts/build-pieces.mjs <slug>` to refresh its pieces. Its puzzle PNG
stays as it was, so delete `polygons/<slug>.png` first and use `--add` if the
puzzle should change too.

### Adding a puzzle by hand

Drop `charizard.png` into `src/resources/images/polygons/`. That's the whole
step. `polygons.ts` globs the directory at build time, so the filename minus
`.png` becomes the answer slug. There's no manifest to update.

**The filename must exactly match a `name` in `pokemon.json`.** Nothing enforces
this, and a mismatch fails silently but badly: the scheduler picks answers from
the art on disk, while guesses can only ever produce slugs from the Pokémon
list. Art with no matching entry becomes an unwinnable puzzle on whatever day it
comes up. To check:

```bash
node -e "const n=new Set(require('./src/data/pokemon.json').map(p=>p.name));const f=require('fs').readdirSync('src/resources/images/polygons').filter(s=>s.endsWith('.png')).map(s=>s.slice(0,-4));console.log(f.filter(s=>!n.has(s)).join('\n')||'no orphans')"
```

Export cropped to the drawing, around 1000px on the longest side, with a
transparent background. Exact dimensions don't need to match between puzzles —
`PuzzleImage` renders each one with `object-contain` in a square box, so every
puzzle is scaled to fit by its longest side and centered at a uniform size.

The transparent background is the one hard requirement: the first clue stage is
a `brightness(0)` filter, which turns opaque pixels black and leaves
transparent ones alone. An exported-on-white PNG would render as a solid black
square instead of a silhouette.

Then fetch its reveal image (see below) — the new puzzle works without this, but
falls back to loading that one image from GitHub at runtime.

## The eyecatch backdrop

The page sits on a recreation of the "Who's That Pokémon?" eyecatch: two fields
of concentration lines (集中線 / *shūchūsen*), cyan converging on the puzzle and
red anchored at the bottom-right corner. Both are SVGs generated by:

```bash
node scripts/build-eyecatch.mjs
```

They're generated rather than written as CSS gradients because a
`repeating-conic-gradient` repeats a fixed angular period — every spike in a
cycle is identical, so length variation has to be faked through brightness
falloff and the pattern visibly repeats. In the SVG each spike is its own
polygon, so length, width, start radius, angle, colour and opacity are
independently random per spike, and the radial fade is baked into the file.

Output is seeded, so re-running reproduces the same burst byte for byte. Change
a burst's `seed` to draw a different one; the other knobs (`count`, `lenMin` /
`lenMax`, `baseMin` / `baseMax`, `fadeOuter`) are at the bottom of the script.

Two failure modes worth knowing if you retune it. If the spikes all start at the
same radius they either fuse into a hard-edged solid wedge (radius too small for
the combined base widths) or leave a visible circular hole (radius too large) —
`innerR`/`innerRMax` stagger them across a band to avoid both. And if `fadeOuter`
stops well short of the viewBox edge, the mask's own circle shows up as an arc
across the page.

## Reveal images

When a game ends, `ResultReveal` shows the official artwork. Those images live
in `src/resources/images/artwork/` and are committed, so the game serves its own
assets instead of hotlinking `raw.githubusercontent.com` on every reveal:

```bash
node scripts/fetch-artwork.mjs
```

Only *answers* need artwork and an answer must have a polygon, so this fetches
one image per polygon (~376, 28 MB) rather than one per list entry (~1,278, 45 MB).
Existing files are skipped, so re-running after adding a puzzle downloads just
the new one. Downloads are resampled to 320px — 2× the 160px the reveal renders
at — using `sips`, which ships with macOS; elsewhere the full-size file is kept.

`officialArtUrl` prefers the local copy and falls back to the CDN, so a puzzle
added before running the script still works. The images are Nintendo / Game
Freak / The Pokémon Company assets mirrored by the community PokeAPI sprites
repo, which is worth knowing before publishing this anywhere public.

### Puzzle scheduling

`puzzles.json` holds a `startDate` and an `order` that spells out the whole
schedule, one slug per day. Day *n* after the start date uses `order[n]`.
Once the list runs out it cycles from the top, so a polygon that isn't in
`order` is never played. Same day, same puzzle, no server involved. Puzzles
roll over at midnight **Eastern** time, so everyone is on the same one.

The first guess saves the answer alongside the guesses. If a schedule edit
changes that date, the game and Dex keep the puzzle the player started.
New players, date previews and shared link images use the published schedule.
The app skips submitting an older version's guesses to the day's tally.

### Previewing a specific Pokémon

Handy for checking new art without waiting for its day:

```
http://localhost:5173/?pokemon=mr-mime
http://localhost:5173/gengar
```

Preview games skip the rules modal and are never persisted, so every reload
starts fresh. A slug with no polygon falls back to today's puzzle with a hint.

### Checking the schedule

A date in the URL plays that day's scheduled puzzle — written `MM-DD-YYYY`:

```
http://localhost:5173/08-17-2026
http://localhost:5173/?date=08-17-2026
```

Both forms occupy the same path segment as the Pokémon preview above, so a
date-shaped URL is read as a date and anything else as a slug. Impossible dates
(`02-30-2026`) are rejected and fall through to the slug path, which lands on
today's puzzle with a "not found" hint.

Like previews, these never touch storage — they neither read your real progress
nor write results for days you haven't played.

## Deployment

Configured for Vercel in [`vercel.json`](vercel.json). Import the repo and it
builds with no further setup — `npm run build` into `dist`.

The part that isn't optional is the SPA rewrite:

```json
"rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
```

The app reads its own path for `/gengar` and `/08-17-2026`, but those paths
don't exist on disk — without the rewrite the host returns 404 for every one,
including any link someone shares. Vercel checks the filesystem before applying
rewrites, so hashed assets are still served directly rather than swallowed by
the catch-all.

Assets get a one-year immutable cache header. Vite gives each changed file a
new URL. Both the homepage middleware and `index.html` send `no-store` so
each visit picks up the bundle containing the current schedule.

Two things worth knowing before going live:

- **The build is ~39 MB** across ~750 files, nearly all of it the committed
  polygon and reveal images. Fine for static hosting, but it's why deploys
  aren't instant.
- **Jost loads from Google Fonts at runtime** — the one remaining third-party
  request. Self-hosting the woff2 the way Pokemon Solid is bundled removes it.

Nothing is hardcoded to a domain: the share text builds its URL from
`window.location.origin`, so it picks up the deployed address automatically.

## The Pokémon list

`src/data/pokemon.json` is ~1,280 entries:

| Field | Meaning |
| ----- | ------- |
| `name` | PokeAPI slug — the answer key, and the polygon's filename |
| `displayName` | What the search bar shows |
| `id` | National Dex number. **Forms share their species' id** |
| `artId` | Variety id — unique per form. Names the reveal image |
| `art` | Optional full URL, for forms with no official artwork |
| `gen` | Generation the entry debuted in — a form's own debut, not its species' |

The `id` / `artId` split matters. Mega Charizard X and Charizard are both id 6,
so keying the reveal image off `id` would show plain Charizard for every Mega,
regional, and Gigantamax form in the list — roughly a third of it. `artId` (6 vs
10034) is what the artwork files are actually named after.

It’s generated by a one-time script that pulls from PokeAPI and curates the
result — dropping forms that make poor puzzles (Pumpkaboo sizes, Furfrou trims,
cosmetic Pikachus, Totem forms) and displaying default varieties under their
plain species name, so `deoxys-normal` shows up as just "Deoxys":

```bash
node scripts/build-pokemon-list.mjs
```

`pokemon.json` is generated, not hand-maintained — a re-run overwrites it
wholesale, so edits made directly to the JSON silently disappear. Curation
intent belongs in the script instead:

| Map | Effect |
| --- | ------ |
| `BLOCKLIST` | Drops a form entirely |
| `RENAMES` | Files an entry under a different slug (to match its art) |
| `DEFAULT_SUFFIXES` | Shows a default variety under its plain species name |
| `FORM_LABELS` / `SPECIAL_NAMES` | Fix up display text |
| `ART_IDS` / `ART_URLS` / `HOME_FALLBACK` | Override the reveal image |

Change the rule, re-run, and diff the result.

### Checking the reveal images

PokeAPI adds forms before it adds their artwork, so a newly generated entry can
point at a file that doesn't exist — the reveal then renders a broken image with
no error anywhere. After regenerating, sweep every URL:

```bash
node -e "const d=require('./src/data/pokemon.json'),B='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork';(async()=>{const bad=[];await Promise.all(d.map(async p=>{const u=p.art||\`\${B}/\${p.artId}.png\`;const r=await fetch(u,{method:'HEAD'});if(!r.ok)bad.push(\`\${p.name} -> \${r.status}\`)}));console.log(bad.join('\n')||'all '+d.length+' reveal images OK')})()"
```

Anything that 404s needs an entry in `HOME_FALLBACK` (its 512px HOME render) or
an explicit `ART_URLS` URL.

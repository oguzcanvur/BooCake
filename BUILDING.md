# Building BooCake from source (v1.0)

BooCake is a browser game written in TypeScript with the Phaser game framework, bundled with Vite. No game editor is used: every scene is code (`src/scenes/`).

## What you need

| Tool | Version used | Notes |
|------|--------------|-------|
| Node.js | 24.18 | https://nodejs.org (LTS 24 or newer) |
| npm | 11.16 | comes with Node.js |

The exact library versions are pinned in `package-lock.json`.

| Library | Version | What it is for |
|---------|---------|----------------|
| `phaser` | 4.2.1 | game framework |
| `@supabase/supabase-js` | 2.119 | online leaderboard and two-device play |
| `@fontsource/fredoka` | 5.3 | the Fredoka font |
| `typescript` | 7.0 | type checking |
| `vite` | 8.3 | dev server and bundling |

## Build steps

```
npm ci            # installs the exact library versions from package-lock.json
npm run dev       # play while editing: http://localhost:5173
npm run build     # type check + bundle + single file
```

`npm run build` writes:
- **`dist/BooCake.html`**: the whole game in one file (pictures, sounds and font are embedded). Double-click it to play. This is the file in the build package.
- `dist/index.html` and `dist/assets/`: the same game as separate files (used for the GitHub Pages site).

To check the types only: `npm run typecheck`.

## Where things are

- `src/data/gameConfig.ts`: every gameplay number (nights, goals, times, prices, league and two-player settings).
- `src/scenes/`: one file per screen. `NightScene.ts` is the main game.
- `src/objects/`: customers, ovens, stations, cupcake drawing.
- `src/systems/`: save file, league, seeded random numbers.
- `src/net/`: online features (Supabase): two-device rooms and the leaderboard.
- `src/text.ts`: every text the player reads (English).
- `src/assets/`: pictures, particles and sounds.
- `supabase/leaderboard.sql`: the database side of the online leaderboard.
- `tools/make-single.mjs`: the script that packs everything into `BooCake.html`.
- `docs/`: design documents. `CLAUDE.md` holds the team's running design and technical notes.

## Online features (optional)

The Leaderboard and Play together use a free Supabase project. Its address and *publishable* key are in `src/net/coop.ts`. A publishable key is meant to be public, so no private credentials are in this package.

To use your own Supabase project:
1. Create a project on supabase.com.
2. Put its URL and publishable key in `src/net/coop.ts`.
3. Run `supabase/leaderboard.sql` once in the project's SQL Editor.

The game works without them: only these two extras then say they cannot connect.

## External assets

All third-party assets are included and may be redistributed: Kenney packs (CC0) and the Fredoka font (SIL OFL, installed by npm). See `CREDITS.md`. Nothing has to be downloaded separately except the npm libraries above.

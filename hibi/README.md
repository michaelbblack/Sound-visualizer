# Hibi

A small habit tracker ("hibi" is Japanese for "day by day"), made to live on an iPhone Home Screen.
It is unrelated to the sound visualizer in the rest of this repository; it just lives in this folder.

- **Today**: type a ritual once, then tap it each day. The last seven days sit above the list, each with a small coloured tick for every ritual done that day; tap a day to fill in one you forgot.
- **Journal**: six months as a field of dots, plus a page per ritual with its streak, a month calendar, which weekdays it happens on and what time of day.
- Feedback on every tick (animation, a soft note, a haptic tick on iPhone), a ceremony when the day is complete, milestones for streaks and totals, and the odd unprompted flourish.
- `/k/<key>/notes` is a separate page for leaving short notes that appear, one a day, after a tick.

## How it is put together

| File | What it is |
| --- | --- |
| `src/server.ts` | Bun server: pages, API, icons. Postgres through `Bun.sql`. |
| `src/page.html`, `src/app.css`, `src/app.js` | The app. CSS and JS are inlined into the page at build time. |
| `src/notes.html`, `src/landing.html`, `src/sw.js` | Notes page, the page at `/`, and the offline fallback. |
| `src/icon.svg`, `src/icon-180.png` | Icon. `node tools/make-icon.mjs` re-renders the PNG from the SVG. |
| `build.ts` | Produces `dist/function.ts`: the server with the pages embedded. |

Each tracker is a "space" behind an unguessable key in the URL (`/k/<key>/`), so the link is the login.
The client applies every change locally, queues it, and replays the queue until the server has it, so it
keeps working with no connection. A day runs from 3 am to 3 am.

## Build, run, deploy

```sh
bun hibi/build.ts                                   # writes hibi/dist/function.ts
DATABASE_URL=postgres://... PORT=3000 bun hibi/dist/function.ts
```

It runs on Railway in the project `hibi`: the service `web` is built from this folder with `hibi/Dockerfile`
(root directory `/hibi`, watching `/hibi/**`), next to a `Postgres` service. A push that touches `hibi/`
on the branch the service follows redeploys it. `/healthz` answers once the database is reachable.

Variables on `web`: `DATABASE_URL` (required); `SEED_KEY`, a 16 to 40 character key for one space that is
created at startup if missing, so its link (`/k/<SEED_KEY>/`) can be handed out up front; and `MAX_SPACES`
(default 25), the cap on how many spaces exist before the "Begin" button at `/` stops making new ones.

`build.ts` also keeps the output under 96 KB, the size limit of a Railway Function, so the same file could
be pasted into one instead.

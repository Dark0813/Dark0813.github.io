# CITY LIFE RP ONLINE

A playable 3D open-world city-life roleplay game for the browser: React + Three.js/React Three Fiber
client, Express + Socket.IO authoritative server, PostgreSQL + Prisma persistence, JWT authentication
and a completely separate administrator console at `/admin`.

> **Honesty note.** This repository is a working, tested build of the game, not a mock-up: the server
> owns all state, the database is real, and the administrator API is enforced server-side. It is also
> **not finished**. Areas that are simulated, simplified or still missing are listed explicitly in
> [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md), and the placeholder art situation is
> described in [docs/ASSETS.md](docs/ASSETS.md). Everything else in this README has been executed.

---

## 1. What is in the box

| Area | Summary |
| --- | --- |
| World | Deterministic 6×6 block city (~1.1 km across) generated from one shared source: Downtown, Residential, Industrial, Suburban, Airport, Harbor, parks, roads, crossings, street lights, trees, POI buildings |
| Character | Third-person controller, walk/run/jump/sit/emotes, procedural character meshes with per-player colors |
| Vehicles | 12 catalogue models, ownership, lock, enter/exit, engine/headlight/brake behavior, fuel and condition, proximity checks on the server |
| Multiplayer | Socket.IO rooms, 20 Hz snapshot broadcast, client interpolation, chat (global/local/whisper/job/system), player list, reconnection, server capacity from settings |
| Economy | Cash + bank wallets, deposit/withdraw/transfer, ledger for every movement, salary, mission rewards, purchases, loans, player-to-player trades |
| Jobs | 11 seeded professions with server-generated missions (taxi, delivery, truck, mechanic, police, fire, medic…), pickup → delivery flow, single payout enforced by DB transaction |
| Housing | 10 seeded properties, buy/rent, interior scenes, per-property storage |
| Phone | Bank, messages, contacts, map, vehicles, property, jobs, news, settings apps wired to real endpoints |
| Admin | 12-section dark console (`/admin`): live KPIs, time series, players/moderation, economy + anomaly watchlist, servers, vehicles, jobs, properties, items, reports, announcements, immutable audit log, game settings |
| Security | Argon2/bcrypt hashing, access + rotating refresh tokens in httpOnly cookies, RBAC (SUPER_ADMIN/ADMIN/MODERATOR/SUPPORT), zod validation on every route, rate limits, socket event authorization, movement validation, audit trail for every privileged action |

### Screenshots (captured from this build in Chromium)

![Korean sign-in screen](docs/screenshots/login-ko.png)

*Korean sign-in. The EN / 한국어 switcher is in the top-right corner of every pre-game screen, the
pause menu and the phone settings.*

| Screen | Image |
| --- | --- |
| Server browser | [servers-ko.png](docs/screenshots/servers-ko.png) |
| In-game HUD, chat, minimap, announcement | [game-ko.png](docs/screenshots/game-ko.png) |
| Pause menu (10 panels) | [menu-ko.png](docs/screenshots/menu-ko.png) |
| Smartphone OS | [phone-ko.png](docs/screenshots/phone-ko.png) |
| Admin console — players (live PostgreSQL data) | [admin-players.png](docs/screenshots/admin-players.png) |
| Player account opening `/admin` | [admin-denied.png](docs/screenshots/admin-denied.png) |
| Phone browser with the touch controls | [mobile-joystick.png](docs/screenshots/mobile-joystick.png) |

---

## 2. Requirements

- **Node.js ≥ 20.11** (tested on Node 22)
- **PostgreSQL 14+** — either your own instance, the bundled local one (`npm run dev:db`, no Docker
  needed; used during development), or the `docker-compose.yml` stack
- Optional: Docker + Docker Compose for the containerized deployment

The build intentionally uses **no paid or license-encumbered assets**. All geometry and textures are
generated procedurally at runtime; see [docs/ASSETS.md](docs/ASSETS.md) for how to drop in real GLTF
models.

---

## 3. Quick start (local development)

```bash
cd city-life-rp
npm install

# 1) environment
cp .env.example .env
#    - set JWT_ACCESS_SECRET / JWT_REFRESH_SECRET to long random strings
#    - leave DATABASE_URL as-is when using the bundled local database

# 2) database (choose one)
npm run dev:db          # bundled PostgreSQL on 127.0.0.1:5432 (data in .pgdata/)
# ...or: docker compose up -d postgres

# 3) schema + demo content
npm run db:deploy       # apply migrations (or db:migrate in development)
npm run db:seed         # vehicles, jobs, items, properties, servers, settings

# 4) bootstrap the administrator (password comes from .env, never from code)
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='a-long-password' ADMIN_NICKNAME=CityAdmin npm run admin:create

# 5) everything at once: database check, migrations, seed, API, Vite
npm run dev
```

Then open:

- Game: <http://localhost:3000>
- Admin console: <http://localhost:3000/admin>
- API health: <http://localhost:4000/api/health>

`run.sh` (Linux/macOS) and `run.bat` (Windows) wrap the same steps.

### Running the pieces separately

```bash
npm run dev:api     # API + Socket.IO on :4000
npm run dev:web     # Vite on :3000 (proxies /api and /socket.io to :4000)
```

The Vite dev server proxies both HTTP and WebSocket traffic, so cookies stay first-party and the
client talks to `/api` and `/socket.io` on the same origin.

**Previewing through a tunnel.** Vite only answers hostnames on its allow-list; any other Host gets a
`403 Blocked request`, which renders as a blank page. When exposing the dev server through a preview
tunnel, start it with the tunnel domain instead of editing `vite.config.ts`:

```bash
__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=".your-tunnel-domain" npm run dev:web
```

A leading dot allows every subdomain of that domain, and several entries can be comma-separated.
`localhost` and raw IPs are always allowed.

---

## 3b. Deploying (single container)

In production the API serves the built client from `frontend/dist`, so REST, Socket.IO and `/admin`
all run behind one origin.

```bash
# whole stack (postgres + api + nginx) on :8080
docker compose up -d --build

# or one self-contained image that also serves the client on :4000
docker build -f docker/Dockerfile.allinone -t city-life-rp .
docker run -p 4000:4000 \
  -e DATABASE_URL='postgresql://user:pass@host:5432/citylife' \
  -e JWT_ACCESS_SECRET='<long random string>' \
  -e JWT_REFRESH_SECRET='<long random string>' \
  city-life-rp
```

The container runs `prisma migrate deploy`, seeds empty catalogues, upserts the administrator from
`ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NICKNAME`, then starts the API on `$PORT`.

A [Render](https://render.com) Blueprint is included as `render.yaml` in the repository root: it
creates the Docker web service and a managed PostgreSQL database, generates both JWT secrets, and
only asks for `ADMIN_PASSWORD`. `PUBLIC_APP_URL` and `CORS_ORIGINS` default to the platform's
public URL (`RENDER_EXTERNAL_URL`), so no manual value is required on Render.

---

## 4. Environment variables

All variables are documented in `.env.example`. The important ones:

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP/Socket.IO port of the API (default `4000`) |
| `PUBLIC_APP_URL`, `CORS_ORIGINS` | Allowed browser origins for CORS and generated links |
| `DATABASE_URL` | PostgreSQL connection string used by Prisma |
| `REDIS_URL` | Optional. Not required: hot state lives in memory and persists to PostgreSQL |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Signing keys — must be long random strings |
| `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL` | Token lifetimes in seconds |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NICKNAME` | Used **only** by `npm run admin:create` |
| `DEFAULT_MAX_PLAYERS` | Seed value for per-server capacity (editable in `/admin`) |
| `STARTING_CASH`, `STARTING_BANK` | Seed values for new characters |
| `SMTP_*` | Real email delivery for verification / password reset. Without SMTP the token is returned in the API response in development only |

Secrets are never logged and the administrator password is never hardcoded: `create-admin.mts` refuses
to run when `ADMIN_PASSWORD` is empty or a known weak default.

---

## 5. Project layout

```
city-life-rp/
  frontend/src/
    admin/            # navigation shell + 12 admin sections (separate from the game UI)
    game/
      engine/         # Canvas, environment, post-processing, quality tiers
      world/          # city meshes, procedural textures, traffic, interiors
      player/         # local controller, remote players, character mesh
      vehicles/       # vehicle rendering + driving
      camera/ audio/ physics/ state/
    pages/ ui/ stores/ services/ lib/
  backend/src/
    auth/ players/ economy/ vehicles/ jobs/ housing/ inventory/
    chat/ social/ multiplayer/ admin/ reports/
    database/ http/ security/ config.ts
  shared/src/         # city generator, DTO types, zod schemas, constants (imported by both sides)
  prisma/             # schema, migrations, seed
  scripts/            # start-dev, dev-db, create-admin, smoke
  tests/              # Vitest unit tests
  docker/             # Dockerfile.api, Dockerfile.web, nginx.conf
```

`shared/` is the contract: the client renders the same deterministic city the server validates
against, and both parse the same zod schemas.

---

## 6. Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Full development stack (DB check → migrate → seed → API → Vite) |
| `npm run dev:db` | Start the bundled PostgreSQL |
| `npm run dev:api` / `npm run dev:web` | Run API or client alone |
| `npm run build` | Production client build (`frontend/dist`) |
| `npm run typecheck` | `tsc --noEmit` for backend and frontend |
| `npm test` | Vitest unit tests (city generator, schemas, formatting) |
| `npm run smoke` | 54-check end-to-end test against a running API (needs an admin in `.env`) |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:reset` | Prisma workflows |
| `npm run admin:create` | Create/repair the bootstrap administrator |
| `docker compose up --build` | PostgreSQL + API + Nginx-served client |

---

## 7. Languages (English / 한국어)

The game UI ships in **English and Korean**. The chosen language is stored per browser
(`citylife.language`), defaults to Korean when the browser locale is `ko`, and is switchable at any time
from the sign-in header, the character creator, the ESC pause menu, the phone Settings app and the
game Settings panel. Switching re-renders the UI subtree only — the running 3D session is untouched.

- Dictionary: `frontend/src/i18n/messages.ts` (identical key sets; Vitest asserts parity and matching
  interpolation variables).
- API: `t('key', { variable })` plus `useLanguage` / `useUiLanguage` in `frontend/src/i18n/index.ts`.
- Out of scope by design: database-authored content (job, item, property and server names,
  announcements, moderation notes) stays in the language it was written in, and API validation errors
  are returned in English. The `/admin` console is staff-facing and remains English-only.
- Korean typography: the HUD style uses wide letter-spacing for Latin labels, which reads badly on
  Hangul syllables ("롤 플 레 이"). `frontend/src/index.css` neutralises the tracking utilities whenever
  `<html lang="ko">`, and `App.tsx` keeps the document language in sync with the chosen UI language.
- To add a language, copy `en` in `messages.ts`, translate the values, and register the table in
  `frontend/src/i18n/index.ts`.

---

## 7a. Graphics, presets and performance

Four presets (`Low`, `Medium`, `High`, `Ultra`) are in **Settings → Graphics**. `Medium` is the
default; `Ultra` adds bloom, higher shadow resolution and a larger draw distance.

- **Automatic downgrade.** For the first few seconds the client measures its own frame rate and, if
  it cannot reach ~24 fps, switches to `Low` and tells the player. It runs once per session, so a
  manual choice later is respected.
- **URL override.** `?quality=low|medium|high|ultra` pins a preset for that session (handy for
  comparing or benchmarking); it also disables the automatic downgrade.
- **What the client does to stay smooth:** no post-processing chain at all unless bloom is on
  (bloom runs at half resolution), the shadow map refreshes every fourth frame instead of every
  frame, POI names are billboard sprites instead of per-frame DOM overlays, buildings beyond 340 m
  are skipped (fog hides them anyway), vehicle and prop materials are shared so the GPU keeps one
  program per paint colour, and `Low` renders at a reduced device pixel ratio.

## 7b. Touch controls and screen orientation (phones and tablets)

The game is designed for landscape. A web page cannot rotate a phone on its own, so the client
handles it in three layers:

1. **Landscape prompt.** When a touch device is held upright in the game view, an overlay asks the
   player to turn the phone. Its button requests fullscreen and calls
   `screen.orientation.lock('landscape')`, which works in Android Chrome; iOS Safari has no
   orientation lock, so there the player simply rotates.
2. **Installable manifest.** `frontend/public/manifest.webmanifest` declares
   `"orientation": "landscape"`, so adding the site to the home screen (PWA) always opens it in
   landscape on Android.
3. **Landscape-aware HUD.** The desktop HUD (chat box, minimap, key hints, metrics panel) is chosen
   by `useDesktopLayout()` — pointer type plus width *and* height — instead of a width breakpoint,
   so a 844×390 phone gets the compact touch HUD with the joystick, and the controls shrink a little
   below 430 px of height.

## 7c. Touch controls detail

The game is keyboard-first, but phones and small screens get a playable touch layer
(`frontend/src/ui/TouchControls.tsx`, hidden at `sm` and above):

- **Left stick** — movement; the same eight direction keys the keyboard produces are written into
  `keyState`, so walking, running and vehicle steering all reuse one code path.
- **E / F** — the interact and enter/exit-vehicle actions, identical to the keyboard bindings.
- **Jump** — hold for a jump and for the vehicle handbrake (it maps to `Space`).
- **Run** — a latched toggle that maps to `Shift`.
- **Drag anywhere else on the canvas** — rotates the third-person camera instead of pointer lock,
  which touch browsers do not support.

The HUD collapses to a compact player card, a player-count/clock chip and these controls below the
`sm` breakpoint; chat, minimap and the key legend stay desktop-only.

---

## 8. Multiplayer model

- The server is authoritative. A client never creates players, money, missions or vehicles.
- `join` validates the session, the server row, bans, maintenance mode and capacity, then spawns the
  character at its persisted position (or the plaza spawn).
- Movement input is validated (speed ceiling, world bounds, interior bounds) before the server adopts
  a position; violations are corrected, not trusted.
- Snapshots are broadcast at 20 Hz per room; clients interpolate remote players and vehicles.
- Chat is rate limited and stored; whisper/SMS are REST because they must survive disconnects.
- Reconnection re-authenticates with a refresh token, and the socket re-joins with a fresh ticket.
- Capacity comes from `GameSettings.maxPlayersDefault` and each `GameServer.maxPlayers`; admins change
  it live in `/admin → Servers`.

---

## 8b. Sign-in identifiers

The sign-in field accepts either a full email address or a bare handle. A handle without `@` is
resolved to the internal `@citylife.local` namespace, so an administrator created with
`ADMIN_EMAIL=JUNG@citylife.local` signs in by typing `JUNG`. Registration still requires a real
email address.

---

## 9. Administrator console

`/admin` is a separate React shell (dark, sidebar-driven, no game HUD). It requires a session with a
non-`PLAYER` role:

- **Server-side enforcement.** Every `/api/admin/*` route runs `authenticate` + `requireRole`; hiding
  navigation is never the boundary. A player who loads `/admin` gets a 403 from the API and an
  "Access denied" screen.
- **Audit log.** Economy adjustments, bans/unbans/kicks/force-logouts/renames/notes, server edits,
  restarts, broadcasts, report resolutions, announcement changes, catalogue changes and settings
  updates are appended with admin id, role, target, before/after payload, reason, IP and timestamp.
  There is no delete or update endpoint for audit rows.
- **Live data.** KPIs and charts read PostgreSQL and the in-memory room registry, not fixtures.
- **Dangerous actions require a reason.** The UI will not submit without one, and the server rejects
  requests without it.

---

## 10. Security summary

- Passwords hashed with bcrypt/Argon2; no plaintext, no hardcoded admin password.
- Short-lived access tokens + rotating refresh tokens in httpOnly, SameSite cookies; refresh reuse
  revokes the family.
- RBAC on REST and on socket events; every privileged mutation writes an audit row.
- zod validation on request bodies/query strings; Prisma parameterizes SQL.
- Rate limits on auth, chat, reports and economy mutations.
- Economy operations run inside `prisma.$transaction` with balance checks so a payout cannot be
  duplicated or overdrawn.
- Helmet security headers, explicit CORS allow-list, input length caps, and no secrets in logs.

---

## 11. Status and limitations

The authoritative, per-feature status table lives in
[docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md). Read it before judging the build.
Highlights:

- **Verified by automation:** backend + frontend typecheck, production build, 54-check E2E smoke test,
  Vitest unit tests, migrations and seed against a real PostgreSQL.
- **Simulated / simplified:** custom kinematic collision instead of a full Rapier integration;
  ambient NPC traffic is client-side scenery (it is not synchronized game state); weather and
  day/night are visual; furniture placement inside owned homes is not implemented.
- **Browser-verified once (Chromium, 2026-11-26):** Korean and English sign-in, server browser,
  socket join into a live room, 3D city render, HUD/chat/minimap, pause menu, smartphone, admin
  RBAC denial and the admin console's sections. Keyboard movement, pointer lock and audio were not
  exercised, and no sustained 30-player load test was run.

---

## 12. License / assets

All code in this repository is original. All 3D meshes and textures are generated at runtime from
procedural geometry and canvas drawing, so there are no third-party asset licenses to honour and no
copyrighted models (no real car brands, no ripped game assets). Replacing the procedural models with
licensed GLTF files is described in [docs/ASSETS.md](docs/ASSETS.md).

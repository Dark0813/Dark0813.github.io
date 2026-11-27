# Implementation status — CITY LIFE RP ONLINE

This document is deliberately conservative. A feature is only marked **Verified** when it was
executed in this repository and the result was observed. Everything else is labelled as partial,
simulated, or missing.

Last verification run: 2026-11-26, on Node 22 / Linux, PostgreSQL 16 (embedded), plus one manual
pass in Chromium (cloud browser, software WebGL) covering both languages and the admin console.

---

## 1. Automated verification actually executed

| Check | Command | Result |
| --- | --- | --- |
| Backend typecheck | `npx tsc -p backend/tsconfig.json --noEmit` | exit 0 |
| Frontend typecheck | `npx tsc -p frontend/tsconfig.json --noEmit` | exit 0 |
| Production build | `npm run build` | exit 0, `frontend/dist` emitted |
| Database migration | `prisma migrate deploy` (migration `20261126141748_init`) | applied to real PostgreSQL |
| Seed | `npm run db:seed` | 12 vehicles, 11 jobs, 14 items, 10 properties, 3 servers, settings |
| E2E smoke | `npm run smoke` | **54 passed, 0 failed** |
| Unit tests | `npm test` (Vitest) | 11 passed (city generator, schemas, EN/KO dictionary parity + interpolation) |
| API liveness | `GET /api/health` | 200 |
| Browser pass (Chromium, software WebGL) | manual: sign in → server browser → live socket session → 3D render → pause menu → phone → `/admin` | see §1b |

Smoke coverage (all against the live API + Socket.IO server): registration, duplicate-email and
weak-password rejection, login, refresh-token rotation, session continuity, `GET /me`, server list,
join/leave, unauthorized admin access denial, socket join, position sync, movement acceptance and
rejection, global and local chat, vehicle catalogue, purchase, persistence, lock toggle, proximity
enforcement on entry, job catalogue, hire, mission generation, pickup gating, delivery, single payout,
mission replay rejection, report filing, admin queue, resolution, announcement publish/read, settings
read/update, audit entries for economy/settings/report actions, KPI overview, 7-day time series, and
the character-creation endpoint's auth + validation guards.

### 1b. Browser verification (Chromium, 2026-11-26)

Checked by driving the running development stack in a real Chromium tab, against the live API and a
real socket session:

| Step | Observed |
| --- | --- |
| Korean sign-in screen | Correct Hangul line breaking, no clipped buttons, EN / 한국어 switcher works without reloading the page |
| English sign-in screen | Unchanged from before the i18n work |
| Session restore on reload | Stays signed in (refresh cookie rotates exactly once) |
| Server browser | Live population from the API, connect button joins the room |
| Socket join | HUD switches to the room, player count `1/30`, ping and local time live |
| 3D city | Streets, crossings, buildings, street lights, skyline and the local character render |
| HUD + chat + minimap | Korean labels, channel tabs, chat history, minimap tiles |
| Announcement modal | Korean copy, correct pluralisation of "more announcements" |
| Pause menu | All 10 panels present with Korean labels, resume/sign-out/server-exit wired |
| Smartphone | Device frame, wallet card and 9 apps in Korean, close button works |
| `/admin` as a player | Access-denied screen, server-side 403 on every admin request |
| `/admin` as SUPER_ADMIN | Overview KPIs, time-series chart, per-server population, players table with real rows; all 11 nav sections render without errors |
| Mobile orientation (landscape) | Portrait touch device renders the rotate overlay (`기기를 가로로 돌려주세요` → `가로모드로 플레이`); rotating to 844×390 removes it and keeps the joystick plus the four action buttons, with no horizontal overflow. Fullscreen + `screen.orientation.lock('landscape')` could not be exercised in this headless VM, and iOS Safari has no orientation lock at all |
| Touch controls (390×844) | Joystick drag produced `move` frames with `walk`, and with the run toggle engaged `run`, positions advancing ~5 m per drag; the E button raised the "nothing to interact with here" toast; the F button raised the "walk closer to a vehicle" toast; no horizontal overflow; controls absent on a 1280 px desktop window |

Not covered by that pass: keyboard walking, pointer-lock camera, driving, audio output, small
viewports, and sustained load with 30 concurrent clients.

---

## 2. Feature matrix

Legend: **Verified** = executed and observed · **Implemented** = code is complete and wired, but not
verified in a browser here · **Simulated** = visibly works but the underlying model is simplified ·
**Missing** = not implemented.

| Area | Status | Notes |
| --- | --- | --- |
| Account register / login / refresh / logout | Verified | JWT access + rotating refresh cookies, bcrypt/Argon2 |
| Email verification | Implemented (dev mode) | Token returned in the API response when SMTP is unset; no real mail delivery without `SMTP_*` |
| Password reset | Implemented | Same SMTP caveat |
| Character creation & customization | Implemented | `POST /api/character` guard rails verified; colors/hat/build persist |
| Server list & capacity | Verified | Capacity enforced from settings, admin-editable |
| Socket join / leave / reconnect | Verified | Room membership, ban + maintenance + capacity checks |
| Position sync | Verified | Server validates speed ceiling, world bounds and interior bounds |
| Remote player rendering + interpolation | Implemented | 20 Hz snapshots, client-side smoothing; not pixel-verified |
| Chat (global / local / whisper / job) | Verified (global, local) | Whisper and SMS are REST-persisted; job channel implemented |
| Friends / party / messages | Implemented | REST endpoints; no browser click-through |
| 3D city generation | Verified (unit + build) | Deterministic shared generator consumed by client and server |
| Buildings, roads, lighting, props | Simulated | Procedural geometry + canvas textures, no GLTF models |
| Day/night + weather | Simulated | Visual only; the server does not simulate weather |
| Ambient traffic & pedestrians | Simulated | Client-side scenery; not authoritative, not synchronized |
| Enterable interiors | Implemented | A set of POI interiors (bank, vehicles, property, jobs, hospital, police, plaza) |
| Player controller (walk/run/jump/sit/emote) | Implemented | Keyboard + pointer-lock camera; not pixel-verified |
| Physics | Simulated | Custom kinematic collision against the shared city layout. **Rapier is not integrated** despite being in the original stack request |
| Vehicle / character models | Implemented (procedural) | Rounded-box bodies with separate greenhouse, bumpers, mirrors, rims, light clusters, spoilers, bus window band and truck cargo box; characters gained a rounded torso, neck, collar, hands, hair volume and belt. Still procedural geometry, not sculpted GLTF art |
| Vehicles: catalogue, buy, own, lock | Verified | DB-backed, server-authorized |
| Vehicles: driving, engine/headlight/brake, fuel | Implemented | Client-driven movement with server validation; not load-tested |
| Vehicle damage / repair economy | Simulated | `condition` and `fuel` exist and degrade; full repair shop economy is partial |
| Jobs & missions | Verified | Taxi/delivery/truck style pickup→deliver flow, single payout enforced |
| Economy: cash, bank, deposit, withdraw, transfer, ledger | Verified | Transactional, audited |
| Loans | Implemented | `/loan`, `/loan/repay` endpoints; UI limited to the phone bank app |
| Player-to-player trades | Implemented | Offer/accept/decline endpoints; no dedicated UI panel yet |
| Housing: buy, rent, enter, storage | Implemented | Ownership + storage persisted; interiors shared per property type |
| Furniture placement | **Missing** | Not implemented. Owned homes cannot be decorated yet |
| Phone apps | Implemented | Bank, messages, contacts, map, vehicles, property, jobs, news, settings |
| Mobile browsers | Verified (Chromium mobile viewport) | On-screen joystick (8-way), E/F action buttons, a latched run toggle, jump/handbrake, and drag-to-look camera without pointer lock. All of it feeds the same `keyState` as the keyboard. HUD collapses to a compact card + player/clock chip |
| Frame rate (this VM, software WebGL) | Improved | Baseline 2 fps at 1280×800 with the old default (bloom + composer + shadow update every frame). After: 3 fps at the same size on High, 5 fps at 1024×640 on Low, 6 fps at 390×844 on Low. Software rasterisation is the bottleneck here; on a real GPU the same changes remove a full-screen post chain, three quarters of the shadow passes and the per-frame POI DOM work |
| In-game language (EN / 한국어) | Verified | Both languages rendered in Chromium; full UI dictionary, auto-detect + switcher in login/menu/phone/settings, persisted, `lang` attribute + Korean letter-spacing fix applied. DB content and API errors stay English |
| Reports & moderation | Verified | Filing, queue, resolution, audit |
| Admin authentication & RBAC | Verified | Server-side role checks on every `/api/admin/*` route |
| Admin KPI dashboard + charts | Verified | Smoke-verified data plus a browser pass over the rendered overview, table and chart |
| Admin player detail + sanctions | Implemented | Ban/unban/kick/force-logout/rename/note wired with reasons |
| Admin economy adjustment | Verified | Before/after captured in the audit payload |
| Admin servers (capacity, status, restart, broadcast) | Implemented | Commands operate on live rooms |
| Admin vehicles / jobs / properties / items CRUD | Implemented | Validation + audit on each mutation |
| Admin announcements | Verified | Publish visible to clients via API and broadcast |
| Admin audit log | Verified | Append-only; no delete/update route |
| Admin game settings | Verified | Read/update; changes are cached and applied to the live server |
| Sound (footsteps, engine, horn, rain, UI) | Implemented | Web Audio synthesis, no audio files; not audibly verified here |
| Graphics quality tiers (Low→Ultra) | Implemented | Shadow map size, pixel ratio, post-processing toggles |
| Docker deployment | Implemented | `Dockerfile.api`, `Dockerfile.web`, `nginx.conf`, compose; not built in this environment (no Docker daemon) |
| Redis | **Not used** | Optional by design; hot state is in-memory + PostgreSQL |
| Automated browser/E2E (Playwright) | **Missing** | Only API/socket-level E2E exists |
| Load testing (30 real clients) | **Missing** | Capacity logic tested, not sustained load |

---

## 3. Known gaps and next steps

1. **Physics engine.** Collision is a hand-written kinematic solver. Integrating Rapier would improve
   vehicle dynamics and ragdoll-quality interactions; the current solver is predictable and cheap, but
   it is not a physics-engine simulation.
2. **Art.** Everything is procedural placeholder quality: readable silhouettes, correct scale, real
   materials, but clearly not final art. See `docs/ASSETS.md`.
3. **Furniture / housing depth.** Interiors are shared per type; per-owner object placement and
   furniture catalogues are not implemented.
4. **NPC behaviour.** Traffic follows spline routes for atmosphere only.
5. **Redis adapter.** Horizontal scaling of Socket.IO rooms needs a Redis adapter and sticky
   sessions; the single-process server is what is tested here.
6. **Browser QA.** One Chromium pass covers the flows listed in §1b. Still unverified: pointer-lock
   camera and keyboard locomotion, driving, audio output, mobile/small viewports, and GPU-specific
   rendering (the pass used software WebGL, which is much slower than a real GPU).
7. **Trades UI.** Server support exists, the phone/ESC UI does not yet expose a trade window.
8. **Hospital treatment** is stubbed in the interior interaction and explicitly reports itself as
   unimplemented to the player.

---

## 3b. Defects found and fixed by the browser pass

Four problems only a real browser could reveal were found and fixed during that pass:

1. **The game never mounted.** `App.tsx` rendered the server browser but no branch rendered
   `GamePage`, so pressing "connect" set the selected server and nothing else happened. `App` now
   renders `GamePage` as soon as a server is selected, without remounting it on a language switch.
2. **Stuck on "entering the city".** `GamePage` guarded its join effect with a ref that was never
   released, so React StrictMode's second mount skipped the connect and the overlay spun forever.
   The guard is released in the effect cleanup.
3. **Signed out on every reload.** StrictMode ran `restore()` twice; the two concurrent
   `/auth/refresh` calls presented the same rotating token, the server treated it as reuse and revoked
   the token family. `authStore` now shares a single in-flight restore.
4. **Hangul read as "롤 플 레 이".** The HUD's wide Latin tracking was applied to Korean copy. A CSS
   rule keyed on `<html lang="ko">` removes the extra tracking, and `App` keeps the document language
   in sync with the chosen UI language.

---

## 4. How to re-run every check

```bash
cd city-life-rp
npm install
npm run typecheck
npm test
npm run build
npm run dev:db            # or your own PostgreSQL
npm run db:deploy && npm run db:seed
npm run dev:api           # in one shell
npm run smoke             # in another (needs ADMIN_EMAIL/ADMIN_PASSWORD in .env)
npm run dev:web           # then open http://localhost:3000 and /admin
```

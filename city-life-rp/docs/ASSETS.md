# Assets — what is real and what is placeholder

**Short version:** there is not a single downloaded model, texture, sound or font file in this
project. Every mesh is built from primitives, every texture is painted onto a `<canvas>` at runtime,
and every sound is synthesized with the Web Audio API. That keeps the build license-clean, but it also
means **the art is placeholder quality** and should not be presented as final.

## 1. Where geometry comes from

| Element | Source | File |
| --- | --- | --- |
| Roads, sidewalks, crossings, lane markings | Shared city layout → merged `BoxGeometry`/`PlaneGeometry` | `frontend/src/game/world/City.tsx`, `shared/src/city.ts` |
| Buildings | Parameterized boxes with procedural façade textures, per-district palettes | `frontend/src/game/world/textures.ts` |
| Street lights, traffic lights, signs, benches, trees | Primitive composites, instanced where repeated | `frontend/src/game/world/` |
| Character | Articulated primitive rig (head, torso, limbs) with animation poses | `frontend/src/game/player/CharacterMesh.tsx` |
| Vehicles | Body/cabin/wheels composites per class, shared wheel + light behavior | `frontend/src/game/vehicles/` |
| Interiors | Room shells with counters, shelves, desks, signage | `frontend/src/game/world/InteriorScene.tsx` |

## 2. Where textures come from

`frontend/src/game/world/textures.ts` draws façade windows, asphalt, pavement, grass, roof gravel,
container corrugation and shop signage onto offscreen canvases and uploads them as `CanvasTexture`
with repeat wrapping. They are deterministic (seeded), cached per quality tier, and require no
network requests.

## 3. Where sound comes from

`frontend/src/game/audio/audio.ts` synthesizes footsteps, engine loops (saw + filtered noise with
RPM tracking), horn, rain and UI clicks with oscillators and noise buffers. There are no audio files.

## 4. Replacing placeholders with production art

The seams are deliberately narrow:

1. **Characters** — replace `CharacterMesh.tsx` with a `useGLTF()`-loaded rigged model, keeping the
   `appearance` colors applied to material slots, the `animation` prop ('idle' | 'walk' | 'run' |
   'jump' | 'sit' | 'wave'), and the existing height/foot offset exports so the controller and camera
   keep working.
2. **Vehicles** — each vehicle component exposes a `body` group; swap in a `useGLTF()` clone per
   `VehicleModel.key`. Keep the wheel transforms and the light/brake material names so
   `VehicleSystem` can drive them.
3. **Buildings** — `City.tsx` builds blocks from the shared `cityLayout` descriptors. A model
   registry keyed by building `kind` (`OFFICE`, `APARTMENT`, `WAREHOUSE`, …) can replace the box
   factory without touching the layout, collision or server validation.
4. **Interiors** — each interior `key` maps to a room builder; models can be dropped per key.

Only assets whose licence permits redistribution in this repository may be added. Do not commit
extracted game assets, manufacturer logos or brand-specific car models.

## 5. Fonts

UI text uses the Google Fonts families loaded in `frontend/index.html` (Inter, Rajdhani, JetBrains
Mono) under the SIL Open Font License. If the game must run fully offline, self-host those woff2 files
and remove the `fonts.googleapis.com` links.

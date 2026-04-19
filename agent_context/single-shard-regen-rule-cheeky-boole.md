# MotherSeed — Procedural World Generation Plan

**Project:** MotherSeed MMO (`/d/projects/MotherSeed/`)  
**Created:** 2026-04-19  
**Status:** Ready to begin — Step 1 approved

---

## Context

The game currently has a fully hand-authored world: all camps, patrol routes, obstacles, regions, and terrain features are hardcoded in `packages/shared/src/content.ts`. The goal is to replace this with a server-side procedural world generator that:

- Produces deterministic, seed-based worlds stored on disk
- Serves world data to clients in 64×64-unit chunks (lazy bake on first query)
- Supports scaling from the current ~180×180 map to 20+ zones (~800×800)
- Keeps the existing boss fight and citadel layout intact via a POI template system

**Confirmed design decisions:**
- **Single shard**: One fixed world, `worldId = "shard-1"`, created lazily on first server start
- **Regen rule on `genVersion` mismatch**:
  - **Dev**: Auto-wipe `worlds/<id>/chunks/` (keep `state.json`), regenerate
  - **Prod**: Refuse to start, require manual migration
- **Step 1 approved**: Start with legacy extraction (move existing content into `worldgen/legacyScenario.ts`)

---

## Repo Progress

**Last updated:** 2026-04-19

- [x] **Step 1** completed
  - Added `packages/shared/src/worldgen-types.ts`
  - Added `packages/server/src/worldgen/legacyScenario.ts`
- [x] **Step 2** completed
  - Added `packages/server/src/worldgen/index.ts` with `World`
  - `packages/server/src/RunRoom.ts` now reads legacy world data through `World`
- [x] **Step 3** completed
  - Added `packages/server/src/worldgen/chunk.ts` and `packages/server/src/worldgen/persistence.ts`
  - Server bootstraps `packages/server/data/worlds/shard-1/world.json`
  - Chunk files are being baked under `packages/server/data/worlds/shard-1/chunks/`
- [ ] **Step 4** in progress
  - Landed: shared chunk message constants, server `chunk.request`/`chunk.release` handlers, client chunk cache/subscription sync
  - Landed: initial chunk terrain + prop rendering path in `packages/client/src/scene/world.ts` with chunk-height sampling fallback
  - Landed: server-side hot chunk LRU in `packages/server/src/worldgen/persistence.ts`
  - Landed: chunk road meshes now render from streamed data, replacing the old global path surface path in `packages/client/src/scene/world.ts`
  - Landed: `world.ts` now disposes chunk/static rebuild geometry more safely without disposing shared GLTF template resources
  - Landed: `packages/client/src/net/clientSession.ts` now ignores late `chunk.data` for released chunks, sends `chunk.release` on disconnect, and enforces a bounded client cache budget
  - Remaining: remove more legacy static-world assumptions from `world.ts`, and verify no geometry leaks in an actual play session

---

## Architecture Overview

### World Lifecycle

```
Server start
  └─ load worlds/shard-1/world.json   (or create if missing)
       ├─ world.json   — metadata, seed, ZonePlan[], POIPlan[], RoadPolyline[]
       ├─ chunks/<cx>_<cz>.json  — baked on first query, cached in LRU
       └─ state.json  — live mutable state (camps cleared, loot, player positions)
```

A `World` record: `{ worldId, seed, createdAt, genVersion, params }`.  
`genVersion` is bumped whenever the generator algorithm changes significantly.

### Directory Layout (new files)

```
packages/server/src/worldgen/
  index.ts              generateWorld(params) → GeneratedWorld
  rng.ts                seeded xorshift (can reuse existing SeededRng from shared)
  zones.ts              Poisson + Voronoi + biome roll
  pois.ts               template-driven POI placement per zone
  roads.ts              A* on cost grid → polylines
  height.ts             layered height function (base + biome + POI + road carve)
  scatter.ts            prop + off-road content scatter
  encounters.ts         camps, patrols from POIs
  templates/
    castle-*.ts         blueprints using castleWall/Tower keys
    fort-hex.ts
    ruined-tower.ts
    watchtower-wood.ts
  chunk.ts              bakeChunk(world, cx, cz) → ChunkData
  persistence.ts        load/save world + chunks; atomic writes
  legacyScenario.ts     scripted "today's exact world" (Step 1 extraction)

packages/shared/src/
  worldgen-types.ts     ChunkData, ZonePlan, POIPlan, RoadPolyline, etc. (client-safe shapes)

packages/server/data/
  worlds/
    shard-1/
      world.json
      chunks/
        0_0.json
        1_0.json
        ...
      state.json
```

---

## Shared Types (packages/shared/src/worldgen-types.ts)

```typescript
interface ChunkData {
  cx: number; cz: number;
  heightGrid: Float32Array;       // 33×33 samples
  biomeGrid: Uint8Array;          // 33×33 enum
  props: PropInstance[];          // { modelKey, x, z, rotation, scale, variantSeed }
  obstacles: WorldObstacleDefinition[];
  roadSegments: RoadSegment[];
  poiRefs: string[];
  campRefs: string[];
  exploreMarkers: ExploreMarker[];
}

interface World {
  worldId: string;
  seed: number;
  createdAt: string;
  genVersion: number;
  params: WorldParams;
  bounds: { minX, maxX, minZ, maxZ };
  zones: ZonePlan[];
  pois: POIPlan[];
  roads: RoadPolyline[];
  // Server-side query methods:
  getCampsIntersecting(x, z, radius): CampDefinition[];
  getHeightAt(x, z): number;
  getObstaclesInBox(...): WorldObstacleDefinition[];
}
```

`PropInstance.modelKey` must resolve against the existing `STATIC_ENVIRONMENT_MODEL_PATHS` table in `packages/client/src/scene/world.ts` — no new asset paths.

---

## Wire Protocol (new Colyseus messages)

```typescript
// Client → Server
chunk.request   { cx: number; cz: number }
chunk.release   { cx: number; cz: number }

// Server → Client
chunk.data      { cx: number; cz: number; payload: ChunkData }
chunk.invalidate { cx: number; cz: number }   // rare: genVersion bump only
```

Server tracks per-client `Set<chunkId>` subscriptions + global `Map<chunkId, ChunkData>` LRU (~200 chunks hot). Client LRU holds ~50 chunks; eviction disposes Three.js geometry.

---

## Implementation Steps

Each step is a separate PR. Steps 1–4 have **zero visible gameplay change**.

### Step 1 — Legacy Extraction (START HERE)
**~300 LOC moved, nothing breaks**

- Create `packages/server/src/worldgen/legacyScenario.ts`
- Move `overworldCamps`, `overworldPatrolRoutes`, `worldObstacles`, `overworldRegions`, `overworldSpawnPoints`, `HILL_PROFILES`, `PATH_SEGMENTS` out of `content.ts` / client `world.ts` into this file
- Export a `generateLegacyWorld(): GeneratedWorld` function that returns exactly today's data wrapped in the new types
- Nothing in `RunRoom.ts` or `world.ts` changes yet — still reads from `content.ts` directly
- **Goal**: prove the type shapes work, establish the file boundary

**Key files to touch:**
- `packages/shared/src/worldgen-types.ts` (CREATE — define types)
- `packages/server/src/worldgen/legacyScenario.ts` (CREATE)
- `packages/shared/src/content.ts` (READ ONLY in this step — don't break exports yet)

---

### Step 2 — World Object Indirection
**RunRoom.ts reads through a `World` object instead of raw arrays**

- Create `packages/server/src/worldgen/index.ts` with `World` class
- `World` wraps legacy scenario data, exposes query methods:
  - `getCampsIntersecting(x, z, radius)`
  - `getHeightAt(x, z)` (delegates to existing `sampleGroundHeight` logic)
  - `getObstaclesInBox(...)`
  - `getBounds()` (replaces `WORLD_MIN_X/MAX_X/MIN_Z/MAX_Z` constants)
- `RunRoom.ts`: import `World`, construct from `legacyScenario`, replace all direct array reads
- `WORLD_MIN_X/MAX_X/...` constants removed from module scope; live on `world.bounds`
- `initializeOverworld()` still iterates all camps (streaming deferred to Step 7)

**Key files to touch:**
- `packages/server/src/worldgen/index.ts` (CREATE)
- `packages/server/src/RunRoom.ts` (UPDATE — thread `World` through)

---

### Step 3 — Chunk Baking + Persistence
**Server writes `worlds/shard-1/chunks/*.json`, reloads on restart. Client unchanged.**

- Create `packages/server/src/worldgen/chunk.ts` — `bakeChunk(world, cx, cz): ChunkData`
  - Height grid: 33×33 samples from `world.getHeightAt()`
  - Biome grid: map region theme to biome enum
  - Props: run existing SeededRng prop-scatter logic per chunk region
  - Obstacles/roads: clip to chunk bounds
- Create `packages/server/src/worldgen/persistence.ts`
  - `loadWorld(worldId)` / `saveWorld(world)`
  - `loadChunk(worldId, cx, cz)` / `saveChunk(worldId, cx, cz, data)`
  - Atomic writes: write to `.tmp` then rename
  - `worlds/<worldId>/` directory bootstrap
- Single shard bootstrap in `packages/server/src/index.ts`:
  ```typescript
  const world = await loadWorld("shard-1") ?? await createWorld("shard-1", defaultParams);
  if (world.genVersion !== CURRENT_GEN_VERSION) {
    if (isDev) { await regenChunks(world); }
    else { throw new Error("genVersion mismatch — manual migration required"); }
  }
  ```
- `CURRENT_GEN_VERSION` constant lives in `packages/server/src/worldgen/index.ts`

**Key files to touch:**
- `packages/server/src/worldgen/chunk.ts` (CREATE)
- `packages/server/src/worldgen/persistence.ts` (CREATE)
- `packages/server/src/index.ts` (UPDATE — bootstrap world)
- `packages/server/data/worlds/` (CREATE directory)

---

### Step 4 — Wire Protocol + Client Chunk Streaming
**Hardest client change. Still legacy world data.**

- Server: `RunRoom.ts` gains chunk subscription tracking
  - `onMessage("chunk.request", ...)` → bake-or-load → send `chunk.data`
  - `onMessage("chunk.release", ...)` → remove from subscription set
  - On player move: diff subscribed chunks vs. 2-chunk radius, request/release
- Client: `world.ts` switches from "load everything" to chunk-based
  - Remove `rebuildStaticEnvironment()` monolith
  - Add `ChunkMesh` class: receives `ChunkData`, builds instanced prop groups + obstacle meshes
  - Chunk LRU: ~50 chunks, evict by distance, `dispose()` Three.js geometry
  - Terrain mesh becomes a sliding window that updates height from loaded chunks
  - Preserve: `STATIC_ENVIRONMENT_MODEL_PATHS` table — generator picks keys from it
- `net.ts`: add `chunk.request`, `chunk.release`, `chunk.data`, `chunk.invalidate` message constants

**Key files to touch:**
- `packages/server/src/RunRoom.ts` (UPDATE)
- `packages/client/src/scene/world.ts` (MAJOR REFACTOR)
- `packages/shared/src/net.ts` (UPDATE — add chunk message constants)

---

### Step 5 — Height Function Unification
**Terrain height becomes server-authoritative, sampled into chunk grids during bake**

- Move `sampleGroundHeight()` from client `world.ts` into `packages/server/src/worldgen/height.ts`
- Expose as layered function: `base + biome + poi + road carve`
- `bakeChunk()` calls it to produce the 33×33 `heightGrid`
- Client reads height from loaded chunk grids (trilinear interpolation between grid samples)
- Remove `HILL_PROFILES` and `PATH_SEGMENTS` from client code
- Enemy Y + movement on server uses `world.getHeightAt()` (already threaded in Step 2)

**Key files to touch:**
- `packages/server/src/worldgen/height.ts` (CREATE — ported from client)
- `packages/client/src/scene/world.ts` (UPDATE — remove sampleGroundHeight, read from chunks)
- `packages/server/src/worldgen/legacyScenario.ts` (UPDATE — delegate height to new module)

---

### Step 6 — First Procedural Zone
**One real generated forest zone next to the legacy citadel. Proves pipeline end-to-end.**

- `packages/server/src/worldgen/zones.ts` — Poisson disc + Voronoi seeded zone placement
- `packages/server/src/worldgen/scatter.ts` — prop scatter with biome prop tables
- Wire one generated zone (e.g. thicket replacement) through full pipeline
- `packages/shared/src/content.ts` still provides citadel/rise data
- Verify: zone shows up in client with correct biome props, height, no gameplay regression

**Key files to touch:**
- `packages/server/src/worldgen/zones.ts` (CREATE)
- `packages/server/src/worldgen/scatter.ts` (CREATE)
- `packages/server/src/worldgen/index.ts` (UPDATE — add zone generation)

---

### Step 7 — Full Generator (4 zones)
**Voronoi zones, POI templates, A* roads. Legacy citadel becomes a castle-seed-rise POI template.**

- `packages/server/src/worldgen/pois.ts` — template-driven POI placement
- `packages/server/src/worldgen/roads.ts` — A* on cost grid
- `packages/server/src/worldgen/encounters.ts` — camps + patrols from POIs
- `packages/server/src/worldgen/templates/castle-*.ts` — citadel blueprint
- Boss fight preserved: castle-seed-rise template produces same obstacle layout
- `content.ts` citadel data retired; generator takes over

**Key files to touch:**
- `packages/server/src/worldgen/pois.ts` (CREATE)
- `packages/server/src/worldgen/roads.ts` (CREATE)
- `packages/server/src/worldgen/encounters.ts` (CREATE)
- `packages/server/src/worldgen/templates/` (CREATE)
- `packages/shared/src/content.ts` (SHRINK — citadel section removed)

---

### Step 8 — Scale to 20+ Zones
**Camp streaming on server, chunk LOD on client, minimap.**

- Server: camp streaming — spawn camps when player enters nearby chunks, despawn on exit
- Client: chunk LOD — lower-res prop meshes for chunks 3+ away
- Minimap: renders visible zone outlines from `ZonePlan[]` (already in `world.json`)

---

### Step 9 — Off-Road Content + Verticality
**Hidden shrines, ruin POIs, fort-hex + bridge + stair templates.**

- `templates/fort-hex.ts`, `ruined-tower.ts`, `watchtower-wood.ts`
- `exploreMarkers` field in ChunkData wired to client shrine/ruin interactions

---

## Critical Files Reference

| File | Role |
|------|------|
| `packages/server/src/RunRoom.ts` | Main room — world init, collision, enemy AI |
| `packages/server/src/index.ts` | Server entry — world bootstrap lives here |
| `packages/shared/src/content.ts` | All static world data (being replaced) |
| `packages/shared/src/types.ts` | `WorldObstacleDefinition`, `CampDefinition`, etc. |
| `packages/shared/src/net.ts` | Message constants — add chunk messages here |
| `packages/client/src/scene/world.ts` | Client world — 140KB, major refactor in Step 4 |
| `packages/server/data/profiles/` | Existing persistence pattern to follow |

**Existing utilities to reuse:**
- `SeededRng` + `hashStringSeed` from `packages/shared/src/` — use for all generation RNG
- `WorldObstacleDefinition` from `packages/shared/src/types.ts` — obstacles use this shape
- `STATIC_ENVIRONMENT_MODEL_PATHS` in `packages/client/src/scene/world.ts` — generator picks keys from this vocabulary

---

## Verification Checklist (per step)

- [x] **Step 1**: `tsc --noEmit` passes; server starts; game plays identically
- [x] **Step 2**: Server starts; all enemy spawns, pathing, collisions work; no WORLD_MIN/MAX references outside World object
- [x] **Step 3**: `worlds/shard-1/` directory created on first start; chunks/*.json appear as players load areas; server restart reloads world without regeneration
- [ ] **Step 4**: Client loads chunks dynamically; prop count in DevTools stays bounded as player moves; no geometry leaks on chunk eviction
- [ ] **Step 5**: Height values match between server (`getHeightAt`) and client (interpolated from chunk grid) — check enemy Y vs. visual ground
- [ ] **Step 6**: Forest zone visible in client with correct biome props; citadel still renders and boss fight works
- [ ] **Step 7**: New server start generates a different-looking world (different seed); boss fight intact via template
- [ ] **Steps 1–4**: Each must be individually revertable without affecting the others

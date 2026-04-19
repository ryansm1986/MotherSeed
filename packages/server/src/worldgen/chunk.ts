import {
  BiomeType,
  CHUNK_SAMPLE_COUNT,
  CHUNK_SIZE,
  type ChunkData,
  type OverworldRegionDefinition,
  type PropInstance,
  SeededRng,
  hashStringSeed,
} from "@motherseed/shared";
import { World } from "./index.js";

const CHUNK_SAMPLE_STEP = CHUNK_SIZE / (CHUNK_SAMPLE_COUNT - 1);

const REGION_PROP_DENSITY: Record<OverworldRegionDefinition["theme"], number> = {
  refuge: 6,
  causeway: 8,
  thicket: 12,
  rise: 9,
  citadel: 0,
};

const PROP_MODEL_KEYS: Record<string, readonly string[]> = {
  rocks: ["castleRocksSmall", "castleRocksLarge"],
  dead_trees: ["castleTreeTrunk", "castleTreeLog", "castleTreeSmall"],
  ruins: ["castleWallHalf", "castleWallModular", "castleWallPillar"],
  pillars: ["castleWallPillar", "castleWallHalf"],
  crates: ["rtsCrate", "rtsCrateStack1", "rtsCrateStack2", "rtsBarrel"],
  totems: ["castleFlagPennant", "castleFlagWide"],
  campfires: ["rtsBarrel"],
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function chunkMin(cx: number): number {
  return cx * CHUNK_SIZE;
}

function chunkMax(cx: number): number {
  return chunkMin(cx) + CHUNK_SIZE;
}

function biomeForRegion(region: OverworldRegionDefinition | undefined): BiomeType {
  switch (region?.theme) {
    case "refuge":
      return BiomeType.Refuge;
    case "causeway":
      return BiomeType.Causeway;
    case "thicket":
      return BiomeType.Thicket;
    case "rise":
      return BiomeType.Rise;
    case "citadel":
      return BiomeType.Citadel;
    default:
      return BiomeType.Unknown;
  }
}

function regionIntersectsChunk(region: OverworldRegionDefinition, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  return region.maxX >= minX && region.minX <= maxX && region.maxZ >= minZ && region.minZ <= maxZ;
}

function pointInChunk(x: number, z: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}

function roadIntersectsChunk(startX: number, endX: number, startZ: number, endZ: number, width: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const roadMinX = Math.min(startX, endX) - width / 2;
  const roadMaxX = Math.max(startX, endX) + width / 2;
  const roadMinZ = Math.min(startZ, endZ) - width / 2;
  const roadMaxZ = Math.max(startZ, endZ) + width / 2;
  return roadMaxX >= minX && roadMinX <= maxX && roadMaxZ >= minZ && roadMinZ <= maxZ;
}

function createPropsForChunk(world: World, cx: number, cz: number, minX: number, maxX: number, minZ: number, maxZ: number): PropInstance[] {
  const chunkSeed = world.seed ^ hashStringSeed(`chunk:${cx}:${cz}:props`);
  const rng = new SeededRng(chunkSeed);
  const props: PropInstance[] = [];
  const intersectingRegions = world.regions.filter((region) => regionIntersectsChunk(region, minX, maxX, minZ, maxZ));

  for (const region of intersectingRegions) {
    const density = REGION_PROP_DENSITY[region.theme];
    if (density <= 0 || region.propFamilies.length === 0) {
      continue;
    }

    const targetCount = density + rng.int(0, Math.max(1, Math.floor(density / 2)));
    const regionTarget = props.length + targetCount;
    let attempts = 0;
    while (props.length < 96 && attempts < targetCount * 10) {
      attempts += 1;
      const x = minX + rng.next() * CHUNK_SIZE;
      const z = minZ + rng.next() * CHUNK_SIZE;
      if (x < region.minX || x > region.maxX || z < region.minZ || z > region.maxZ) {
        continue;
      }

      const obstacleNearby = world.getObstaclesInBox(x - 2, x + 2, z - 2, z + 2).length > 0;
      if (obstacleNearby) {
        continue;
      }

      const family = rng.pick(region.propFamilies);
      const keys = PROP_MODEL_KEYS[family];
      if (!keys || keys.length === 0) {
        continue;
      }

      props.push({
        modelKey: rng.pick(keys),
        x,
        z,
        rotation: rng.next() * Math.PI * 2,
        scale: clamp(0.85 + rng.next() * 0.7, 0.75, 1.75),
        variantSeed: rng.int(1, 2_147_483_647),
      });

      if (props.length >= regionTarget) {
        break;
      }
    }
  }

  return props;
}

export function chunkCoordsForPosition(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.floor(x / CHUNK_SIZE),
    cz: Math.floor(z / CHUNK_SIZE),
  };
}

export function bakeChunk(world: World, cx: number, cz: number): ChunkData {
  const minX = chunkMin(cx);
  const minZ = chunkMin(cz);
  const maxX = chunkMax(cx);
  const maxZ = chunkMax(cz);
  const heightGrid = new Float32Array(CHUNK_SAMPLE_COUNT * CHUNK_SAMPLE_COUNT);
  const biomeGrid = new Uint8Array(CHUNK_SAMPLE_COUNT * CHUNK_SAMPLE_COUNT);

  for (let sampleZ = 0; sampleZ < CHUNK_SAMPLE_COUNT; sampleZ += 1) {
    for (let sampleX = 0; sampleX < CHUNK_SAMPLE_COUNT; sampleX += 1) {
      const worldX = minX + sampleX * CHUNK_SAMPLE_STEP;
      const worldZ = minZ + sampleZ * CHUNK_SAMPLE_STEP;
      const index = sampleZ * CHUNK_SAMPLE_COUNT + sampleX;
      heightGrid[index] = world.getHeightAt(worldX, worldZ);
      biomeGrid[index] = biomeForRegion(world.getRegionAt(worldX, worldZ));
    }
  }

  const roadSegments = world.terrain.pathSegments
    .map((segment, index) => {
      const halfLength = segment.w / 2;
      const dx = Math.cos(segment.rotation) * halfLength;
      const dz = Math.sin(segment.rotation) * halfLength;
      return {
        id: `road-${index}`,
        start: { x: segment.x - dx, z: segment.z - dz },
        end: { x: segment.x + dx, z: segment.z + dz },
        width: segment.d,
      };
    })
    .filter((segment) => roadIntersectsChunk(segment.start.x, segment.end.x, segment.start.z, segment.end.z, segment.width, minX, maxX, minZ, maxZ));

  return {
    cx,
    cz,
    heightGrid,
    biomeGrid,
    props: createPropsForChunk(world, cx, cz, minX, maxX, minZ, maxZ),
    obstacles: world.getObstaclesInBox(minX, maxX, minZ, maxZ),
    roadSegments,
    poiRefs: world.pois
      .filter((poi) => pointInChunk(poi.x, poi.z, minX, maxX, minZ, maxZ))
      .map((poi) => poi.id),
    campRefs: world.getCampsIntersecting((minX + maxX) / 2, (minZ + maxZ) / 2, CHUNK_SIZE * 0.75).map((camp) => camp.id),
    exploreMarkers: [],
  };
}

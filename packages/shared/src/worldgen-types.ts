import type {
  CampDefinition,
  EnemyArchetypeDefinition,
  Id,
  OverworldRegionDefinition,
  OverworldSpawnPoint,
  PatrolRouteDefinition,
  WorldObstacleDefinition,
} from "./types.js";

export const CHUNK_SIZE = 64;
export const CHUNK_SAMPLE_COUNT = 33;

export interface WorldPoint {
  x: number;
  z: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GroundPathSegment {
  x: number;
  z: number;
  w: number;
  d: number;
  level: number;
  rotation: number;
}

export interface HillProfile {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface LegacyTerrainDefinition {
  hillProfiles: HillProfile[];
  pathSegments: GroundPathSegment[];
}

export enum BiomeType {
  Unknown = 0,
  Refuge = 1,
  Causeway = 2,
  Thicket = 3,
  Rise = 4,
  Citadel = 5,
}

export type BiomeId = BiomeType;

export interface PropInstance {
  modelKey: string;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  variantSeed: number;
}

export interface RoadSegment {
  start: WorldPoint;
  end: WorldPoint;
  width: number;
}

export interface ExploreMarker {
  id: Id;
  kind: string;
  label: string;
  x: number;
  z: number;
}

export interface ChunkData {
  cx: number;
  cz: number;
  heightGrid: Float32Array;
  biomeGrid: Uint8Array;
  props: PropInstance[];
  obstacles: WorldObstacleDefinition[];
  roadSegments: RoadSegment[];
  poiRefs: Id[];
  campRefs: Id[];
  exploreMarkers: ExploreMarker[];
}

export interface WorldParams {
  scenario: "legacy";
}

export interface ZonePlan {
  id: Id;
  name: string;
  theme: OverworldRegionDefinition["theme"];
  threat: number;
  bounds: WorldBounds;
  propFamilies: string[];
  encounterIds: Id[];
  sourceRegionId?: Id;
}

export type PoiKind = "spawn_point" | "camp" | "patrol_route";

export interface POIPlan {
  id: Id;
  kind: PoiKind;
  x: number;
  z: number;
  sourceId: Id;
  radius?: number;
}

export interface RoadPolyline {
  id: Id;
  points: WorldPoint[];
}

export interface GeneratedWorld {
  worldId: string;
  seed: number;
  createdAt: string;
  genVersion: number;
  params: WorldParams;
  bounds: WorldBounds;
  terrain: LegacyTerrainDefinition;
  spawnPoints: OverworldSpawnPoint[];
  regions: OverworldRegionDefinition[];
  camps: CampDefinition[];
  patrolRoutes: PatrolRouteDefinition[];
  obstacles: WorldObstacleDefinition[];
  enemyArchetypes: EnemyArchetypeDefinition[];
  zones: ZonePlan[];
  pois: POIPlan[];
  roads: RoadPolyline[];
}

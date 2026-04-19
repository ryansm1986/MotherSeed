import {
  ElementType,
  EnemyVisualKind,
  hashStringSeed,
  type CampDefinition,
  type EnemyArchetypeDefinition,
  type GeneratedWorld,
  type GroundPathSegment,
  type HillProfile,
  type OverworldRegionDefinition,
  type OverworldSpawnPoint,
  type PatrolRouteDefinition,
  type POIPlan,
  type WorldBounds,
  type WorldObstacleDefinition,
  type ZonePlan,
} from "@motherseed/shared";

const LEGACY_WORLD_ID = "legacy-overworld";
const LEGACY_WORLD_CREATED_AT = "2026-04-19T00:00:00.000Z";
const LEGACY_WORLD_GEN_VERSION = 0;
const WORLD_BOUNDS_PADDING = 4;

const legacySpawnPoints: OverworldSpawnPoint[] = [
  { id: "spawn-refuge", x: -70, z: 64, safe: true, label: "Refuge Edge" },
  { id: "spawn-causeway", x: -18, z: 20, safe: false, label: "Broken Causeway" },
];

const legacyRegions: OverworldRegionDefinition[] = [
  {
    id: "region-refuge",
    name: "Refuge Edge",
    minX: -90,
    maxX: -35,
    minZ: 35,
    maxZ: 90,
    theme: "refuge",
    threat: 0.1,
    propFamilies: ["rocks", "dead_trees", "ruins"],
    encounterIds: ["camp-refuge-1", "patrol-causeway-1"],
  },
  {
    id: "region-causeway",
    name: "Broken Causeway",
    minX: -42,
    maxX: 18,
    minZ: -10,
    maxZ: 52,
    theme: "causeway",
    threat: 0.45,
    propFamilies: ["pillars", "crates", "campfires"],
    encounterIds: ["camp-causeway-1", "camp-causeway-2", "patrol-causeway-1", "patrol-causeway-2"],
  },
  {
    id: "region-thicket",
    name: "Goblin Thicket",
    minX: -12,
    maxX: 58,
    minZ: -34,
    maxZ: 36,
    theme: "thicket",
    threat: 0.68,
    propFamilies: ["dead_trees", "totems", "campfires"],
    encounterIds: ["camp-thicket-1", "camp-thicket-2", "camp-thicket-3", "elite-pocket-1", "patrol-thicket-1"],
  },
  {
    id: "region-citadel",
    name: "Seed Rise Citadel",
    minX: 54,
    maxX: 92,
    minZ: -86,
    maxZ: -42,
    theme: "citadel",
    threat: 0.98,
    propFamilies: ["pillars", "crates", "campfires"],
    encounterIds: [
      "camp-citadel-gate",
      "camp-citadel-west",
      "camp-citadel-east",
      "camp-citadel-keep",
      "patrol-citadel-courtyard",
      "patrol-citadel-keep",
      "boss-seed-rise",
    ],
  },
  {
    id: "region-rise",
    name: "Seed Rise",
    minX: 36,
    maxX: 90,
    minZ: -90,
    maxZ: 18,
    theme: "rise",
    threat: 0.92,
    propFamilies: ["ruins", "totems", "rocks"],
    encounterIds: ["camp-rise-1", "elite-pocket-2"],
  },
];

const legacyCamps: CampDefinition[] = [
  { id: "camp-refuge-1", x: -58, z: 50, radius: 10, leashRadius: 18, enemyArchetypes: ["goblin-scout"], elite: false, respawnSeconds: 50, rewardTier: "normal" },
  { id: "camp-causeway-1", x: -22, z: 28, radius: 12, leashRadius: 20, enemyArchetypes: ["goblin-scout", "goblin-raider"], elite: false, respawnSeconds: 60, rewardTier: "normal" },
  { id: "camp-causeway-2", x: -4, z: 4, radius: 12, leashRadius: 20, enemyArchetypes: ["goblin-shaman", "goblin-raider"], elite: false, respawnSeconds: 60, rewardTier: "normal" },
  { id: "camp-thicket-1", x: 12, z: 16, radius: 14, leashRadius: 22, enemyArchetypes: ["goblin-raider", "goblin-shaman"], elite: false, respawnSeconds: 70, rewardTier: "normal" },
  { id: "camp-thicket-2", x: 28, z: -6, radius: 14, leashRadius: 22, enemyArchetypes: ["goblin-raider", "goblin-shaman"], elite: false, respawnSeconds: 70, rewardTier: "normal" },
  { id: "camp-thicket-3", x: 42, z: 20, radius: 15, leashRadius: 24, enemyArchetypes: ["goblin-scout", "goblin-raider"], elite: false, respawnSeconds: 70, rewardTier: "normal" },
  { id: "camp-rise-1", x: 58, z: -20, radius: 15, leashRadius: 26, enemyArchetypes: ["goblin-shaman", "goblin-elite"], elite: true, respawnSeconds: 120, rewardTier: "elite" },
  { id: "elite-pocket-1", x: 18, z: -28, radius: 16, leashRadius: 24, enemyArchetypes: ["goblin-elite", "goblin-shaman"], elite: true, respawnSeconds: 140, rewardTier: "elite" },
  { id: "elite-pocket-2", x: 68, z: -38, radius: 15, leashRadius: 25, enemyArchetypes: ["goblin-elite", "goblin-shaman"], elite: true, respawnSeconds: 160, rewardTier: "elite" },
  { id: "camp-citadel-gate", x: 70, z: -50, radius: 6, leashRadius: 18, enemyArchetypes: ["goblin-raider", "goblin-raider", "goblin-shaman"], elite: true, respawnSeconds: 130, rewardTier: "elite" },
  { id: "camp-citadel-west", x: 60, z: -60, radius: 5, leashRadius: 16, enemyArchetypes: ["goblin-raider", "goblin-shaman"], elite: true, respawnSeconds: 120, rewardTier: "elite" },
  { id: "camp-citadel-east", x: 86, z: -60, radius: 5, leashRadius: 16, enemyArchetypes: ["goblin-raider", "goblin-shaman"], elite: true, respawnSeconds: 120, rewardTier: "elite" },
  { id: "camp-citadel-keep", x: 73, z: -61, radius: 4, leashRadius: 18, enemyArchetypes: ["goblin-elite", "goblin-shaman"], elite: true, respawnSeconds: 150, rewardTier: "elite" },
  { id: "boss-seed-rise", x: 73, z: -73, radius: 4, leashRadius: 20, enemyArchetypes: ["goblin-boss"], elite: true, respawnSeconds: 9999, rewardTier: "boss" },
];

const legacyPatrolRoutes: PatrolRouteDefinition[] = [
  {
    id: "patrol-causeway-1",
    points: [
      { x: -34, z: 18 },
      { x: -18, z: 8 },
      { x: -6, z: 18 },
      { x: -14, z: 34 },
    ],
    enemyArchetypes: ["goblin-scout", "goblin-raider"],
    aggroRadius: 9,
  },
  {
    id: "patrol-causeway-2",
    points: [
      { x: 2, z: 30 },
      { x: 12, z: 16 },
      { x: 24, z: 12 },
      { x: 18, z: 32 },
    ],
    enemyArchetypes: ["goblin-scout", "goblin-shaman"],
    aggroRadius: 10,
  },
  {
    id: "patrol-thicket-1",
    points: [
      { x: 36, z: -14 },
      { x: 50, z: -8 },
      { x: 56, z: 10 },
      { x: 40, z: 4 },
    ],
    enemyArchetypes: ["goblin-raider", "goblin-scout"],
    aggroRadius: 11,
  },
  {
    id: "patrol-citadel-courtyard",
    points: [
      { x: 68, z: -47 },
      { x: 58, z: -52 },
      { x: 73, z: -64 },
      { x: 86, z: -52 },
      { x: 76, z: -47 },
    ],
    enemyArchetypes: ["goblin-scout", "goblin-raider"],
    aggroRadius: 12,
  },
  {
    id: "patrol-citadel-keep",
    points: [
      { x: 73, z: -60 },
      { x: 68, z: -72 },
      { x: 73, z: -74 },
      { x: 78, z: -72 },
    ],
    enemyArchetypes: ["goblin-raider", "goblin-shaman"],
    aggroRadius: 10,
  },
];

const legacyObstacles: WorldObstacleDefinition[] = [
  { id: "citadel-wall-west", x: 56, z: -63, width: 2.4, depth: 38, height: 7.4, kind: "outer_wall" },
  { id: "citadel-wall-east", x: 90, z: -63, width: 2.4, depth: 38, height: 7.4, kind: "outer_wall" },
  { id: "citadel-wall-south", x: 73, z: -82, width: 36, depth: 2.4, height: 7.8, kind: "outer_wall" },
  { id: "citadel-wall-north-west", x: 60.2, z: -44, width: 8.4, depth: 2.4, height: 6.8, kind: "outer_wall" },
  { id: "citadel-wall-north-east", x: 81.8, z: -44, width: 16.4, depth: 2.4, height: 6.8, kind: "outer_wall" },
  { id: "citadel-gatehouse-west", x: 64.6, z: -49.5, width: 2.8, depth: 7, height: 6.4, kind: "gatehouse" },
  { id: "citadel-gatehouse-east", x: 75.4, z: -49.5, width: 2.8, depth: 7, height: 6.4, kind: "gatehouse" },
  { id: "citadel-barracks-west", x: 60.4, z: -60, width: 3.2, depth: 12, height: 4.5, kind: "blocker" },
  { id: "citadel-armory-east", x: 85.6, z: -60, width: 3.2, depth: 12, height: 4.7, kind: "blocker" },
  { id: "citadel-keep-west", x: 65, z: -67, width: 2.2, depth: 20, height: 8.8, kind: "inner_wall" },
  { id: "citadel-keep-east", x: 81, z: -67, width: 2.2, depth: 20, height: 8.8, kind: "inner_wall" },
  { id: "citadel-keep-north-west", x: 69, z: -57, width: 6, depth: 2.2, height: 8.1, kind: "inner_wall" },
  { id: "citadel-keep-north-east", x: 77, z: -57, width: 6, depth: 2.2, height: 8.1, kind: "inner_wall" },
  { id: "citadel-keep-south", x: 73, z: -76, width: 14, depth: 2.2, height: 8.4, kind: "inner_wall" },
  { id: "citadel-chamber-west", x: 70.2, z: -68, width: 3.4, depth: 6.2, height: 4.4, kind: "blocker" },
  { id: "citadel-chamber-east", x: 75.8, z: -68, width: 3.4, depth: 6.2, height: 4.4, kind: "blocker" },
];

const legacyEnemyArchetypes: EnemyArchetypeDefinition[] = [
  {
    id: "goblin-scout",
    name: "Goblin Scout",
    kind: "standard",
    health: 62,
    damage: 8,
    speed: 2.6,
    range: 1.4,
    element: ElementType.Physical,
    scale: 0.95,
    visualKind: EnemyVisualKind.GoblinScout,
  },
  {
    id: "goblin-raider",
    name: "Goblin Raider",
    kind: "standard",
    health: 92,
    damage: 12,
    speed: 2.1,
    range: 1.4,
    element: ElementType.Physical,
    scale: 1,
    visualKind: EnemyVisualKind.GoblinRaider,
  },
  {
    id: "goblin-shaman",
    name: "Goblin Shaman",
    kind: "elite",
    health: 120,
    damage: 15,
    speed: 1.8,
    range: 7.8,
    element: ElementType.Lightning,
    scale: 1.05,
    visualKind: EnemyVisualKind.GoblinShaman,
  },
  {
    id: "goblin-elite",
    name: "Goblin Brute",
    kind: "elite",
    health: 168,
    damage: 18,
    speed: 2.15,
    range: 1.8,
    element: ElementType.Fire,
    scale: 1.15,
    visualKind: EnemyVisualKind.GoblinElite,
  },
  {
    id: "goblin-boss",
    name: "Goblin Warlord",
    kind: "boss",
    health: 560,
    damage: 22,
    speed: 1.7,
    range: 2.5,
    element: ElementType.Ice,
    scale: 1.8,
    visualKind: EnemyVisualKind.GoblinBoss,
  },
];

const legacyPathSegments: GroundPathSegment[] = [
  { x: -50, z: 52, w: 26, d: 8, level: 0.35, rotation: 0.12 },
  { x: -28, z: 34, w: 20, d: 7, level: 0.65, rotation: -0.28 },
  { x: -12, z: 16, w: 30, d: 8, level: 1.05, rotation: -0.52 },
  { x: 14, z: 8, w: 24, d: 7, level: 1.45, rotation: -0.18 },
  { x: 32, z: -10, w: 26, d: 8, level: 1.95, rotation: -0.46 },
  { x: 56, z: -30, w: 28, d: 8, level: 2.8, rotation: -0.42 },
  { x: 70, z: -44, w: 24, d: 8, level: 3.7, rotation: -0.42 },
  { x: 70, z: -52, w: 16, d: 10, level: 4.25, rotation: 0 },
];

const legacyHillProfiles: HillProfile[] = [
  { x: -76, z: 68, radius: 18, height: 1.15 },
  { x: -24, z: 24, radius: 18, height: 1.35 },
  { x: 10, z: 20, radius: 18, height: 1.1 },
  { x: 24, z: -10, radius: 22, height: 1.75 },
  { x: 48, z: 12, radius: 16, height: 1.05 },
  { x: 50, z: -28, radius: 20, height: 2.1 },
  { x: 82, z: -70, radius: 14, height: 0.95 },
];

function createBounds(regions: OverworldRegionDefinition[]): WorldBounds {
  return {
    minX: Math.min(...regions.map((region) => region.minX)) - WORLD_BOUNDS_PADDING,
    maxX: Math.max(...regions.map((region) => region.maxX)) + WORLD_BOUNDS_PADDING,
    minZ: Math.min(...regions.map((region) => region.minZ)) - WORLD_BOUNDS_PADDING,
    maxZ: Math.max(...regions.map((region) => region.maxZ)) + WORLD_BOUNDS_PADDING,
  };
}

function createZones(regions: OverworldRegionDefinition[]): ZonePlan[] {
  return regions.map((region) => ({
    id: `zone-${region.id}`,
    name: region.name,
    theme: region.theme,
    threat: region.threat,
    bounds: {
      minX: region.minX,
      maxX: region.maxX,
      minZ: region.minZ,
      maxZ: region.maxZ,
    },
    propFamilies: [...region.propFamilies],
    encounterIds: [...region.encounterIds],
    sourceRegionId: region.id,
  }));
}

function averagePoints(points: Array<{ x: number; z: number }>): { x: number; z: number } {
  const totals = points.reduce(
    (accumulator, point) => ({
      x: accumulator.x + point.x,
      z: accumulator.z + point.z,
    }),
    { x: 0, z: 0 },
  );

  return {
    x: totals.x / points.length,
    z: totals.z / points.length,
  };
}

function createPois(spawnPoints: OverworldSpawnPoint[], camps: CampDefinition[], patrolRoutes: PatrolRouteDefinition[]): POIPlan[] {
  return [
    ...spawnPoints.map((spawnPoint) => ({
      id: `poi-${spawnPoint.id}`,
      kind: "spawn_point" as const,
      x: spawnPoint.x,
      z: spawnPoint.z,
      sourceId: spawnPoint.id,
      radius: spawnPoint.safe ? 8 : 4,
    })),
    ...camps.map((camp) => ({
      id: `poi-${camp.id}`,
      kind: "camp" as const,
      x: camp.x,
      z: camp.z,
      sourceId: camp.id,
      radius: camp.radius,
    })),
    ...patrolRoutes.map((patrolRoute) => {
      const center = averagePoints(patrolRoute.points);
      return {
        id: `poi-${patrolRoute.id}`,
        kind: "patrol_route" as const,
        x: center.x,
        z: center.z,
        sourceId: patrolRoute.id,
        radius: patrolRoute.aggroRadius,
      };
    }),
  ];
}

export function generateLegacyWorld(): GeneratedWorld {
  return {
    worldId: LEGACY_WORLD_ID,
    seed: hashStringSeed(LEGACY_WORLD_ID),
    createdAt: LEGACY_WORLD_CREATED_AT,
    genVersion: LEGACY_WORLD_GEN_VERSION,
    params: {
      scenario: "legacy",
    },
    bounds: createBounds(legacyRegions),
    terrain: {
      hillProfiles: [...legacyHillProfiles],
      pathSegments: [...legacyPathSegments],
    },
    spawnPoints: [...legacySpawnPoints],
    regions: [...legacyRegions],
    camps: [...legacyCamps],
    patrolRoutes: [...legacyPatrolRoutes],
    obstacles: [...legacyObstacles],
    enemyArchetypes: [...legacyEnemyArchetypes],
    zones: createZones(legacyRegions),
    pois: createPois(legacySpawnPoints, legacyCamps, legacyPatrolRoutes),
    roads: [],
  };
}

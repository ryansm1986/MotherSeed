import type {
  CampDefinition,
  EnemyArchetypeDefinition,
  GeneratedWorld,
  HillProfile,
  LegacyTerrainDefinition,
  OverworldRegionDefinition,
  OverworldSpawnPoint,
  POIPlan,
  PatrolRouteDefinition,
  RoadPolyline,
  WorldBounds,
  WorldObstacleDefinition,
  WorldParams,
  ZonePlan,
} from "@motherseed/shared";
import { generateLegacyWorld } from "./legacyScenario.js";

export const CURRENT_GEN_VERSION = 0;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerp(start: number, end: number, alpha: number): number {
  return start + (end - start) * alpha;
}

function smoothstep(value: number, edge0: number, edge1: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function rotateToLocal(pointX: number, pointZ: number, originX: number, originZ: number, rotation: number): { x: number; z: number } {
  const dx = pointX - originX;
  const dz = pointZ - originZ;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

function rectInfluence(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  width: number,
  depth: number,
  feather: number,
  rotation = 0,
): number {
  const local = rotateToLocal(x, z, centerX, centerZ, rotation);
  const outsideX = Math.max(0, Math.abs(local.x) - width / 2);
  const outsideZ = Math.max(0, Math.abs(local.z) - depth / 2);
  const outsideDistance = Math.hypot(outsideX, outsideZ);
  if (outsideDistance <= 0) {
    return 1;
  }
  if (outsideDistance >= feather) {
    return 0;
  }
  return 1 - smoothstep(outsideDistance, 0, feather);
}

function hillContribution(x: number, z: number, hill: HillProfile): number {
  const distance = Math.hypot(x - hill.x, z - hill.z);
  if (distance >= hill.radius) {
    return 0;
  }
  const falloff = 1 - distance / hill.radius;
  return hill.height * falloff * falloff * (0.55 + falloff * 0.45);
}

export class World {
  public readonly worldId: string;
  public readonly seed: number;
  public readonly createdAt: string;
  public readonly genVersion: number;
  public readonly bounds: WorldBounds;
  public readonly params: WorldParams;
  public readonly terrain: LegacyTerrainDefinition;
  public readonly camps: readonly CampDefinition[];
  public readonly patrolRoutes: readonly PatrolRouteDefinition[];
  public readonly spawnPoints: readonly OverworldSpawnPoint[];
  public readonly regions: readonly OverworldRegionDefinition[];
  public readonly obstacles: readonly WorldObstacleDefinition[];
  public readonly enemyArchetypes: readonly EnemyArchetypeDefinition[];
  public readonly zones: readonly ZonePlan[];
  public readonly pois: readonly POIPlan[];
  public readonly roads: readonly RoadPolyline[];
  private readonly citadelBounds: WorldBounds | null;

  public constructor(private readonly data: GeneratedWorld) {
    this.worldId = data.worldId;
    this.seed = data.seed;
    this.createdAt = data.createdAt;
    this.genVersion = data.genVersion;
    this.bounds = data.bounds;
    this.params = data.params;
    this.terrain = data.terrain;
    this.camps = data.camps;
    this.patrolRoutes = data.patrolRoutes;
    this.spawnPoints = data.spawnPoints;
    this.regions = data.regions;
    this.obstacles = data.obstacles;
    this.enemyArchetypes = data.enemyArchetypes;
    this.zones = data.zones;
    this.pois = data.pois;
    this.roads = data.roads;
    this.citadelBounds = this.createCitadelBounds(data.obstacles);
  }

  public static fromLegacyScenario(): World {
    return new World(generateLegacyWorld());
  }

  public static fromGeneratedWorld(data: GeneratedWorld): World {
    return new World(data);
  }

  public toGeneratedWorld(): GeneratedWorld {
    return {
      ...this.data,
      bounds: { ...this.data.bounds },
      params: { ...this.data.params },
      terrain: {
        hillProfiles: this.data.terrain.hillProfiles.map((hill) => ({ ...hill })),
        pathSegments: this.data.terrain.pathSegments.map((segment) => ({ ...segment })),
      },
      spawnPoints: this.data.spawnPoints.map((spawnPoint) => ({ ...spawnPoint })),
      regions: this.data.regions.map((region) => ({
        ...region,
        propFamilies: [...region.propFamilies],
        encounterIds: [...region.encounterIds],
      })),
      camps: this.data.camps.map((camp) => ({
        ...camp,
        enemyArchetypes: [...camp.enemyArchetypes],
      })),
      patrolRoutes: this.data.patrolRoutes.map((route) => ({
        ...route,
        points: route.points.map((point) => ({ ...point })),
        enemyArchetypes: [...route.enemyArchetypes],
      })),
      obstacles: this.data.obstacles.map((obstacle) => ({ ...obstacle })),
      enemyArchetypes: this.data.enemyArchetypes.map((archetype) => ({ ...archetype })),
      zones: this.data.zones.map((zone) => ({
        ...zone,
        bounds: { ...zone.bounds },
        propFamilies: [...zone.propFamilies],
        encounterIds: [...zone.encounterIds],
      })),
      pois: this.data.pois.map((poi) => ({ ...poi })),
      roads: this.data.roads.map((road) => ({
        ...road,
        points: road.points.map((point) => ({ ...point })),
      })),
    };
  }

  public withMetadata(metadata: Partial<Pick<GeneratedWorld, "worldId" | "seed" | "createdAt" | "genVersion" | "params">>): World {
    return new World({
      ...this.toGeneratedWorld(),
      ...metadata,
      params: metadata.params ? { ...metadata.params } : { ...this.params },
    });
  }

  public getBounds(): WorldBounds {
    return this.bounds;
  }

  public getRegionAt(x: number, z: number): OverworldRegionDefinition | undefined {
    return this.regions.find((region) => x >= region.minX && x <= region.maxX && z >= region.minZ && z <= region.maxZ);
  }

  public getCamp(id: string): CampDefinition | undefined {
    return this.camps.find((camp) => camp.id === id);
  }

  public getEnemyArchetype(id: string): EnemyArchetypeDefinition | undefined {
    return this.enemyArchetypes.find((archetype) => archetype.id === id);
  }

  public getSpawnPoint(id: string): OverworldSpawnPoint | undefined {
    return this.spawnPoints.find((spawnPoint) => spawnPoint.id === id);
  }

  public getDefaultSafeSpawnPoint(): OverworldSpawnPoint {
    return this.spawnPoints.find((spawnPoint) => spawnPoint.safe) ?? this.spawnPoints[0]!;
  }

  public findSafeSpawnPointNear(x: number, z: number, radius: number): OverworldSpawnPoint | undefined {
    return this.spawnPoints.find((spawnPoint) => spawnPoint.safe && Math.hypot(spawnPoint.x - x, spawnPoint.z - z) <= radius);
  }

  public getCampsIntersecting(x: number, z: number, radius: number): CampDefinition[] {
    return this.camps.filter((camp) => Math.hypot(camp.x - x, camp.z - z) <= camp.radius + radius);
  }

  public getObstaclesInBox(minX: number, maxX: number, minZ: number, maxZ: number): WorldObstacleDefinition[] {
    return this.obstacles.filter((obstacle) => {
      const obstacleMinX = obstacle.x - obstacle.width / 2;
      const obstacleMaxX = obstacle.x + obstacle.width / 2;
      const obstacleMinZ = obstacle.z - obstacle.depth / 2;
      const obstacleMaxZ = obstacle.z + obstacle.depth / 2;
      return obstacleMaxX >= minX && obstacleMinX <= maxX && obstacleMaxZ >= minZ && obstacleMinZ <= maxZ;
    });
  }

  public getHeightAt(x: number, z: number): number {
    const riseProgress = smoothstep(x * 0.62 - z * 0.32, -70, 76);
    let height =
      0.08 +
      riseProgress * 1.55 +
      Math.sin(x * 0.055) * 0.16 +
      Math.cos(z * 0.06) * 0.22 +
      Math.sin((x + z) * 0.08) * 0.12;

    for (const hill of this.data.terrain.hillProfiles) {
      height += hillContribution(x, z, hill);
    }

    for (const segment of this.data.terrain.pathSegments) {
      const influence = rectInfluence(x, z, segment.x, segment.z, segment.w + 7, segment.d + 5, 6.5, segment.rotation);
      height = lerp(height, segment.level, influence * 0.92);
    }

    if (this.citadelBounds) {
      const citadelCenterX = (this.citadelBounds.minX + this.citadelBounds.maxX) / 2;
      const citadelCenterZ = (this.citadelBounds.minZ + this.citadelBounds.maxZ) / 2;
      const citadelWidth = this.citadelBounds.maxX - this.citadelBounds.minX;
      const citadelDepth = this.citadelBounds.maxZ - this.citadelBounds.minZ;
      const citadelPlateau = rectInfluence(x, z, citadelCenterX, citadelCenterZ, citadelWidth + 6, citadelDepth + 6, 8);
      height = lerp(height, 4.2, citadelPlateau * 0.95);
    }

    const keepPlateau = rectInfluence(x, z, 73, -67, 18, 22, 4.2);
    height = lerp(height, 5.15, keepPlateau);

    const throneDais = rectInfluence(x, z, 73, -73.5, 10, 5, 2.4);
    height = lerp(height, 5.85, throneDais * 0.92);

    return height;
  }

  private createCitadelBounds(obstacles: readonly WorldObstacleDefinition[]): WorldBounds | null {
    const citadelObstacles = obstacles.filter((obstacle) => obstacle.id.startsWith("citadel-"));
    if (citadelObstacles.length === 0) {
      return null;
    }

    return {
      minX: Math.min(...citadelObstacles.map((obstacle) => obstacle.x - obstacle.width / 2)),
      maxX: Math.max(...citadelObstacles.map((obstacle) => obstacle.x + obstacle.width / 2)),
      minZ: Math.min(...citadelObstacles.map((obstacle) => obstacle.z - obstacle.depth / 2)),
      maxZ: Math.max(...citadelObstacles.map((obstacle) => obstacle.z + obstacle.depth / 2)),
    };
  }
}

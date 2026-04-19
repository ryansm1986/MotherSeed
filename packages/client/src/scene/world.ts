import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import RAPIER from "@dimforge/rapier3d-compat";
import { CHUNK_SAMPLE_COUNT, CHUNK_SIZE, type ChunkData, EnemyVisualKind, hashStringSeed, overworldCamps, overworldPatrolRoutes, overworldRegions, SeededRng, WeaponFamily, worldObstacles } from "@motherseed/shared";
import type { InputSnapshot } from "../player/controller";
import type { ClientSettings } from "../types";
import { RemoteEnemyView, RemotePlayerView, RoomStateView } from "../types";

type PropSector = {
  center: THREE.Vector3;
  group: THREE.Group;
  alwaysVisible?: boolean;
  kind?: "decor" | "foliage";
};

type HpBarRig = {
  group: THREE.Group;
  fill: THREE.Mesh;
};

type AttackTelegraphRig = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  geometryKey: string;
};

type PlayerModelTemplate = {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
};

type StaticModelTemplate = {
  scene: THREE.Object3D;
  size: THREE.Vector3;
};

type StaticPlacementOptions = {
  alignToGround?: boolean;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  x?: number;
  y?: number;
  yOffset?: number;
  z?: number;
};

type ActorAnimationRig = {
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  activeClip: string | null;
};

type ActorParts = {
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weapon: THREE.Group;
  accent?: THREE.Object3D;
};

type ActorRig = {
  root: THREE.Group;
  aura: THREE.Mesh;
  weaponGlow: THREE.Mesh;
  hpBar: HpBarRig;
  shadow: THREE.Mesh;
  telegraph: AttackTelegraphRig | undefined;
  parts: ActorParts;
  seed: number;
  displayX: number;
  displayZ: number;
  displayY: number;
  lastX: number;
  lastZ: number;
  facing: number;
  familyOrKind: string;
  lastAnimationState: string;
  lastAnimationTimer: number;
  lastAttackPhase: string;
  lastAttackKind: string;
  animAge: number;
  lastHp: number;
  usesPackModel: boolean;
  animationRig?: ActorAnimationRig;
};

type LootRig = {
  root: THREE.Group;
  glow: THREE.Mesh;
};

type ChunkView = {
  id: string;
  root: THREE.Group;
  terrain: THREE.Mesh;
};

type EffectInstance = {
  group: THREE.Group;
  age: number;
  ttl: number;
  update: (progress: number, deltaSeconds: number) => void;
};

type GrassShaderUniforms = {
  uTime: { value: number };
  uWindDirection: { value: THREE.Vector2 };
  uInteractor: { value: THREE.Vector3 };
  uInteractRadius: { value: number };
  uBladeHeight: { value: number };
};

type TextureLoadOptions = {
  colorSpace?: THREE.ColorSpace;
  flipY?: boolean;
  repeat?: { x: number; y: number };
};

const ENEMY_MODEL_PATHS: Record<string, string> = {
  [EnemyVisualKind.GoblinScout]: "/assets/packs/ultimate-monsters/Big/glTF/Orc.gltf",
  [EnemyVisualKind.GoblinRaider]: "/assets/packs/ultimate-monsters/Big/glTF/Tribal.gltf",
  [EnemyVisualKind.GoblinShaman]: "/assets/packs/ultimate-monsters/Big/glTF/BlueDemon.gltf",
  [EnemyVisualKind.GoblinElite]: "/assets/packs/ultimate-monsters/Big/glTF/Orc_Skull.gltf",
  [EnemyVisualKind.GoblinBoss]: "/assets/packs/ultimate-monsters/Big/glTF/Yeti.gltf",
};

const STATIC_ENVIRONMENT_MODEL_PATHS: Record<string, string> = {
  castleDrawbridge: "/assets/packs/kenney-castle-kit/Models/GLB format/bridge-draw.glb",
  castleFlagBannerLong: "/assets/packs/kenney-castle-kit/Models/GLB format/flag-banner-long.glb",
  castleFlagPennant: "/assets/packs/kenney-castle-kit/Models/GLB format/flag-pennant.glb",
  castleFlagWide: "/assets/packs/kenney-castle-kit/Models/GLB format/flag-wide.glb",
  castleRocksLarge: "/assets/packs/kenney-castle-kit/Models/GLB format/rocks-large.glb",
  castleRocksSmall: "/assets/packs/kenney-castle-kit/Models/GLB format/rocks-small.glb",
  castleSiegeRam: "/assets/packs/kenney-castle-kit/Models/GLB format/siege-ram.glb",
  castleSiegeTower: "/assets/packs/kenney-castle-kit/Models/GLB format/siege-tower.glb",
  castleStairs: "/assets/packs/kenney-castle-kit/Models/GLB format/stairs-stone-square.glb",
  castleTowerBase: "/assets/packs/kenney-castle-kit/Models/GLB format/tower-square-base.glb",
  castleTowerMid: "/assets/packs/kenney-castle-kit/Models/GLB format/tower-square-mid.glb",
  castleTowerTop: "/assets/packs/kenney-castle-kit/Models/GLB format/tower-square-top-roof-high.glb",
  castleTreeLarge: "/assets/packs/kenney-castle-kit/Models/GLB format/tree-large.glb",
  castleTreeLog: "/assets/packs/kenney-castle-kit/Models/GLB format/tree-log.glb",
  castleTreeSmall: "/assets/packs/kenney-castle-kit/Models/GLB format/tree-small.glb",
  castleTreeTrunk: "/assets/packs/kenney-castle-kit/Models/GLB format/tree-trunk.glb",
  castleWall: "/assets/packs/kenney-castle-kit/Models/GLB format/wall.glb",
  castleWallGate: "/assets/packs/kenney-castle-kit/Models/GLB format/wall-narrow-gate.glb",
  castleWallHalf: "/assets/packs/kenney-castle-kit/Models/GLB format/wall-half.glb",
  castleWallModular: "/assets/packs/kenney-castle-kit/Models/GLB format/wall-half-modular.glb",
  castleWallPillar: "/assets/packs/kenney-castle-kit/Models/GLB format/wall-pillar.glb",
  rtsArchery: "/assets/packs/ultimate-fantasy-rts/glTF/Archery_FirstAge_Level3.gltf",
  rtsBarracks: "/assets/packs/ultimate-fantasy-rts/glTF/Barracks_FirstAge_Level3.gltf",
  rtsBarrel: "/assets/packs/ultimate-fantasy-rts/glTF/Barrel.gltf",
  rtsCrate: "/assets/packs/ultimate-fantasy-rts/glTF/Crate.gltf",
  rtsCrateStack1: "/assets/packs/ultimate-fantasy-rts/glTF/Crate_Stack1.gltf",
  rtsCrateStack2: "/assets/packs/ultimate-fantasy-rts/glTF/Crate_Stack2.gltf",
  rtsHouse: "/assets/packs/ultimate-fantasy-rts/glTF/Houses_SecondAge_3_Level2.gltf",
};

const CASTLE_WALL_SCALE = 4.2;
const CASTLE_TOWER_SCALE = 5.2;
const CASTLE_PROP_SCALE = 3.4;
const RTS_BUILDING_SCALE = 5.0;
const RTS_PROP_SCALE = 4.5;
const CHUNK_SAMPLE_STEP = CHUNK_SIZE / (CHUNK_SAMPLE_COUNT - 1);

const WORLD_MIN_X = Math.min(...overworldRegions.map((region) => region.minX)) - 7;
const WORLD_MAX_X = Math.max(...overworldRegions.map((region) => region.maxX)) + 7;
const WORLD_MIN_Z = Math.min(...overworldRegions.map((region) => region.minZ)) - 7;
const WORLD_MAX_Z = Math.max(...overworldRegions.map((region) => region.maxZ)) + 7;
const MAP_SIZE = Math.max(WORLD_MAX_X - WORLD_MIN_X, WORLD_MAX_Z - WORLD_MIN_Z);
const HALF_MAP = MAP_SIZE / 2;
const VISIBILITY_RADIUS = 95;

type GroundPathSegment = {
  x: number;
  z: number;
  w: number;
  d: number;
  level: number;
  rotation: number;
};

type HillProfile = {
  x: number;
  z: number;
  radius: number;
  height: number;
};

const PATH_SEGMENTS: GroundPathSegment[] = [
  { x: -50, z: 52, w: 26, d: 8, level: 0.35, rotation: 0.12 },
  { x: -28, z: 34, w: 20, d: 7, level: 0.65, rotation: -0.28 },
  { x: -12, z: 16, w: 30, d: 8, level: 1.05, rotation: -0.52 },
  { x: 14, z: 8, w: 24, d: 7, level: 1.45, rotation: -0.18 },
  { x: 32, z: -10, w: 26, d: 8, level: 1.95, rotation: -0.46 },
  { x: 56, z: -30, w: 28, d: 8, level: 2.8, rotation: -0.42 },
  { x: 70, z: -44, w: 24, d: 8, level: 3.7, rotation: -0.42 },
  { x: 70, z: -52, w: 16, d: 10, level: 4.25, rotation: 0 },
];

const HILL_PROFILES: HillProfile[] = [
  { x: -76, z: 68, radius: 18, height: 1.15 },
  { x: -24, z: 24, radius: 18, height: 1.35 },
  { x: 10, z: 20, radius: 18, height: 1.1 },
  { x: 24, z: -10, radius: 22, height: 1.75 },
  { x: 48, z: 12, radius: 16, height: 1.05 },
  { x: 50, z: -28, radius: 20, height: 2.1 },
  { x: 82, z: -70, radius: 14, height: 0.95 },
];

const CITADEL_OBSTACLES = worldObstacles.filter((obstacle) => obstacle.id.startsWith("citadel-"));
const CITADEL_MIN_X = Math.min(...CITADEL_OBSTACLES.map((obstacle) => obstacle.x - obstacle.width / 2));
const CITADEL_MAX_X = Math.max(...CITADEL_OBSTACLES.map((obstacle) => obstacle.x + obstacle.width / 2));
const CITADEL_MIN_Z = Math.min(...CITADEL_OBSTACLES.map((obstacle) => obstacle.z - obstacle.depth / 2));
const CITADEL_MAX_Z = Math.max(...CITADEL_OBSTACLES.map((obstacle) => obstacle.z + obstacle.depth / 2));
const CITADEL_CENTER_X = (CITADEL_MIN_X + CITADEL_MAX_X) / 2;
const CITADEL_CENTER_Z = (CITADEL_MIN_Z + CITADEL_MAX_Z) / 2;
const CITADEL_WIDTH = CITADEL_MAX_X - CITADEL_MIN_X;
const CITADEL_DEPTH = CITADEL_MAX_Z - CITADEL_MIN_Z;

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
  return 1 - THREE.MathUtils.smoothstep(outsideDistance, 0, feather);
}

function hillContribution(x: number, z: number, hill: HillProfile): number {
  const distance = Math.hypot(x - hill.x, z - hill.z);
  if (distance >= hill.radius) {
    return 0;
  }
  const falloff = 1 - distance / hill.radius;
  return hill.height * falloff * falloff * (0.55 + falloff * 0.45);
}

function sampleGroundHeight(x: number, z: number): number {
  const riseProgress = THREE.MathUtils.smoothstep(x * 0.62 - z * 0.32, -70, 76);
  let height =
    0.08 +
    riseProgress * 1.55 +
    Math.sin(x * 0.055) * 0.16 +
    Math.cos(z * 0.06) * 0.22 +
    Math.sin((x + z) * 0.08) * 0.12;

  for (const hill of HILL_PROFILES) {
    height += hillContribution(x, z, hill);
  }

  for (const segment of PATH_SEGMENTS) {
    const influence = rectInfluence(x, z, segment.x, segment.z, segment.w + 7, segment.d + 5, 6.5, segment.rotation);
    height = THREE.MathUtils.lerp(height, segment.level, influence * 0.92);
  }

  const citadelPlateau = rectInfluence(x, z, CITADEL_CENTER_X, CITADEL_CENTER_Z, CITADEL_WIDTH + 6, CITADEL_DEPTH + 6, 8);
  height = THREE.MathUtils.lerp(height, 4.2, citadelPlateau * 0.95);

  const keepPlateau = rectInfluence(x, z, 73, -67, 18, 22, 4.2);
  height = THREE.MathUtils.lerp(height, 5.15, keepPlateau);

  const throneDais = rectInfluence(x, z, 73, -73.5, 10, 5, 2.4);
  height = THREE.MathUtils.lerp(height, 5.85, throneDais * 0.92);

  return height;
}

function rarityColor(rarity: string): string {
  switch (rarity) {
    case "epic":
      return "#ff93f6";
    case "rare":
      return "#7fd8ff";
    case "magic":
      return "#9ff5cb";
    default:
      return "#ffe29a";
  }
}

function reactionColor(tag: string): string {
  if (tag.includes("burn")) {
    return "#ff9b53";
  }
  if (tag.includes("shock")) {
    return "#86c9ff";
  }
  if (tag.includes("venom")) {
    return "#9dfb87";
  }
  if (tag.includes("frost") || tag.includes("heal")) {
    return "#c1f0ff";
  }
  return "#ffd57e";
}

function regionColor(theme: string): string {
  switch (theme) {
    case "refuge":
      return "#506b45";
    case "causeway":
      return "#5b5846";
    case "thicket":
      return "#314f33";
    case "citadel":
      return "#70675b";
    case "rise":
      return "#665a4c";
    default:
      return "#46544a";
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randRange(rng: SeededRng, min: number, max: number): number {
  return min + rng.next() * (max - min);
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let delta = target - current;
  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return current + delta * alpha;
}

function normalizeAngle(angle: number): number {
  while (angle > Math.PI) {
    angle -= Math.PI * 2;
  }
  while (angle < -Math.PI) {
    angle += Math.PI * 2;
  }
  return angle;
}

function createMaterial(color: string, emissive = "#000000", emissiveIntensity = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    roughness: 0.88,
    metalness: 0.1,
    flatShading: true,
  });
}

function createTerrainMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: "#b6c99a",
    emissive: "#1a2518",
    emissiveIntensity: 0.03,
    roughness: 0.96,
    metalness: 0,
    normalScale: new THREE.Vector2(0.5, 0.5),
  });
}

function createHpBar(): HpBarRig {
  const group = new THREE.Group();
  const background = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.16),
    new THREE.MeshBasicMaterial({ color: "#281012", transparent: true, opacity: 0.7 }),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.1),
    new THREE.MeshBasicMaterial({ color: "#9dff8b" }),
  );
  background.position.z = 0.01;
  fill.position.x = -0.02;
  group.add(background);
  group.add(fill);
  return { group, fill };
}

function enemyAttackColor(element: string): string {
  switch (element) {
    case "fire":
      return "#ff9863";
    case "lightning":
      return "#8dd5ff";
    case "ice":
      return "#d8f6ff";
    case "poison":
      return "#9dfb87";
    default:
      return "#ffd17e";
  }
}

function createAttackTelegraph(): AttackTelegraphRig {
  const material = new THREE.MeshBasicMaterial({
    color: "#ffd17e",
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 7;
  const root = new THREE.Group();
  root.visible = false;
  root.position.y = 0.08;
  root.add(mesh);
  return { root, mesh, material, geometryKey: "" };
}

function createWeaponMesh(family: string, color: string): THREE.Group {
  const weapon = new THREE.Group();
  const shaftMaterial = createMaterial("#7b6450", "#24180a", 0.05);
  const bladeMaterial = createMaterial(color, color, 0.08);
  switch (family) {
    case WeaponFamily.Axe: {
      const haft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 0.12), shaftMaterial);
      haft.position.y = -0.55;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.16), bladeMaterial);
      head.position.set(0.24, 0.02, 0);
      weapon.add(haft, head);
      break;
    }
    case WeaponFamily.Dagger: {
      const haft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.82, 0.1), shaftMaterial);
      haft.position.y = -0.36;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 0.12), bladeMaterial);
      blade.position.y = 0.26;
      weapon.add(haft, blade);
      break;
    }
    case WeaponFamily.Staff:
    case WeaponFamily.Wand: {
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.12, family === WeaponFamily.Staff ? 1.7 : 1.15, 0.12), shaftMaterial);
      shaft.position.y = family === WeaponFamily.Staff ? -0.72 : -0.45;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(family === WeaponFamily.Staff ? 0.24 : 0.18, 0), bladeMaterial);
      crystal.position.y = family === WeaponFamily.Staff ? 0.26 : 0.14;
      weapon.add(shaft, crystal);
      break;
    }
    case WeaponFamily.Fist: {
      const gauntlet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.32), bladeMaterial);
      gauntlet.position.set(0, 0.04, 0.02);
      weapon.add(gauntlet);
      break;
    }
    default: {
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), shaftMaterial);
      hilt.position.y = -0.44;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.12, 0.14), bladeMaterial);
      blade.position.y = 0.22;
      weapon.add(hilt, blade);
      break;
    }
  }
  return weapon;
}

function createWarriorRig(color: string, family: string, seed: number): ActorRig {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 18),
    new THREE.MeshBasicMaterial({ color: "#09110b", transparent: true, opacity: 0.38 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.78, 1.08, 36),
    new THREE.MeshBasicMaterial({
      color: "#c9f898",
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.035;
  root.add(aura);

  const body = new THREE.Group();
  body.position.y = 0.92;
  root.add(body);

  const armor = createMaterial(color, color, 0.08);
  const trim = createMaterial("#c8d5bf", "#64756e", 0.05);
  const cloth = createMaterial("#6b4934", "#2b1a10", 0.03);
  const skin = createMaterial("#ddb690", "#624632", 0.02);

  const torso = new THREE.Group();
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.05, 0.52), armor);
  chest.position.y = 0.25;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.56), trim);
  belt.position.y = -0.36;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.44), cloth);
  skirt.position.set(0, -0.6, 0.05);
  torso.add(chest, belt, skirt);
  body.add(torso);

  const head = new THREE.Group();
  head.position.y = 0.92;
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skin);
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.3, 0.46), trim);
  helmet.position.y = 0.16;
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.5), createMaterial("#9d5034", "#492214", 0.04));
  crest.position.y = 0.42;
  head.add(face, helmet, crest);
  body.add(head);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.6, 0.54, 0);
  const leftUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), armor);
  leftUpperArm.position.y = -0.3;
  const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.18), trim);
  leftForearm.position.y = -0.82;
  leftArm.add(leftUpperArm, leftForearm);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.6, 0.54, 0);
  const rightUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), armor);
  rightUpperArm.position.y = -0.3;
  const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.18), trim);
  rightForearm.position.y = -0.82;
  rightArm.add(rightUpperArm, rightForearm);
  body.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, -0.38, 0);
  const leftThigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.24), cloth);
  leftThigh.position.y = -0.36;
  const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.78, 0.26), trim);
  leftBoot.position.y = -0.92;
  leftLeg.add(leftThigh, leftBoot);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, -0.38, 0);
  const rightThigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.24), cloth);
  rightThigh.position.y = -0.36;
  const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.78, 0.26), trim);
  rightBoot.position.y = -0.92;
  rightLeg.add(rightThigh, rightBoot);
  body.add(rightLeg);

  const weapon = createWeaponMesh(family, color);
  weapon.position.set(0.06, -1.1, 0.04);
  rightArm.add(weapon);

  const weaponGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 12, 12),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26 }),
  );
  weaponGlow.position.set(0, 0.32, 0);
  weapon.add(weaponGlow);

  const hpBar = createHpBar();
  hpBar.group.position.y = 2.35;
  root.add(hpBar.group);

  return {
    root,
    aura,
    weaponGlow,
    hpBar,
    shadow,
    telegraph: undefined,
    parts: { body, torso, head, leftArm, rightArm, leftLeg, rightLeg, weapon, accent: crest },
    seed,
    displayX: 0,
    displayZ: 0,
    displayY: 0,
    lastX: 0,
    lastZ: 0,
    facing: 0,
    familyOrKind: family,
    lastAnimationState: "idle",
    lastAnimationTimer: 0,
    lastAttackPhase: "idle",
    lastAttackKind: "none",
    animAge: 0,
    lastHp: 0,
    usesPackModel: false,
  };
}

function createPackWarriorRig(color: string, family: string, seed: number, template: PlayerModelTemplate): ActorRig {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 18),
    new THREE.MeshBasicMaterial({ color: "#09110b", transparent: true, opacity: 0.34 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.78, 1.08, 36),
    new THREE.MeshBasicMaterial({
      color: "#c9f898",
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.035;
  root.add(aura);

  const body = new THREE.Group();
  root.add(body);

  const model = cloneSkeleton(template.scene);
  body.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of template.clips) {
    actions.set(clip.name, mixer.clipAction(clip));
  }

  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const weapon = new THREE.Group();

  const weaponMount = model.getObjectByName("Weapon.R") ?? model.getObjectByName("Warrior_Sword") ?? body;
  weapon.position.set(0, 0.16, 0);
  weaponMount.add(weapon);

  const weaponGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 12, 12),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26 }),
  );
  weapon.add(weaponGlow);

  const hpBar = createHpBar();
  hpBar.group.position.y = 2.35;
  root.add(hpBar.group);

  return {
    root,
    aura,
    weaponGlow,
    hpBar,
    shadow,
    telegraph: undefined,
    parts: { body, torso, head, leftArm, rightArm, leftLeg, rightLeg, weapon },
    seed,
    displayX: 0,
    displayZ: 0,
    displayY: 0,
    lastX: 0,
    lastZ: 0,
    facing: 0,
    familyOrKind: family,
    lastAnimationState: "idle",
    lastAnimationTimer: 0,
    lastAttackPhase: "idle",
    lastAttackKind: "none",
    animAge: 0,
    lastHp: 0,
    usesPackModel: true,
    animationRig: {
      mixer,
      actions,
      activeClip: null,
    },
  };
}

function createPackEnemyRig(kind: string, scale: number, seed: number, template: PlayerModelTemplate): ActorRig {
  const palette = goblinPalette(kind);
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.74 * scale, 18),
    new THREE.MeshBasicMaterial({ color: "#070d08", transparent: true, opacity: 0.34 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.74 * scale, 0.98 * scale, 32),
    new THREE.MeshBasicMaterial({
      color: palette.glow,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.035;
  root.add(aura);

  const body = new THREE.Group();
  body.scale.setScalar(scale);
  root.add(body);

  const model = cloneSkeleton(template.scene);
  body.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of template.clips) {
    actions.set(clip.name, mixer.clipAction(clip));
  }

  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const weapon = new THREE.Group();

  let weaponMount: THREE.Object3D = body;
  model.traverse((child) => {
    if (weaponMount === body && child.name.toLowerCase().includes("weapon")) {
      weaponMount = child;
    }
  });
  weapon.position.set(0, 0.18, 0);
  weaponMount.add(weapon);

  const weaponGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.12 * scale, 10, 10),
    new THREE.MeshBasicMaterial({ color: palette.glow, transparent: true, opacity: 0.2 }),
  );
  weapon.add(weaponGlow);

  const hpBar = createHpBar();
  hpBar.group.position.y = 2.05 * scale;
  root.add(hpBar.group);

  const telegraph = createAttackTelegraph();
  root.add(telegraph.root);

  return {
    root,
    aura,
    weaponGlow,
    hpBar,
    shadow,
    telegraph,
    parts: { body, torso, head, leftArm, rightArm, leftLeg, rightLeg, weapon },
    seed,
    displayX: 0,
    displayZ: 0,
    displayY: 0,
    lastX: 0,
    lastZ: 0,
    facing: 0,
    familyOrKind: kind,
    lastAnimationState: "idle",
    lastAnimationTimer: 0,
    lastAttackPhase: "idle",
    lastAttackKind: "none",
    animAge: 0,
    lastHp: 0,
    usesPackModel: true,
    animationRig: {
      mixer,
      actions,
      activeClip: null,
    },
  };
}

function goblinPalette(kind: string): { skin: string; cloth: string; metal: string; glow: string } {
  switch (kind) {
    case EnemyVisualKind.GoblinShaman:
      return { skin: "#7ba865", cloth: "#4f3f68", metal: "#9bd4ff", glow: "#7fd8ff" };
    case EnemyVisualKind.GoblinElite:
      return { skin: "#6b8d52", cloth: "#7a4028", metal: "#f6d07d", glow: "#ffbc72" };
    case EnemyVisualKind.GoblinBoss:
      return { skin: "#8fa069", cloth: "#6a3227", metal: "#d9d3bf", glow: "#ff8a66" };
    case EnemyVisualKind.GoblinRaider:
      return { skin: "#76a258", cloth: "#6e4f35", metal: "#c8d5bf", glow: "#f7da83" };
    default:
      return { skin: "#7ea75b", cloth: "#55623a", metal: "#b9c58c", glow: "#9dfb87" };
  }
}

function createGoblinRig(kind: string, scale: number, seed: number): ActorRig {
  const palette = goblinPalette(kind);
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.78 * scale, 18),
    new THREE.MeshBasicMaterial({ color: "#070d08", transparent: true, opacity: 0.36 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.74 * scale, 0.98 * scale, 32),
    new THREE.MeshBasicMaterial({
      color: palette.glow,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.035;
  root.add(aura);

  const body = new THREE.Group();
  body.position.y = 0.82 * scale;
  body.rotation.z = -0.12;
  root.add(body);

  const skin = createMaterial(palette.skin, "#20301a", 0.04);
  const cloth = createMaterial(palette.cloth, "#23130d", 0.04);
  const metal = createMaterial(palette.metal, "#454130", 0.05);

  const torso = new THREE.Group();
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.66 * scale, 0.78 * scale, 0.44 * scale), cloth);
  spine.position.y = 0.1 * scale;
  torso.add(spine);
  body.add(torso);

  const head = new THREE.Group();
  head.position.set(0.14 * scale, 0.7 * scale, 0);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.44 * scale, 0.42 * scale, 0.4 * scale), skin);
  const earLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.28 * scale, 0.08 * scale), skin);
  earLeft.position.set(-0.28 * scale, 0.1 * scale, 0);
  earLeft.rotation.z = 0.55;
  const earRight = earLeft.clone();
  earRight.position.x = 0.28 * scale;
  earRight.rotation.z = -0.55;
  head.add(skull, earLeft, earRight);
  body.add(head);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.42 * scale, 0.4 * scale, 0);
  const leftUpper = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.56 * scale, 0.16 * scale), skin);
  leftUpper.position.y = -0.26 * scale;
  const leftFore = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.64 * scale, 0.14 * scale), cloth);
  leftFore.position.y = -0.72 * scale;
  leftArm.add(leftUpper, leftFore);
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.4 * scale, 0.38 * scale, 0);
  const rightUpper = new THREE.Mesh(new THREE.BoxGeometry(0.16 * scale, 0.56 * scale, 0.16 * scale), skin);
  rightUpper.position.y = -0.26 * scale;
  const rightFore = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.64 * scale, 0.14 * scale), cloth);
  rightFore.position.y = -0.72 * scale;
  rightArm.add(rightUpper, rightFore);
  body.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16 * scale, -0.22 * scale, 0);
  const leftShin = new THREE.Mesh(new THREE.BoxGeometry(0.18 * scale, 0.72 * scale, 0.2 * scale), skin);
  leftShin.position.y = -0.5 * scale;
  leftLeg.add(leftShin);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14 * scale, -0.22 * scale, 0);
  const rightShin = new THREE.Mesh(new THREE.BoxGeometry(0.18 * scale, 0.72 * scale, 0.2 * scale), skin);
  rightShin.position.y = -0.5 * scale;
  rightLeg.add(rightShin);
  body.add(rightLeg);

  const weaponFamily = kind === EnemyVisualKind.GoblinShaman ? WeaponFamily.Wand : WeaponFamily.Axe;
  const weapon = createWeaponMesh(weaponFamily, palette.glow);
  weapon.scale.setScalar(scale * (kind === EnemyVisualKind.GoblinBoss ? 1.15 : 0.82));
  weapon.position.set(0.02 * scale, -0.92 * scale, 0.05 * scale);
  rightArm.add(weapon);

  const weaponGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.12 * scale, 10, 10),
    new THREE.MeshBasicMaterial({ color: palette.glow, transparent: true, opacity: 0.2 }),
  );
  weaponGlow.position.set(0, 0.28 * scale, 0);
  weapon.add(weaponGlow);

  const hpBar = createHpBar();
  hpBar.group.position.y = 2.05 * scale;
  root.add(hpBar.group);
  const telegraph = createAttackTelegraph();
  root.add(telegraph.root);

  return {
    root,
    aura,
    weaponGlow,
    hpBar,
    shadow,
    telegraph,
    parts: { body, torso, head, leftArm, rightArm, leftLeg, rightLeg, weapon },
    seed,
    displayX: 0,
    displayZ: 0,
    displayY: 0,
    lastX: 0,
    lastZ: 0,
    facing: 0,
    familyOrKind: kind,
    lastAnimationState: "idle",
    lastAnimationTimer: 0,
    lastAttackPhase: "idle",
    lastAttackKind: "none",
    animAge: 0,
    lastHp: 0,
    usesPackModel: false,
  };
}

function createLootRig(rarity: string): LootRig {
  const color = rarityColor(rarity);
  const root = new THREE.Group();
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.44, 0.22, 6),
    createMaterial("#6d573f", "#22140b", 0.03),
  );
  pedestal.position.y = 0.12;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    createMaterial(color, color, 0.1),
  );
  gem.position.y = 0.72;
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.06, 10, 28),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5 }),
  );
  glow.rotation.x = Math.PI / 2;
  glow.position.y = 0.18;
  root.add(pedestal, gem, glow);
  return { root, glow };
}

export class WorldView {
  public readonly renderer: THREE.WebGLRenderer;

  private readonly viewportElement: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.1, 260);
  private readonly playerRigs = new Map<string, ActorRig>();
  private readonly enemyRigs = new Map<string, ActorRig>();
  private readonly lootRigs = new Map<string, LootRig>();
  private readonly chunkViews = new Map<string, ChunkView>();
  private readonly chunkData = new Map<string, ChunkData>();
  private readonly propSectors: PropSector[] = [];
  private readonly clock = new THREE.Clock();
  private readonly physicsWorld: RAPIER.World;
  private readonly resizeObserver: ResizeObserver;
  private readonly worldRoot = new THREE.Group();
  private readonly pathRoot = new THREE.Group();
  private readonly boundaryRoot = new THREE.Group();
  private readonly propRoot = new THREE.Group();
  private readonly citadelRoot = new THREE.Group();
  private readonly actorRoot = new THREE.Group();
  private readonly lootRoot = new THREE.Group();
  private readonly effectRoot = new THREE.Group();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly terrainMaterial = createTerrainMaterial();
  private readonly chunkRoadMaterial = createMaterial("#806c54", "#2b2217", 0.02);
  private readonly grassInteractor = new THREE.Vector3(9999, 0, 9999);
  private readonly grassWindDirection = new THREE.Vector2(0.88, 0.36).normalize();
  private readonly cameraLookTarget = new THREE.Vector3();
  private readonly cameraFocusPoint = new THREE.Vector3();
  private readonly effects: EffectInstance[] = [];
  private readonly handleResizeEvent = () => this.handleResize();
  private readonly handleMouseMoveEvent = (event: MouseEvent) => this.handleMouseMove(event);
  private readonly handleMouseDownEvent = (event: MouseEvent) => this.handleMouseDown(event);
  private readonly handleMouseUpEvent = (event: MouseEvent) => this.handleMouseUp(event);
  private readonly handleWindowBlurEvent = () => this.handleWindowBlur();
  private readonly dangerLight = new THREE.DirectionalLight("#ffca7a", 0.45);
  private readonly ambient = new THREE.HemisphereLight("#d9ecd1", "#0d120f", 1.3);
  private readonly aimMarker = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.08, 12, 28),
    new THREE.MeshBasicMaterial({ color: "#d8f4a5", transparent: true, opacity: 0.7 }),
  );
  private readonly areaWash = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshBasicMaterial({ color: "#5f8a58", transparent: true, opacity: 0.05, side: THREE.DoubleSide }),
  );

  private localPlayerId: string | null = null;
  private cameraInputEnabled = false;
  private cameraDragActive = false;
  private disposed = false;
  private pointerOverViewport = false;
  private pointerScreenX = 0;
  private pointerScreenY = 0;
  private lastDragX = 0;
  private lastDragY = 0;
  private mouseDownX = 0;
  private mouseDownY = 0;
  private dragDistance = 0;
  private invertCameraX = false;
  private invertCameraY = false;
  private orbitYaw = 0;
  private orbitPitch = 0.62;
  private currentAimPoint = new THREE.Vector3(0, 0, -6);
  private latestState: RoomStateView | null = null;
  private selectedTargetEnemyId: string | null = null;
  private pendingTargetSelection: string | null | undefined;
  private grassMaterial: THREE.MeshStandardMaterial | null = null;
  private grassShaderUniforms: GrassShaderUniforms | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private playerModelTemplate: PlayerModelTemplate | null = null;
  private readonly enemyModelTemplates = new Map<string, PlayerModelTemplate>();
  private readonly staticModelTemplates = new Map<string, StaticModelTemplate>();

  public constructor(container: HTMLElement) {
    this.viewportElement = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.shadowMap.enabled = false;
    container.append(this.renderer.domElement);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();
    this.scene.background = new THREE.Color("#9ab6a2");
    this.scene.fog = new THREE.Fog("#9cb39b", 70, 165);
    this.camera.position.set(0, 8.8, 9.4);
    this.physicsWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.setupScene();
    void this.loadEnvironmentAssets();
    this.renderer.domElement.addEventListener("contextmenu", this.preventContextMenu);
    window.addEventListener("mousedown", this.handleMouseDownEvent);
    window.addEventListener("resize", this.handleResizeEvent);
    window.addEventListener("mousemove", this.handleMouseMoveEvent);
    window.addEventListener("mouseup", this.handleMouseUpEvent);
    window.addEventListener("blur", this.handleWindowBlurEvent);
  }

  public setLocalPlayerId(playerId: string): void {
    this.localPlayerId = playerId;
  }

  public setCameraInputEnabled(enabled: boolean): void {
    this.cameraInputEnabled = enabled;
    if (!enabled) {
      this.pointerOverViewport = false;
      this.stopCameraDrag();
    }
  }

  public setCameraSettings(settings: ClientSettings): void {
    this.invertCameraX = settings.invertCameraX;
    this.invertCameraY = settings.invertCameraY;
  }

  public setSelectedTargetEnemyId(targetEnemyId: string | null): void {
    this.selectedTargetEnemyId = targetEnemyId;
  }

  public consumeTargetSelection(): string | null | undefined {
    const next = this.pendingTargetSelection;
    this.pendingTargetSelection = undefined;
    return next;
  }

  public getCursorState(): { x: number; y: number; visible: boolean; dragging: boolean } {
    return {
      x: this.pointerScreenX,
      y: this.pointerScreenY,
      visible: this.cameraInputEnabled && (this.pointerOverViewport || this.cameraDragActive),
      dragging: this.cameraDragActive,
    };
  }

  public getMovementVector(input: InputSnapshot): { x: number; z: number } {
    if (input.moveX === 0 && input.moveZ === 0) {
      return { x: 0, z: 0 };
    }
    const forwardX = Math.sin(this.orbitYaw);
    const forwardZ = -Math.cos(this.orbitYaw);
    const rightX = Math.cos(this.orbitYaw);
    const rightZ = Math.sin(this.orbitYaw);
    const worldX = rightX * input.moveX - forwardX * input.moveZ;
    const worldZ = rightZ * input.moveX - forwardZ * input.moveZ;
    const length = Math.hypot(worldX, worldZ) || 1;
    return { x: worldX / length, z: worldZ / length };
  }

  public update(state: RoomStateView, chunks: ChunkData[]): void {
    this.latestState = state;
    const deltaSeconds = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;
    this.syncChunks(chunks);
    this.physicsWorld.step();
    this.syncPlayers(state, deltaSeconds, elapsed);
    this.syncEnemies(state, deltaSeconds, elapsed);
    this.syncLoot(state, elapsed);
    this.updateEffects(deltaSeconds);
    this.updateSectorVisibility(state);
    this.updateEncounterFeedback(state);
    this.updateCamera(state);
    this.updateGrass(state, elapsed);
    this.renderer.render(this.scene, this.camera);
  }

  public getAimVector(state: RoomStateView): { x: number; z: number } {
    const localPlayer = state.players.find((player) => player.id === this.localPlayerId) ?? state.players[0];
    if (!localPlayer) {
      return { x: 0, z: -1 };
    }
    const localRig = this.playerRigs.get(localPlayer.id);
    const focusX = localRig?.displayX ?? localPlayer.x;
    const focusZ = localRig?.displayZ ?? localPlayer.z;
    const aimX = Math.sin(this.orbitYaw);
    const aimZ = -Math.cos(this.orbitYaw);
    const aimTargetX = focusX + aimX * 8;
    const aimTargetZ = focusZ + aimZ * 8;
    const groundY = this.getGroundHeight(aimTargetX, aimTargetZ);
    this.currentAimPoint.set(aimTargetX, groundY, aimTargetZ);
    this.aimMarker.position.set(this.currentAimPoint.x, groundY + 0.12, this.currentAimPoint.z);
    return { x: aimX, z: aimZ };
  }

  public dispose(): void {
    this.disposed = true;
    this.stopCameraDrag();
    this.resizeObserver.disconnect();
    for (const view of this.chunkViews.values()) {
      this.disposeChunkView(view);
    }
    this.chunkViews.clear();
    this.chunkData.clear();
    this.clearGroup(this.pathRoot);
    this.clearGroup(this.boundaryRoot);
    this.clearGroup(this.propRoot);
    this.clearGroup(this.citadelRoot);
    this.renderer.domElement.removeEventListener("contextmenu", this.preventContextMenu);
    window.removeEventListener("mousedown", this.handleMouseDownEvent);
    window.removeEventListener("resize", this.handleResizeEvent);
    window.removeEventListener("mousemove", this.handleMouseMoveEvent);
    window.removeEventListener("mouseup", this.handleMouseUpEvent);
    window.removeEventListener("blur", this.handleWindowBlurEvent);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private setupScene(): void {
    this.scene.add(this.ambient);
    this.dangerLight.position.set(28, 46, 18);
    this.scene.add(this.dangerLight);
    this.scene.add(this.worldRoot, this.actorRoot, this.lootRoot, this.effectRoot);

    this.aimMarker.rotation.x = Math.PI / 2;
    this.scene.add(this.aimMarker);

    this.areaWash.rotation.x = -Math.PI / 2;
    this.areaWash.position.y = 0.04;
    this.scene.add(this.areaWash);

    const underlay = new THREE.Mesh(
      new THREE.BoxGeometry(MAP_SIZE + 22, 5.5, MAP_SIZE + 22),
      createMaterial("#485044", "#151a15", 0.02),
    );
    underlay.position.y = -2.9;
    this.worldRoot.add(underlay);
    this.terrainMesh = this.createTerrainMesh();
    this.worldRoot.add(this.terrainMesh);
    this.worldRoot.add(this.pathRoot, this.boundaryRoot, this.propRoot, this.citadelRoot);
    this.rebuildStaticEnvironment();
  }

  private rebuildStaticEnvironment(): void {
    this.clearGroup(this.pathRoot);
    this.clearGroup(this.boundaryRoot);
    this.clearGroup(this.propRoot);
    this.clearGroup(this.citadelRoot);
    this.clearPropSectors("decor");
    this.buildPaths();
    this.buildCitadel();
    this.buildBoundaries();
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      this.disposeObjectResources(child);
    }
    group.clear();
  }

  private clearPropSectors(kind: "decor" | "foliage"): void {
    for (let index = this.propSectors.length - 1; index >= 0; index -= 1) {
      if (this.propSectors[index]?.kind === kind) {
        this.propSectors.splice(index, 1);
      }
    }
  }

  private buildPaths(): void {
    if (this.staticModelTemplates.size > 0) {
      this.addStaticModel(this.pathRoot, "castleStairs", {
        x: 55.5,
        z: -30.5,
        scale: 4.6,
        rotationY: Math.PI / 2,
        yOffset: 0.04,
      });
      this.addStaticModel(this.pathRoot, "castleStairs", {
        x: 69.5,
        z: -44.5,
        scale: 4.8,
        rotationY: Math.PI,
        yOffset: 0.04,
      });
    }
  }

  private buildBoundaries(): void {
    const cliffMaterial = createMaterial("#485048", "#151b17", 0.02);
    const placements = [
      { x: (WORLD_MIN_X + WORLD_MAX_X) / 2, z: WORLD_MAX_Z + 7, w: MAP_SIZE + 28, h: 9, d: 12 },
      { x: (WORLD_MIN_X + WORLD_MAX_X) / 2, z: WORLD_MIN_Z - 7, w: MAP_SIZE + 28, h: 10, d: 12 },
      { x: WORLD_MAX_X + 7, z: (WORLD_MIN_Z + WORLD_MAX_Z) / 2, w: 12, h: 10, d: MAP_SIZE + 28 },
      { x: WORLD_MIN_X - 7, z: (WORLD_MIN_Z + WORLD_MAX_Z) / 2, w: 12, h: 10, d: MAP_SIZE + 28 },
    ];
    for (const placement of placements) {
      const cliff = new THREE.Mesh(new THREE.BoxGeometry(placement.w, placement.h, placement.d), cliffMaterial);
      cliff.position.set(placement.x, this.getGroundHeight(placement.x, placement.z) + placement.h / 2 - 3.2, placement.z);
      this.boundaryRoot.add(cliff);
    }

    if (this.staticModelTemplates.size === 0) {
      for (let index = 0; index < 24; index += 1) {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(2.4 + (index % 4) * 0.45, 0),
          createMaterial("#566055", "#1c201b", 0.03),
        );
        const angle = (Math.PI * 2 * index) / 24;
        const x = Math.cos(angle) * (HALF_MAP + 8);
        const z = Math.sin(angle) * (HALF_MAP + 8);
        rock.position.set(x, this.getGroundHeight(x, z) + 1.2 + (index % 3), z);
        rock.rotation.set(index * 0.2, index * 0.4, index * 0.1);
        this.boundaryRoot.add(rock);
      }
      return;
    }

    const rng = new SeededRng(hashStringSeed("boundary-assets"));
    for (let index = 0; index < 34; index += 1) {
      const angle = (Math.PI * 2 * index) / 34;
      const radius = HALF_MAP + randRange(rng, 7, 14);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const primaryKey = index % 3 === 0 ? "castleTreeLarge" : index % 2 === 0 ? "castleRocksLarge" : "castleTreeSmall";
      const primaryScale = primaryKey.includes("Tree") ? randRange(rng, 3.7, 5.4) : randRange(rng, 2.7, 4.5);
      this.addStaticModel(this.boundaryRoot, primaryKey, {
        x,
        z,
        scale: primaryScale,
        rotationY: randRange(rng, 0, Math.PI * 2),
        yOffset: primaryKey.includes("Tree") ? 0.02 : 0,
      });

      if (rng.chance(0.7)) {
        this.addStaticModel(this.boundaryRoot, rng.chance(0.5) ? "castleRocksSmall" : "castleRocksLarge", {
          x: x + randRange(rng, -3.6, 3.6),
          z: z + randRange(rng, -3.6, 3.6),
          scale: randRange(rng, 2.2, 3.5),
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
    }
  }

  private buildProps(): void {
    for (const region of overworldRegions) {
      const rng = new SeededRng(hashStringSeed(region.id));
      const group = new THREE.Group();
      const center = new THREE.Vector3((region.minX + region.maxX) / 2, 0, (region.minZ + region.maxZ) / 2);
      this.addRegionLandmarks(group, region, rng);
      const propCount = region.theme === "citadel" ? 0 : region.theme === "rise" ? 18 : region.theme === "thicket" ? 26 : 16;
      for (let index = 0; index < propCount; index += 1) {
        let x = randRange(rng, region.minX + 4, region.maxX - 4);
        let z = randRange(rng, region.minZ + 4, region.maxZ - 4);
        let attempts = 0;
        while (
          attempts < 6 &&
          region.theme !== "citadel" &&
          x >= CITADEL_MIN_X - 2 &&
          x <= CITADEL_MAX_X + 2 &&
          z >= CITADEL_MIN_Z - 2 &&
          z <= CITADEL_MAX_Z + 2
        ) {
          x = randRange(rng, region.minX + 4, region.maxX - 4);
          z = randRange(rng, region.minZ + 4, region.maxZ - 4);
          attempts += 1;
        }
        const family = rng.pick(region.propFamilies);
        group.add(this.createProp(family, rng, x, z));
      }
      for (const camp of overworldCamps.filter((entry) => region.encounterIds.includes(entry.id))) {
        group.add(this.createCampMarker(camp.x, camp.z, camp.elite));
      }
      for (const patrol of overworldPatrolRoutes.filter((entry) => region.encounterIds.includes(entry.id))) {
        patrol.points.forEach((point, index) => {
          if (index % 2 === 0) {
            group.add(this.createPatrolMarker(point.x, point.z));
          }
        });
      }
      this.propRoot.add(group);
      this.propSectors.push({ center, group, alwaysVisible: region.theme === "rise" || region.theme === "citadel", kind: "decor" });
    }
  }

  private getGroundHeight(x: number, z: number): number {
    const chunk = this.getChunkForPosition(x, z);
    if (chunk) {
      return this.sampleChunkHeight(chunk, x, z);
    }
    return sampleGroundHeight(x, z);
  }

  private createTerrainMesh(): THREE.Mesh {
    const size = MAP_SIZE + 12;
    const geometry = new THREE.PlaneGeometry(size, size, 1, 1);
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
      positions.setZ(index, -1.8);
    }
    geometry.computeVertexNormals();
    const terrain = new THREE.Mesh(geometry, this.terrainMaterial);
    terrain.rotation.x = -Math.PI / 2;
    return terrain;
  }

  private async loadEnvironmentAssets(): Promise<void> {
    const results = await Promise.allSettled([
      this.loadTerrainTextures(),
      this.loadPlayerModel(),
      this.loadEnemyModels(),
      this.loadStaticEnvironmentModels(),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        console.error("Failed to load world environment asset.", result.reason);
      }
    }

    if (!this.disposed) {
      this.rebuildStaticEnvironment();
      this.rebuildChunkViews();
    }
  }

  private loadTexture(url: string, options: TextureLoadOptions = {}): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      this.textureLoader.load(
        url,
        (texture) => {
          if (this.disposed) {
            texture.dispose();
            resolve(texture);
            return;
          }
          texture.colorSpace = options.colorSpace ?? THREE.NoColorSpace;
          texture.flipY = options.flipY ?? texture.flipY;
          if (options.repeat) {
            texture.wrapS = THREE.RepeatWrapping;
            texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set(options.repeat.x, options.repeat.y);
          }
          texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
          texture.needsUpdate = true;
          resolve(texture);
        },
        undefined,
        reject,
      );
    });
  }

  private async loadTerrainTextures(): Promise<void> {
    const terrainRepeat = Math.max(10, Math.round(MAP_SIZE / 6));
    const repeat = { x: terrainRepeat, y: terrainRepeat };
    const [colorMap, normalMap, roughnessMap] = await Promise.all([
      this.loadTexture("/assets/grass/Grass007_1K-JPG/Grass007_1K-JPG_Color.jpg", { colorSpace: THREE.SRGBColorSpace, repeat }),
      this.loadTexture("/assets/grass/Grass007_1K-JPG/Grass007_1K-JPG_NormalGL.jpg", { repeat }),
      this.loadTexture("/assets/grass/Grass007_1K-JPG/Grass007_1K-JPG_Roughness.jpg", { repeat }),
    ]);
    if (this.disposed) {
      colorMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      return;
    }
    this.terrainMaterial.map = colorMap;
    this.terrainMaterial.normalMap = normalMap;
    this.terrainMaterial.roughnessMap = roughnessMap;
    this.terrainMaterial.needsUpdate = true;
  }

  private async loadGrassField(): Promise<void> {
    const loader = new GLTFLoader();
    const [gltf, alphaMap] = await Promise.all([
      loader.loadAsync("/assets/grass/polyhaven/grass_medium_02/grass_medium_02_1k.gltf"),
      this.loadTexture("/assets/grass/polyhaven/grass_medium_02/textures/grass_medium_02_alpha_1k.png", { flipY: false }),
    ]);
    if (this.disposed) {
      alphaMap.dispose();
      return;
    }

    gltf.scene.updateMatrixWorld(true);
    const sourceMeshes: THREE.Mesh[] = [];
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        sourceMeshes.push(child);
      }
    });
    if (sourceMeshes.length === 0) {
      alphaMap.dispose();
      return;
    }

    const firstSourceMesh = sourceMeshes[0];
    if (!firstSourceMesh) {
      alphaMap.dispose();
      return;
    }

    const sourceMaterial = firstSourceMesh.material;
    if (!(sourceMaterial instanceof THREE.MeshStandardMaterial)) {
      alphaMap.dispose();
      return;
    }

    this.grassMaterial = this.createGrassMaterial(sourceMaterial, alphaMap);
    this.buildGrassField(sourceMeshes, this.grassMaterial);
  }

  private async loadPlayerModel(): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync("/assets/packs/rpg-character-pack/glTF/Warrior.gltf");
    if (this.disposed) {
      return;
    }
    const scene = this.normalizeCharacterModel(gltf.scene, 1.92);
    this.playerModelTemplate = {
      scene,
      clips: gltf.animations,
    };
  }

  private async loadEnemyModels(): Promise<void> {
    const loader = new GLTFLoader();
    const results = await Promise.all(
      Object.entries(ENEMY_MODEL_PATHS).map(async ([kind, url]) => {
        const gltf = await loader.loadAsync(url);
        if (this.disposed) {
          return null;
        }
        return [
          kind,
          {
            scene: this.normalizeCharacterModel(gltf.scene, 1.7),
            clips: gltf.animations,
          },
        ] as const;
      }),
    );

    if (this.disposed) {
      return;
    }

    for (const entry of results) {
      if (!entry) {
        continue;
      }
      this.enemyModelTemplates.set(entry[0], entry[1]);
    }
  }

  private async loadStaticEnvironmentModels(): Promise<void> {
    const loader = new GLTFLoader();
    const results = await Promise.allSettled(
      Object.entries(STATIC_ENVIRONMENT_MODEL_PATHS).map(async ([key, url]) => {
        const gltf = await loader.loadAsync(encodeURI(url));
        if (this.disposed) {
          return null;
        }
        return [key, this.normalizeStaticEnvironmentModel(gltf.scene)] as const;
      }),
    );

    if (this.disposed) {
      return;
    }

    for (const result of results) {
      if (result.status === "rejected") {
        console.error("Failed to load static environment model.", result.reason);
        continue;
      }
      const entry = result.value;
      if (!entry) {
        continue;
      }
      this.staticModelTemplates.set(entry[0], entry[1]);
    }
  }

  private normalizeCharacterModel(source: THREE.Object3D, targetHeight: number): THREE.Object3D {
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = size.y > 0.0001 ? targetHeight / size.y : 1;

    source.scale.setScalar(scale);
    source.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    source.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.frustumCulled = false;
      }
    });
    source.updateMatrixWorld(true);
    return source;
  }

  private normalizeStaticEnvironmentModel(source: THREE.Object3D): StaticModelTemplate {
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    source.position.set(-center.x, -bounds.min.y, -center.z);
    source.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.frustumCulled = false;
      }
    });
    source.updateMatrixWorld(true);
    return { scene: source, size };
  }

  private cloneStaticModel(key: string): THREE.Object3D | null {
    const template = this.staticModelTemplates.get(key);
    if (!template) {
      return null;
    }
    const clone = template.scene.clone(true);
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.disposeGeometry = false;
        child.userData.sharedMaterial = true;
      }
    });
    return clone;
  }

  private getStaticModelSize(key: string): THREE.Vector3 | null {
    return this.staticModelTemplates.get(key)?.size ?? null;
  }

  private applyStaticPlacement(object: THREE.Object3D, options: StaticPlacementOptions): void {
    const scaleX = options.scaleX ?? options.scale ?? 1;
    const scaleY = options.scaleY ?? options.scale ?? 1;
    const scaleZ = options.scaleZ ?? options.scale ?? 1;
    object.scale.set(scaleX, scaleY, scaleZ);
    object.position.set(options.x ?? 0, options.y ?? 0, options.z ?? 0);
    object.rotation.set(options.rotationX ?? 0, options.rotationY ?? 0, options.rotationZ ?? 0);
  }

  private addStaticModel(target: THREE.Object3D, key: string, options: StaticPlacementOptions): THREE.Object3D | null {
    const model = this.cloneStaticModel(key);
    if (!model) {
      return null;
    }
    const x = options.x ?? 0;
    const z = options.z ?? 0;
    const y =
      options.alignToGround === false
        ? options.y ?? 0
        : this.getGroundHeight(x, z) + (options.yOffset ?? 0);
    this.applyStaticPlacement(model, { ...options, x, y, z });
    target.add(model);
    return model;
  }

  private addStaticModelLocal(target: THREE.Object3D, key: string, options: StaticPlacementOptions = {}): THREE.Object3D | null {
    const model = this.cloneStaticModel(key);
    if (!model) {
      return null;
    }
    this.applyStaticPlacement(model, options);
    target.add(model);
    return model;
  }

  private createGrassMaterial(sourceMaterial: THREE.MeshStandardMaterial, alphaMap: THREE.Texture): THREE.MeshStandardMaterial {
    alphaMap.colorSpace = THREE.NoColorSpace;
    alphaMap.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    alphaMap.needsUpdate = true;

    if (sourceMaterial.map) {
      sourceMaterial.map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    if (sourceMaterial.normalMap) {
      sourceMaterial.normalMap.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    if (sourceMaterial.roughnessMap) {
      sourceMaterial.roughnessMap.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }

    const material = new THREE.MeshStandardMaterial({
      color: "#d7e3af",
      emissive: "#15200f",
      emissiveIntensity: 0.04,
      map: sourceMaterial.map ?? null,
      normalMap: sourceMaterial.normalMap ?? null,
      roughnessMap: sourceMaterial.roughnessMap ?? null,
      metalnessMap: sourceMaterial.metalnessMap ?? null,
      alphaMap,
      alphaTest: 0.42,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.96,
      metalness: 0,
      normalScale: new THREE.Vector2(0.72, 0.72),
    });

    const uniforms: GrassShaderUniforms = {
      uTime: { value: 0 },
      uWindDirection: { value: this.grassWindDirection.clone() },
      uInteractor: { value: this.grassInteractor },
      uInteractRadius: { value: 3.2 },
      uBladeHeight: { value: 0.42 },
    };

    material.onBeforeCompile = (shader) => {
      this.grassShaderUniforms = uniforms;
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWindDirection = uniforms.uWindDirection;
      shader.uniforms.uInteractor = uniforms.uInteractor;
      shader.uniforms.uInteractRadius = uniforms.uInteractRadius;
      shader.uniforms.uBladeHeight = uniforms.uBladeHeight;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uTime;
uniform vec2 uWindDirection;
uniform vec3 uInteractor;
uniform float uInteractRadius;
uniform float uBladeHeight;
`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vec4 tuftWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float bladeMask = clamp((position.y + 0.01) / uBladeHeight, 0.0, 1.0);
float windPhase = uTime * 1.75 + dot(tuftWorld.xz, uWindDirection * 2.8);
float gust = sin(windPhase) * 0.08 + cos(windPhase * 0.47 + tuftWorld.x * 1.6) * 0.04;
transformed.x += gust * bladeMask;
transformed.z += gust * 0.55 * bladeMask;

vec2 toInteractor = tuftWorld.xz - uInteractor.xz;
float interactorDistance = length(toInteractor);
float interactStrength = (1.0 - smoothstep(0.0, uInteractRadius, interactorDistance)) * bladeMask;
if (interactorDistance > 0.0001) {
  vec2 away = normalize(toInteractor);
  transformed.x += away.x * interactStrength * 0.34;
  transformed.z += away.y * interactStrength * 0.34;
  transformed.y -= interactStrength * 0.18;
}
`,
        );
    };
    material.customProgramCacheKey = () => "motherseed-grass-v1";
    return material;
  }

  private buildGrassField(sourceMeshes: THREE.Mesh[], material: THREE.MeshStandardMaterial): void {
    for (const region of overworldRegions) {
      if (region.theme === "citadel") {
        continue;
      }

      const group = new THREE.Group();
      const center = new THREE.Vector3((region.minX + region.maxX) / 2, 0, (region.minZ + region.maxZ) / 2);
      const rng = new SeededRng(hashStringSeed(`${region.id}-grass-field`));
      const targetCount =
        region.theme === "thicket" ? 140 : region.theme === "rise" ? 80 : region.theme === "causeway" ? 64 : 92;
      const placements: THREE.Matrix4[] = [];
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const matrix = new THREE.Matrix4();

      let attempts = 0;
      while (placements.length < targetCount && attempts < targetCount * 14) {
        attempts += 1;
        const x = randRange(rng, region.minX + 2, region.maxX - 2);
        const z = randRange(rng, region.minZ + 2, region.maxZ - 2);
        if (!this.isGrassPlacementValid(region.theme, x, z)) {
          continue;
        }

        const groundY = this.getGroundHeight(x, z);
        position.set(x, groundY + 0.01, z);
        quaternion.setFromEuler(new THREE.Euler(0, randRange(rng, 0, Math.PI * 2), 0));
        const heightScale = randRange(rng, 0.82, 1.34);
        const widthScale = heightScale * randRange(rng, 0.88, 1.08);
        scale.set(widthScale, heightScale, widthScale);
        matrix.compose(position, quaternion, scale);
        placements.push(matrix.clone());
      }

      if (placements.length === 0) {
        continue;
      }

      for (const sourceMesh of sourceMeshes) {
        const geometry = sourceMesh.geometry.clone();
        geometry.applyMatrix4(sourceMesh.matrixWorld);
        const instancedMesh = new THREE.InstancedMesh(geometry, material, placements.length);
        instancedMesh.castShadow = false;
        instancedMesh.receiveShadow = false;
        for (let index = 0; index < placements.length; index += 1) {
          const placement = placements[index];
          if (!placement) {
            continue;
          }
          instancedMesh.setMatrixAt(index, placement);
        }
        instancedMesh.instanceMatrix.needsUpdate = true;
        group.add(instancedMesh);
      }

      this.worldRoot.add(group);
      this.propSectors.push({ center, group, alwaysVisible: region.theme === "rise", kind: "foliage" });
    }
  }

  private isGrassPlacementValid(regionTheme: string, x: number, z: number): boolean {
    if (x >= CITADEL_MIN_X - 3 && x <= CITADEL_MAX_X + 3 && z >= CITADEL_MIN_Z - 3 && z <= CITADEL_MAX_Z + 3) {
      return false;
    }

    for (const segment of PATH_SEGMENTS) {
      if (rectInfluence(x, z, segment.x, segment.z, segment.w + 5, segment.d + 5, 4.5, segment.rotation) > 0.18) {
        return false;
      }
    }

    const groundY = this.getGroundHeight(x, z);
    const slope =
      Math.abs(groundY - this.getGroundHeight(x + 0.7, z)) +
      Math.abs(groundY - this.getGroundHeight(x - 0.7, z)) +
      Math.abs(groundY - this.getGroundHeight(x, z + 0.7)) +
      Math.abs(groundY - this.getGroundHeight(x, z - 0.7));

    if (slope > 1.2) {
      return false;
    }

    if (regionTheme === "causeway" && groundY > 2.8) {
      return false;
    }

    return true;
  }

  private updateGrass(state: RoomStateView, elapsed: number): void {
    if (!this.grassShaderUniforms) {
      return;
    }

    this.grassShaderUniforms.uTime.value = elapsed;
    const localPlayer = state.players.find((player) => player.id === this.localPlayerId) ?? state.players[0];
    if (!localPlayer) {
      this.grassInteractor.set(9999, 0, 9999);
      return;
    }

    const localRig = this.playerRigs.get(localPlayer.id);
    const focusX = localRig?.displayX ?? localPlayer.x;
    const focusZ = localRig?.displayZ ?? localPlayer.z;
    this.grassInteractor.set(focusX, 0, focusZ);
  }

  private buildCitadel(): void {
    if (this.staticModelTemplates.has("castleWall") && this.staticModelTemplates.has("castleTowerBase")) {
      const floorMaterial = createMaterial("#878074", "#27231d", 0.02);
      const trimMaterial = createMaterial("#948d81", "#312c25", 0.03);

      const courtyardFloor = new THREE.Mesh(new THREE.BoxGeometry(CITADEL_WIDTH - 3.5, 0.34, CITADEL_DEPTH - 4.5), floorMaterial);
      courtyardFloor.position.set(CITADEL_CENTER_X, this.getGroundHeight(CITADEL_CENTER_X, CITADEL_CENTER_Z) + 0.12, CITADEL_CENTER_Z);
      this.citadelRoot.add(courtyardFloor);

      const keepFloor = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.4, 19.2), trimMaterial);
      keepFloor.position.set(73, this.getGroundHeight(73, -67) + 0.18, -67);
      this.citadelRoot.add(keepFloor);

      const throneDais = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.72, 4.6), trimMaterial);
      throneDais.position.set(73, this.getGroundHeight(73, -73.5) + 0.36, -73.5);
      this.citadelRoot.add(throneDais);

      this.addCastleWallRun(this.citadelRoot, 56, -82, 90, -82, "castleWall", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 56, -82, 56, -44, "castleWall", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 90, -82, 90, -44, "castleWall", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 56, -44, 60.2, -44, "castleWallHalf", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 81.8, -44, 90, -44, "castleWallHalf", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 65, -76, 65, -57.4, "castleWall", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 81, -76, 81, -57.4, "castleWall", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 66, -57, 71.6, -57, "castleWallHalf", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 74.4, -57, 80, -57, "castleWallHalf", CASTLE_WALL_SCALE);
      this.addCastleWallRun(this.citadelRoot, 66, -76, 80, -76, "castleWall", CASTLE_WALL_SCALE);

      this.addCastleTowerStack(this.citadelRoot, 56.6, -44.6, 1, CASTLE_TOWER_SCALE);
      this.addCastleTowerStack(this.citadelRoot, 89.4, -44.6, 1, CASTLE_TOWER_SCALE);
      this.addCastleTowerStack(this.citadelRoot, 56.6, -81.4, 1, CASTLE_TOWER_SCALE);
      this.addCastleTowerStack(this.citadelRoot, 89.4, -81.4, 1, CASTLE_TOWER_SCALE);
      this.addCastleTowerStack(this.citadelRoot, 64.6, -49.5, 1, 4.8);
      this.addCastleTowerStack(this.citadelRoot, 75.4, -49.5, 1, 4.8);

      this.addStaticModel(this.citadelRoot, "castleWallGate", {
        x: 70,
        z: -44,
        scale: 4.6,
        rotationY: -Math.PI / 2,
        yOffset: 0.05,
      });
      this.addStaticModel(this.citadelRoot, "castleDrawbridge", {
        x: 70,
        z: -40.2,
        scale: 4.8,
        rotationY: Math.PI,
        yOffset: 0.04,
      });

      this.addStaticModel(this.citadelRoot, "rtsBarracks", {
        x: 60.4,
        z: -60,
        scale: RTS_BUILDING_SCALE,
        rotationY: Math.PI / 2,
        yOffset: 0.02,
      });
      this.addStaticModel(this.citadelRoot, "rtsArchery", {
        x: 85.6,
        z: -60,
        scale: RTS_BUILDING_SCALE,
        rotationY: -Math.PI / 2,
        yOffset: 0.02,
      });
      this.addStaticModel(this.citadelRoot, "rtsHouse", {
        x: 70.2,
        z: -68,
        scale: 5.1,
        rotationY: Math.PI / 2,
        yOffset: 0.02,
      });
      this.addStaticModel(this.citadelRoot, "rtsHouse", {
        x: 75.8,
        z: -68,
        scale: 5.1,
        rotationY: -Math.PI / 2,
        yOffset: 0.02,
      });

      this.addStaticModel(this.citadelRoot, "castleStairs", {
        x: 73,
        z: -58.8,
        scale: 4.6,
        rotationY: Math.PI,
        yOffset: 0.02,
      });
      this.addStaticModel(this.citadelRoot, "castleStairs", {
        x: 73,
        z: -71.1,
        scale: 3.9,
        rotationY: Math.PI,
        yOffset: 0.03,
      });

      const bannerPositions = [
        { key: "castleFlagBannerLong", x: 63.6, z: -46.2, scale: 4.2, rotationY: 0 },
        { key: "castleFlagBannerLong", x: 76.6, z: -46.2, scale: 4.2, rotationY: 0 },
        { key: "castleFlagWide", x: 69.2, z: -58.2, scale: 4.4, rotationY: Math.PI / 2 },
        { key: "castleFlagWide", x: 76.8, z: -58.2, scale: 4.4, rotationY: -Math.PI / 2 },
      ];
      for (const banner of bannerPositions) {
        this.addStaticModel(this.citadelRoot, banner.key, {
          x: banner.x,
          z: banner.z,
          scale: banner.scale,
          rotationY: banner.rotationY,
          yOffset: 0.04,
        });
      }

      const courtyardProps = [
        { key: "rtsCrateStack2", x: 60.5, z: -52.5, scale: RTS_PROP_SCALE, rotationY: Math.PI * 0.1 },
        { key: "rtsBarrel", x: 61.8, z: -53.8, scale: RTS_PROP_SCALE, rotationY: 0 },
        { key: "rtsCrateStack1", x: 84.3, z: -53.1, scale: RTS_PROP_SCALE, rotationY: -Math.PI * 0.15 },
        { key: "rtsBarrel", x: 83.4, z: -54.2, scale: RTS_PROP_SCALE, rotationY: 0 },
      ];
      for (const prop of courtyardProps) {
        this.addStaticModel(this.citadelRoot, prop.key, {
          x: prop.x,
          z: prop.z,
          scale: prop.scale,
          rotationY: prop.rotationY,
          yOffset: 0.02,
        });
      }
      return;
    }

    const group = new THREE.Group();
    const stone = createMaterial("#857d70", "#2d2822", 0.03);
    const trim = createMaterial("#a89f90", "#3d3730", 0.03);
    const ember = new THREE.MeshBasicMaterial({ color: "#ffbf72", transparent: true, opacity: 0.78 });

    const foundationHeight = 1.4;
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(CITADEL_WIDTH + 3, foundationHeight, CITADEL_DEPTH + 3), stone);
    foundation.position.set(
      CITADEL_CENTER_X,
      this.getGroundHeight(CITADEL_CENTER_X, CITADEL_CENTER_Z) - foundationHeight / 2 + 0.1,
      CITADEL_CENTER_Z,
    );
    group.add(foundation);

    for (const obstacle of CITADEL_OBSTACLES) {
      const wall = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(obstacle.width, obstacle.height, obstacle.depth), stone);
      body.position.y = obstacle.height / 2;
      wall.add(body);

      if (obstacle.kind !== "blocker") {
        const topWidth = Math.max(0.8, obstacle.width + 0.25);
        const topDepth = Math.max(0.8, obstacle.depth + 0.25);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(topWidth, 0.34, topDepth), trim);
        cap.position.y = obstacle.height + 0.15;
        wall.add(cap);

        const alongWidth = obstacle.width >= obstacle.depth;
        const span = alongWidth ? obstacle.width : obstacle.depth;
        const merlonCount = Math.max(2, Math.floor(span / 2.4));
        for (let index = 0; index < merlonCount; index += 1) {
          const merlon = new THREE.Mesh(new THREE.BoxGeometry(alongWidth ? 1.1 : obstacle.width + 0.2, 0.82, alongWidth ? obstacle.depth + 0.2 : 1.1), trim);
          const offset = merlonCount === 1 ? 0 : THREE.MathUtils.lerp(-span / 2 + 0.75, span / 2 - 0.75, index / (merlonCount - 1));
          if (alongWidth) {
            merlon.position.set(offset, obstacle.height + 0.58, 0);
          } else {
            merlon.position.set(0, obstacle.height + 0.58, offset);
          }
          wall.add(merlon);
        }
      }

      wall.position.set(obstacle.x, this.getGroundHeight(obstacle.x, obstacle.z), obstacle.z);
      group.add(wall);
    }

    const towerPositions = [
      { x: 56.6, z: -44.6 },
      { x: 89.4, z: -44.6 },
      { x: 56.6, z: -81.4 },
      { x: 89.4, z: -81.4 },
    ];
    for (const tower of towerPositions) {
      const towerHeight = 10.5;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.1, towerHeight, 8), stone);
      base.position.y = towerHeight / 2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 2.3, 8), trim);
      roof.position.y = towerHeight + 1.1;
      const towerGroup = new THREE.Group();
      towerGroup.add(base, roof);
      towerGroup.position.set(tower.x, this.getGroundHeight(tower.x, tower.z), tower.z);
      group.add(towerGroup);
    }

    const gateLintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.6, 2.4), trim);
    gateLintel.position.set(70, this.getGroundHeight(70, -44) + 6.8, -44);
    group.add(gateLintel);

    const throneDais = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.2, 1.1, 10), trim);
    throneDais.position.set(73, this.getGroundHeight(73, -73.5) + 0.55, -73.5);
    group.add(throneDais);

    const brazierPositions = [
      { x: 66.5, z: -50.5 },
      { x: 73.5, z: -50.5 },
      { x: 68.5, z: -61.5 },
      { x: 77.5, z: -61.5 },
      { x: 70.5, z: -73.5 },
      { x: 75.5, z: -73.5 },
    ];
    for (const brazier of brazierPositions) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.56, 0.42, 8), trim);
      bowl.position.y = 0.82;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 6), ember);
      flame.position.y = 1.42;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.84, 6), stone);
      stand.position.y = 0.42;
      const brazierGroup = new THREE.Group();
      brazierGroup.add(stand, bowl, flame);
      brazierGroup.position.set(brazier.x, this.getGroundHeight(brazier.x, brazier.z), brazier.z);
      group.add(brazierGroup);
    }

    const bannerPositions = [
      { x: 64.2, z: -46.5, color: "#9e4336" },
      { x: 75.8, z: -46.5, color: "#9e4336" },
      { x: 65, z: -58.4, color: "#c9a25a" },
      { x: 81, z: -58.4, color: "#c9a25a" },
    ];
    for (const banner of bannerPositions) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.6, 6), trim);
      pole.position.y = 2.8;
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.9, 1.2), createMaterial(banner.color, "#2d120d", 0.03));
      cloth.position.set(0.62, 3.25, 0);
      const bannerGroup = new THREE.Group();
      bannerGroup.add(pole, cloth);
      bannerGroup.position.set(banner.x, this.getGroundHeight(banner.x, banner.z), banner.z);
      group.add(bannerGroup);
    }

    this.citadelRoot.add(group);
  }

  private addCastleWallRun(
    target: THREE.Object3D,
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
    key: string,
    scale: number,
  ): void {
    const templateSize = this.getStaticModelSize(key);
    if (!templateSize) {
      return;
    }
    const dx = endX - startX;
    const dz = endZ - startZ;
    const length = Math.hypot(dx, dz);
    const span = Math.max(0.1, templateSize.x * scale * 0.94);
    const count = Math.max(1, Math.round(length / span));
    const rotationY = -Math.atan2(dz, dx);
    for (let index = 0; index < count; index += 1) {
      const t = count === 1 ? 0.5 : index / (count - 1);
      this.addStaticModel(target, key, {
        x: THREE.MathUtils.lerp(startX, endX, t),
        z: THREE.MathUtils.lerp(startZ, endZ, t),
        scale,
        rotationY,
        yOffset: 0.02,
      });
    }
  }

  private addCastleTowerStack(target: THREE.Object3D, x: number, z: number, midLevels: number, scale: number): void {
    const baseSize = this.getStaticModelSize("castleTowerBase");
    const midSize = this.getStaticModelSize("castleTowerMid");
    const topSize = this.getStaticModelSize("castleTowerTop");
    if (!baseSize || !midSize || !topSize) {
      return;
    }

    const groundY = this.getGroundHeight(x, z);
    this.addStaticModel(target, "castleTowerBase", { x, z, scale, yOffset: 0.02 });
    let currentY = groundY + baseSize.y * scale + 0.02;

    for (let index = 0; index < midLevels; index += 1) {
      this.addStaticModel(target, "castleTowerMid", {
        x,
        z,
        y: currentY,
        scale,
        alignToGround: false,
      });
      currentY += midSize.y * scale;
    }

    this.addStaticModel(target, "castleTowerTop", {
      x,
      z,
      y: currentY,
      scale,
      alignToGround: false,
    });
  }

  private addRegionLandmarks(group: THREE.Group, region: (typeof overworldRegions)[number], rng: SeededRng): void {
    if (this.staticModelTemplates.size === 0 || region.theme === "citadel") {
      return;
    }

    switch (region.theme) {
      case "refuge":
        this.addStaticModel(group, "rtsHouse", {
          x: region.minX + 16,
          z: region.maxZ - 16,
          scale: 4.8,
          rotationY: Math.PI * 0.35,
          yOffset: 0.02,
        });
        this.addStaticModel(group, "castleTreeLarge", {
          x: region.minX + 10,
          z: region.maxZ - 10,
          scale: 4.4,
          rotationY: randRange(rng, 0, Math.PI * 2),
          yOffset: 0.02,
        });
        break;
      case "causeway":
        this.addStaticModel(group, "rtsArchery", {
          x: region.maxX - 12,
          z: region.minZ + 18,
          scale: 4.9,
          rotationY: -Math.PI / 2,
          yOffset: 0.02,
        });
        this.addStaticModel(group, "rtsCrateStack2", {
          x: region.maxX - 8,
          z: region.minZ + 14,
          scale: RTS_PROP_SCALE,
          rotationY: randRange(rng, 0, Math.PI * 2),
          yOffset: 0.02,
        });
        break;
      case "thicket":
        this.addStaticModel(group, "castleSiegeRam", {
          x: region.maxX - 10,
          z: region.minZ + 12,
          scale: 4.6,
          rotationY: -Math.PI / 2,
          yOffset: 0.02,
        });
        this.addStaticModel(group, "castleTreeLarge", {
          x: region.minX + 10,
          z: region.maxZ - 12,
          scale: 5.2,
          rotationY: randRange(rng, 0, Math.PI * 2),
          yOffset: 0.02,
        });
        break;
      case "rise":
        this.addStaticModel(group, "castleSiegeTower", {
          x: region.minX + 14,
          z: region.minZ + 34,
          scale: 4.5,
          rotationY: Math.PI / 2,
          yOffset: 0.02,
        });
        this.addStaticModel(group, "castleRocksLarge", {
          x: region.maxX - 14,
          z: region.maxZ - 18,
          scale: 4.1,
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
        break;
      default:
        break;
    }
  }

  private createProp(family: string, rng: SeededRng, x: number, z: number): THREE.Object3D {
    switch (family) {
      case "dead_trees":
        return this.createDeadTree(rng, x, z);
      case "totems":
        return this.createTotem(rng, x, z);
      case "ruins":
      case "pillars":
        return this.createRuin(rng, x, z);
      case "campfires":
        return this.createCampfire(rng, x, z);
      case "crates":
        return this.createCrates(rng, x, z);
      default:
        return this.createRockCluster(rng, x, z);
    }
  }

  private createRockCluster(rng: SeededRng, x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("castleRocksLarge")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      const count = rng.int(2, 4);
      for (let index = 0; index < count; index += 1) {
        this.addStaticModelLocal(group, rng.chance(0.38) ? "castleRocksLarge" : "castleRocksSmall", {
          x: randRange(rng, -1.8, 1.8),
          y: 0,
          z: randRange(rng, -1.5, 1.5),
          scale: randRange(rng, CASTLE_PROP_SCALE - 1.1, CASTLE_PROP_SCALE + 0.7),
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
      return group;
    }

    const group = new THREE.Group();
    const material = createMaterial("#60695e", "#181c16", 0.02);
    const count = rng.int(2, 4);
    for (let index = 0; index < count; index += 1) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(randRange(rng, 0.5, 1.2), 0), material);
      rock.position.set(randRange(rng, -1.2, 1.2), randRange(rng, 0.3, 1.2), randRange(rng, -1.1, 1.1));
      rock.rotation.set(randRange(rng, 0, Math.PI), randRange(rng, 0, Math.PI), randRange(rng, 0, Math.PI));
      group.add(rock);
    }
    group.position.set(x, this.getGroundHeight(x, z), z);
    return group;
  }

  private createDeadTree(rng: SeededRng, x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("castleTreeTrunk")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      this.addStaticModelLocal(group, "castleTreeTrunk", {
        scale: randRange(rng, CASTLE_PROP_SCALE - 0.2, CASTLE_PROP_SCALE + 1.1),
        rotationY: randRange(rng, 0, Math.PI * 2),
        rotationZ: randRange(rng, -0.16, 0.16),
      });
      if (rng.chance(0.7)) {
        this.addStaticModelLocal(group, "castleTreeLog", {
          x: randRange(rng, -1.1, 1.1),
          y: 0,
          z: randRange(rng, -1.1, 1.1),
          scale: randRange(rng, CASTLE_PROP_SCALE - 0.9, CASTLE_PROP_SCALE + 0.4),
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
      return group;
    }

    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, randRange(rng, 2.2, 3.8), 6), createMaterial("#4b3628", "#1d130d", 0.02));
    trunk.position.y = trunk.geometry.parameters.height / 2;
    trunk.rotation.z = randRange(rng, -0.16, 0.16);
    const branch = new THREE.Mesh(new THREE.BoxGeometry(0.14, randRange(rng, 1.2, 1.8), 0.12), createMaterial("#583d2c", "#1d130d", 0.02));
    branch.position.set(randRange(rng, -0.18, 0.18), trunk.position.y + 0.7, 0);
    branch.rotation.z = randRange(rng, -0.9, 0.9);
    group.add(trunk, branch);
    group.position.set(x, this.getGroundHeight(x, z), z);
    return group;
  }

  private createTotem(rng: SeededRng, x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("castleWallPillar") && this.staticModelTemplates.has("castleFlagPennant")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      this.addStaticModelLocal(group, "castleWallPillar", {
        scale: randRange(rng, CASTLE_PROP_SCALE - 1, CASTLE_PROP_SCALE - 0.1),
        rotationY: randRange(rng, 0, Math.PI * 2),
      });
      this.addStaticModelLocal(group, "castleFlagPennant", {
        y: randRange(rng, 3.1, 4.2),
        scale: randRange(rng, CASTLE_PROP_SCALE - 0.6, CASTLE_PROP_SCALE),
        rotationY: randRange(rng, 0, Math.PI * 2),
      });
      return group;
    }

    const group = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 0.3), createMaterial("#5b442b", "#20140b", 0.02));
    post.position.y = 1.2;
    const sigil = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.14), createMaterial("#8b5e3d", "#3a2110", 0.05));
    sigil.position.y = 2.18;
    const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), createMaterial("#c9d0c1", "#44463d", 0.03));
    skull.position.set(0, 2.65, 0);
    group.add(post, sigil, skull);
    group.position.set(x, this.getGroundHeight(x, z), z);
    group.rotation.y = randRange(rng, 0, Math.PI * 2);
    return group;
  }

  private createRuin(rng: SeededRng, x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("castleWallPillar")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      this.addStaticModelLocal(group, rng.chance(0.55) ? "castleWallPillar" : "castleWallModular", {
        scale: randRange(rng, CASTLE_PROP_SCALE - 0.7, CASTLE_PROP_SCALE + 0.4),
        rotationY: randRange(rng, 0, Math.PI * 2),
      });
      if (rng.chance(0.45)) {
        this.addStaticModelLocal(group, "castleRocksSmall", {
          x: randRange(rng, -1, 1),
          z: randRange(rng, -1, 1),
          scale: randRange(rng, CASTLE_PROP_SCALE - 1.6, CASTLE_PROP_SCALE - 0.8),
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
      return group;
    }

    const group = new THREE.Group();
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, randRange(rng, 2.2, 4.4), 0.8), createMaterial("#82847b", "#2b2f2a", 0.02));
    pillar.position.y = pillar.geometry.parameters.height / 2;
    group.add(pillar);
    if (rng.chance(0.45)) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 1.1), createMaterial("#999b91", "#383d38", 0.02));
      cap.position.y = pillar.position.y + pillar.geometry.parameters.height / 2;
      group.add(cap);
    }
    group.position.set(x, this.getGroundHeight(x, z), z);
    group.rotation.y = randRange(rng, 0, Math.PI * 2);
    return group;
  }

  private createCampfire(rng: SeededRng, x: number, z: number, grounded = true): THREE.Object3D {
    if (this.staticModelTemplates.has("castleTreeLog")) {
      const group = new THREE.Group();
      group.position.set(x, grounded ? this.getGroundHeight(x, z) : 0, z);
      this.addStaticModelLocal(group, "castleTreeLog", {
        scale: 2.1,
        rotationY: 0.4,
      });
      this.addStaticModelLocal(group, "castleTreeLog", {
        scale: 2.1,
        rotationY: -0.4,
      });
      if (this.staticModelTemplates.has("rtsBarrel") && rng.chance(0.45)) {
        this.addStaticModelLocal(group, "rtsBarrel", {
          x: randRange(rng, -0.8, 0.8),
          z: randRange(rng, -0.8, 0.8),
          scale: RTS_PROP_SCALE,
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.52, 6),
        new THREE.MeshBasicMaterial({ color: "#ffb45f", transparent: true, opacity: 0.72 }),
      );
      flame.position.y = 0.38;
      group.add(flame);
      group.rotation.y = randRange(rng, 0, Math.PI * 2);
      return group;
    }

    const group = new THREE.Group();
    const logA = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.12, 0.18), createMaterial("#5a402d", "#1f150d", 0.02));
    logA.position.y = 0.08;
    logA.rotation.y = 0.4;
    const logB = logA.clone();
    logB.rotation.y = -0.4;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.48, 6),
      new THREE.MeshBasicMaterial({ color: "#ffb45f", transparent: true, opacity: 0.72 }),
    );
    flame.position.y = 0.36;
    group.add(logA, logB, flame);
    group.position.set(x, grounded ? this.getGroundHeight(x, z) : 0, z);
    group.rotation.y = randRange(rng, 0, Math.PI * 2);
    return group;
  }

  private createCrates(rng: SeededRng, x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("rtsCrate")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      const options = ["rtsCrate", "rtsCrateStack1", "rtsCrateStack2", "rtsBarrel"] as const;
      const count = rng.int(1, 3);
      for (let index = 0; index < count; index += 1) {
        this.addStaticModelLocal(group, rng.pick(options), {
          x: index * 0.7 - 0.7,
          z: randRange(rng, -0.45, 0.45),
          scale: RTS_PROP_SCALE,
          rotationY: randRange(rng, 0, Math.PI * 2),
        });
      }
      group.rotation.y = randRange(rng, 0, Math.PI * 2);
      return group;
    }

    const group = new THREE.Group();
    const crateMaterial = createMaterial("#7a6044", "#28190f", 0.02);
    const count = rng.int(1, 3);
    for (let index = 0; index < count; index += 1) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), crateMaterial);
      crate.position.set(index * 0.44 - 0.44, 0.28, randRange(rng, -0.28, 0.28));
      group.add(crate);
    }
    group.position.set(x, this.getGroundHeight(x, z), z);
    group.rotation.y = randRange(rng, 0, Math.PI * 2);
    return group;
  }

  private createCampMarker(x: number, z: number, elite: boolean): THREE.Object3D {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(elite ? 2.1 : 1.7, elite ? 2.28 : 1.86, 32),
      new THREE.MeshBasicMaterial({
        color: elite ? "#ffb562" : "#b7e080",
        transparent: true,
        opacity: elite ? 0.18 : 0.1,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    const fire = this.createCampfire(new SeededRng(hashStringSeed(`camp-${x}-${z}`)), 0, 0, false);
    group.add(ring, fire);
    group.position.set(x, this.getGroundHeight(x, z), z);
    return group;
  }

  private createPatrolMarker(x: number, z: number): THREE.Object3D {
    if (this.staticModelTemplates.has("castleFlagPennant")) {
      const group = new THREE.Group();
      group.position.set(x, this.getGroundHeight(x, z), z);
      this.addStaticModelLocal(group, "castleWallPillar", {
        scale: 2.1,
      });
      this.addStaticModelLocal(group, "castleFlagPennant", {
        y: 2.3,
        scale: 2.6,
        rotationY: Math.PI / 2,
      });
      return group;
    }

    const group = new THREE.Group();
    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), createMaterial("#667068", "#252924", 0.02));
    stone.position.y = 0.6;
    const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.4), createMaterial("#8d4a35", "#351710", 0.03));
    pennant.position.set(0.2, 0.92, 0);
    group.add(stone, pennant);
    group.position.set(x, this.getGroundHeight(x, z), z);
    return group;
  }

  private syncPlayers(state: RoomStateView, deltaSeconds: number, elapsed: number): void {
    const seen = new Set<string>();
    const wantsPackModel = this.playerModelTemplate !== null;
    for (const player of state.players) {
      seen.add(player.id);
      let rig = this.playerRigs.get(player.id);
      if (!rig || rig.familyOrKind !== player.weaponFamily || rig.usesPackModel !== wantsPackModel) {
        if (rig) {
          this.actorRoot.remove(rig.root);
        }
        rig = this.playerModelTemplate
          ? createPackWarriorRig(player.color, player.weaponFamily || WeaponFamily.Sword, hashStringSeed(player.id), this.playerModelTemplate)
          : createWarriorRig(player.color, player.weaponFamily || WeaponFamily.Sword, hashStringSeed(player.id));
        rig.displayX = player.x;
        rig.displayZ = player.z;
        rig.displayY = player.y;
        rig.lastX = player.x;
        rig.lastZ = player.z;
        this.actorRoot.add(rig.root);
        this.playerRigs.set(player.id, rig);
      }
      this.updatePlayerRig(rig, player, deltaSeconds, elapsed);
    }
    for (const [playerId, rig] of this.playerRigs.entries()) {
      if (seen.has(playerId)) {
        continue;
      }
      this.actorRoot.remove(rig.root);
      this.playerRigs.delete(playerId);
    }
  }

  private syncEnemies(state: RoomStateView, deltaSeconds: number, elapsed: number): void {
    const seen = new Set<string>();
    for (const enemy of state.enemies) {
      seen.add(enemy.id);
      let rig = this.enemyRigs.get(enemy.id);
      const enemyTemplate = this.enemyModelTemplates.get(enemy.visualKind);
      const wantsPackModel = enemyTemplate !== undefined;
      if (!rig || rig.familyOrKind !== enemy.visualKind || rig.usesPackModel !== wantsPackModel) {
        if (rig) {
          this.actorRoot.remove(rig.root);
        }
        rig = enemyTemplate
          ? createPackEnemyRig(enemy.visualKind || EnemyVisualKind.GoblinScout, enemy.scale, hashStringSeed(enemy.id), enemyTemplate)
          : createGoblinRig(enemy.visualKind || EnemyVisualKind.GoblinScout, enemy.scale, hashStringSeed(enemy.id));
        rig.displayX = enemy.x;
        rig.displayZ = enemy.z;
        rig.lastX = enemy.x;
        rig.lastZ = enemy.z;
        this.actorRoot.add(rig.root);
        this.enemyRigs.set(enemy.id, rig);
      }
      this.updateEnemyRig(rig, enemy, deltaSeconds, elapsed);
    }
    for (const [enemyId, rig] of this.enemyRigs.entries()) {
      if (seen.has(enemyId)) {
        continue;
      }
      this.actorRoot.remove(rig.root);
      this.enemyRigs.delete(enemyId);
    }
  }

  private syncLoot(state: RoomStateView, elapsed: number): void {
    const seen = new Set<string>();
    for (const loot of state.loot) {
      seen.add(loot.id);
      let rig = this.lootRigs.get(loot.id);
      if (!rig) {
        rig = createLootRig(loot.rarity);
        this.lootRoot.add(rig.root);
        this.lootRigs.set(loot.id, rig);
      }
      rig.root.position.set(loot.x, this.getGroundHeight(loot.x, loot.z) + 0.04, loot.z);
      rig.root.rotation.y += 0.02;
      rig.root.children[1]!.position.y = 0.72 + Math.sin(elapsed * 2 + loot.x * 0.03) * 0.14;
      rig.glow.scale.setScalar(1 + Math.sin(elapsed * 3 + loot.z * 0.02) * 0.08);
    }
    for (const [lootId, rig] of this.lootRigs.entries()) {
      if (seen.has(lootId)) {
        continue;
      }
      this.lootRoot.remove(rig.root);
      this.lootRigs.delete(lootId);
    }
  }

  private syncChunks(chunks: ChunkData[]): void {
    const seen = new Set<string>();
    for (const chunk of chunks) {
      const chunkId = `${chunk.cx}:${chunk.cz}`;
      seen.add(chunkId);

      if (this.chunkData.get(chunkId) === chunk) {
        continue;
      }

      this.chunkData.set(chunkId, chunk);
      const existing = this.chunkViews.get(chunkId);
      if (existing) {
        this.disposeChunkView(existing);
        this.chunkViews.delete(chunkId);
      }

      const next = this.createChunkView(chunk);
      this.chunkViews.set(chunkId, next);
      this.worldRoot.add(next.root);
    }

    for (const [chunkId, view] of this.chunkViews.entries()) {
      if (seen.has(chunkId)) {
        continue;
      }
      this.disposeChunkView(view);
      this.chunkViews.delete(chunkId);
      this.chunkData.delete(chunkId);
    }
  }

  private rebuildChunkViews(): void {
    const chunkEntries = [...this.chunkData.entries()];
    for (const [, view] of this.chunkViews.entries()) {
      this.disposeChunkView(view);
    }
    this.chunkViews.clear();

    for (const [chunkId, chunk] of chunkEntries) {
      const view = this.createChunkView(chunk);
      this.chunkViews.set(chunkId, view);
      this.worldRoot.add(view.root);
    }
  }

  private createChunkView(chunk: ChunkData): ChunkView {
    const root = new THREE.Group();
    const terrain = this.createChunkTerrainMesh(chunk);
    root.add(terrain);
    this.populateChunkRoads(root, chunk);

    if (this.staticModelTemplates.size > 0) {
      const propGroup = new THREE.Group();
      for (const prop of chunk.props) {
        this.addStaticModel(propGroup, prop.modelKey, {
          x: prop.x,
          z: prop.z,
          scale: prop.scale * 3.6,
          rotationY: prop.rotation,
          yOffset: 0.02,
        });
      }
      root.add(propGroup);
    }

    return {
      id: `${chunk.cx}:${chunk.cz}`,
      root,
      terrain,
    };
  }

  private createChunkTerrainMesh(chunk: ChunkData): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CHUNK_SAMPLE_COUNT - 1, CHUNK_SAMPLE_COUNT - 1);
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
      const localX = positions.getX(index) + CHUNK_SIZE / 2;
      const localZ = -positions.getY(index) + CHUNK_SIZE / 2;
      positions.setZ(index, this.sampleChunkHeightLocal(chunk, localX, localZ));
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.terrainMaterial);
    mesh.userData.sharedMaterial = true;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(chunk.cx * CHUNK_SIZE + CHUNK_SIZE / 2, 0, chunk.cz * CHUNK_SIZE + CHUNK_SIZE / 2);
    return mesh;
  }

  private populateChunkRoads(target: THREE.Object3D, chunk: ChunkData): void {
    for (const segment of chunk.roadSegments) {
      if (!this.chunkOwnsRoadSegment(chunk, segment)) {
        continue;
      }

      const dx = segment.end.x - segment.start.x;
      const dz = segment.end.z - segment.start.z;
      const length = Math.hypot(dx, dz);
      if (length <= 0.001) {
        continue;
      }

      const centerX = (segment.start.x + segment.end.x) / 2;
      const centerZ = (segment.start.z + segment.end.z) / 2;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.14, segment.width), this.chunkRoadMaterial);
      mesh.userData.sharedMaterial = true;
      mesh.position.set(centerX, this.getGroundHeight(centerX, centerZ) + 0.08, centerZ);
      mesh.rotation.y = -Math.atan2(dz, dx);
      target.add(mesh);
    }
  }

  private chunkOwnsRoadSegment(chunk: ChunkData, segment: ChunkData["roadSegments"][number]): boolean {
    const midpointX = (segment.start.x + segment.end.x) / 2;
    const midpointZ = (segment.start.z + segment.end.z) / 2;
    return Math.floor(midpointX / CHUNK_SIZE) === chunk.cx && Math.floor(midpointZ / CHUNK_SIZE) === chunk.cz;
  }

  private disposeChunkView(view: ChunkView): void {
    this.worldRoot.remove(view.root);
    this.disposeObjectResources(view.root);
  }

  private disposeObjectResources(object: THREE.Object3D): void {
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) {
        return;
      }
      if (child.userData.disposeGeometry !== false) {
        child.geometry.dispose();
      }
      if (child.userData.sharedMaterial === true) {
        return;
      }
      if (Array.isArray(child.material)) {
        for (const material of child.material) {
          material.dispose();
        }
        return;
      }
      child.material.dispose();
    });
    object.clear();
  }

  private getChunkForPosition(x: number, z: number): ChunkData | null {
    return this.chunkData.get(`${Math.floor(x / CHUNK_SIZE)}:${Math.floor(z / CHUNK_SIZE)}`) ?? null;
  }

  private sampleChunkHeight(chunk: ChunkData, x: number, z: number): number {
    return this.sampleChunkHeightLocal(chunk, x - chunk.cx * CHUNK_SIZE, z - chunk.cz * CHUNK_SIZE);
  }

  private sampleChunkHeightLocal(chunk: ChunkData, localX: number, localZ: number): number {
    const x = clamp(localX, 0, CHUNK_SIZE);
    const z = clamp(localZ, 0, CHUNK_SIZE);
    const gridX = x / CHUNK_SAMPLE_STEP;
    const gridZ = z / CHUNK_SAMPLE_STEP;
    const x0 = Math.floor(gridX);
    const z0 = Math.floor(gridZ);
    const x1 = Math.min(CHUNK_SAMPLE_COUNT - 1, x0 + 1);
    const z1 = Math.min(CHUNK_SAMPLE_COUNT - 1, z0 + 1);
    const tx = gridX - x0;
    const tz = gridZ - z0;
    const h00 = chunk.heightGrid[z0 * CHUNK_SAMPLE_COUNT + x0] ?? 0;
    const h10 = chunk.heightGrid[z0 * CHUNK_SAMPLE_COUNT + x1] ?? h00;
    const h01 = chunk.heightGrid[z1 * CHUNK_SAMPLE_COUNT + x0] ?? h00;
    const h11 = chunk.heightGrid[z1 * CHUNK_SAMPLE_COUNT + x1] ?? h10;
    const hx0 = THREE.MathUtils.lerp(h00, h10, tx);
    const hx1 = THREE.MathUtils.lerp(h01, h11, tx);
    return THREE.MathUtils.lerp(hx0, hx1, tz);
  }

  private updatePlayerRig(rig: ActorRig, player: RemotePlayerView, deltaSeconds: number, elapsed: number): void {
    elapsed += rig.seed * 0.0001;
    const positionAlpha = 1 - Math.exp(-deltaSeconds * 14);
    rig.displayX += (player.x - rig.displayX) * positionAlpha;
    rig.displayZ += (player.z - rig.displayZ) * positionAlpha;
    const jumpAlpha = 1 - Math.exp(-deltaSeconds * 22);
    rig.displayY += ((player.y ?? 0) - rig.displayY) * jumpAlpha;
    const groundY = this.getGroundHeight(rig.displayX, rig.displayZ);
    rig.root.position.set(rig.displayX, groundY + rig.displayY, rig.displayZ);
    rig.hpBar.group.position.set(0, 2.35, 0);
    rig.hpBar.fill.scale.x = Math.max(0.02, player.hp / Math.max(1, player.maxHp));
    rig.hpBar.fill.position.x = -0.75 + rig.hpBar.fill.scale.x * 0.75;
    const moveAngle = Math.atan2(rig.displayX - rig.lastX, rig.displayZ - rig.lastZ);
    const isAttackState =
      player.animationState === "attack_melee" ||
      player.animationState === "attack_ranged" ||
      player.animationState === "special_melee" ||
      player.animationState === "special_cast";
    let targetFacing: number;
    if (player.id === this.localPlayerId && this.selectedTargetEnemyId) {
      const targetRig = this.enemyRigs.get(this.selectedTargetEnemyId);
      if (targetRig) {
        targetFacing = Math.atan2(targetRig.displayX - rig.displayX, targetRig.displayZ - rig.displayZ);
      } else if (isAttackState) {
        targetFacing = Math.atan2(this.currentAimPoint.x - rig.displayX, this.currentAimPoint.z - rig.displayZ);
      } else if (Math.hypot(rig.displayX - rig.lastX, rig.displayZ - rig.lastZ) > 0.01) {
        targetFacing = moveAngle;
      } else {
        targetFacing = rig.facing;
      }
    } else if (player.id === this.localPlayerId && isAttackState) {
      targetFacing = Math.atan2(this.currentAimPoint.x - rig.displayX, this.currentAimPoint.z - rig.displayZ);
    } else if (Math.hypot(rig.displayX - rig.lastX, rig.displayZ - rig.lastZ) > 0.01) {
      targetFacing = moveAngle;
    } else {
      targetFacing = rig.facing;
    }
    rig.facing = lerpAngle(rig.facing, targetFacing, 0.2);
    rig.root.rotation.y = rig.facing;
    rig.lastX = rig.displayX;
    rig.lastZ = rig.displayZ;

    const ready = player.charge >= 1 && player.specialCooldown <= 0.05 && player.alive;
    const auraMaterial = rig.aura.material as THREE.MeshBasicMaterial;
    auraMaterial.color.set(ready ? "#d8f4a5" : player.color);
    auraMaterial.opacity = ready ? 0.44 : 0.16;
    rig.aura.scale.setScalar(1 + player.charge * 0.09 + Math.sin(elapsed * 6) * 0.02);
    const glowMaterial = rig.weaponGlow.material as THREE.MeshBasicMaterial;
    glowMaterial.color.set(ready ? "#f7ffb8" : player.color);
    glowMaterial.opacity = ready ? 0.62 : 0.2;
    const animationRestarted = player.animationState !== rig.lastAnimationState || player.animationTimer > rig.lastAnimationTimer + 0.08;
    if (animationRestarted) {
      rig.animAge = 0;
      this.spawnPlayerAnimationEffect(player, rig);
    } else {
      rig.animAge += deltaSeconds;
    }
    rig.lastAnimationState = player.animationState;
    rig.lastAnimationTimer = player.animationTimer;
    if (rig.usesPackModel) {
      this.updatePackWarriorAnimation(rig, player, deltaSeconds, animationRestarted);
    } else {
      this.applyWarriorAnimation(rig, player, elapsed, ready);
    }
    if (rig.lastHp > 0 && player.hp < rig.lastHp - 0.25) {
      this.spawnHitSpark(new THREE.Vector3(rig.displayX, groundY + 1.2, rig.displayZ), "#f3deb6", 0.28, 0.9);
    }
    rig.lastHp = player.hp;
  }

  private updateEnemyRig(rig: ActorRig, enemy: RemoteEnemyView, deltaSeconds: number, elapsed: number): void {
    elapsed += rig.seed * 0.0001;
    const positionAlpha = 1 - Math.exp(-deltaSeconds * 11);
    rig.displayX += (enemy.x - rig.displayX) * positionAlpha;
    rig.displayZ += (enemy.z - rig.displayZ) * positionAlpha;
    const groundY = this.getGroundHeight(rig.displayX, rig.displayZ);
    rig.root.position.set(rig.displayX, groundY, rig.displayZ);
    rig.hpBar.group.position.set(0, 2.1 * enemy.scale, 0);
    rig.hpBar.fill.scale.x = Math.max(0.02, enemy.hp / Math.max(1, enemy.maxHp));
    rig.hpBar.fill.position.x = -0.75 + rig.hpBar.fill.scale.x * 0.75;
    const moveAngle = Math.atan2(rig.displayX - rig.lastX, rig.displayZ - rig.lastZ);
    const targetFacing =
      enemy.attackPhase !== "idle" && enemy.attackKind !== "none"
        ? enemy.attackFacing
        : Math.hypot(rig.displayX - rig.lastX, rig.displayZ - rig.lastZ) > 0.01
          ? moveAngle
          : rig.facing;
    rig.facing = lerpAngle(rig.facing, targetFacing, 0.22);
    rig.root.rotation.y = rig.facing;
    rig.lastX = rig.displayX;
    rig.lastZ = rig.displayZ;

    const auraMaterial = rig.aura.material as THREE.MeshBasicMaterial;
    const selected = enemy.id === this.selectedTargetEnemyId;
    auraMaterial.color.set(
      selected
        ? "#fff2a8"
        : enemy.reactionTags[0]
          ? reactionColor(enemy.reactionTags[0].tag)
          : enemy.intent === "nova"
            ? "#ff7f7f"
            : "#f6d07d",
    );
    auraMaterial.opacity = (selected ? 0.5 : 0.12) + enemy.threat * (selected ? 0.22 : 0.34) + enemy.reactionTags.length * 0.08;
    rig.aura.scale.setScalar((selected ? 1.3 : 1) + enemy.threat * 1.25 + enemy.reactionTags.length * 0.14);
    const glowMaterial = rig.weaponGlow.material as THREE.MeshBasicMaterial;
    glowMaterial.color.set(enemy.element === "fire" ? "#ff9648" : enemy.element === "lightning" ? "#8ad2ff" : enemy.element === "ice" ? "#c1f0ff" : "#bff091");
    glowMaterial.opacity = 0.18 + enemy.threat * 0.3;
    const attackPhaseChanged = enemy.attackPhase !== rig.lastAttackPhase || enemy.attackKind !== rig.lastAttackKind;
    const animationRestarted = enemy.animationState !== rig.lastAnimationState || enemy.animationTimer > rig.lastAnimationTimer + 0.08;
    if (animationRestarted) {
      rig.animAge = 0;
    } else {
      rig.animAge += deltaSeconds;
    }
    rig.lastAnimationState = enemy.animationState;
    rig.lastAnimationTimer = enemy.animationTimer;
    if (attackPhaseChanged && rig.lastAttackPhase === "windup" && enemy.attackPhase === "recover") {
      this.spawnEnemyAttackImpact(enemy, rig, groundY);
    }
    this.updateEnemyTelegraph(rig, enemy, elapsed);
    rig.lastAttackPhase = enemy.attackPhase;
    rig.lastAttackKind = enemy.attackKind;
    if (rig.usesPackModel) {
      this.updatePackEnemyAnimation(rig, enemy, deltaSeconds, animationRestarted);
    } else {
      this.applyGoblinAnimation(rig, enemy, elapsed);
    }
    if (rig.lastHp > 0 && enemy.hp < rig.lastHp - 0.25) {
      this.spawnHitSpark(
        new THREE.Vector3(rig.displayX, groundY + 1.05 * enemy.scale, rig.displayZ),
        reactionColor(enemy.reactionTags[0]?.tag ?? enemy.element),
        0.24,
        0.7,
      );
    }
    rig.lastHp = enemy.hp;
  }

  private updateEnemyTelegraph(rig: ActorRig, enemy: RemoteEnemyView, elapsed: number): void {
    const telegraph = rig.telegraph;
    if (!telegraph) {
      return;
    }
    if (enemy.attackKind === "none" || enemy.attackPhase === "idle" || enemy.hp <= 0) {
      telegraph.root.visible = false;
      return;
    }

    const geometryKey = `${enemy.attackKind}:${enemy.attackRange.toFixed(2)}:${enemy.attackWidth.toFixed(2)}`;
    if (telegraph.geometryKey !== geometryKey) {
      telegraph.mesh.geometry.dispose();
      if (enemy.attackKind === "line") {
        telegraph.mesh.geometry = new THREE.PlaneGeometry(Math.max(0.5, enemy.attackWidth * 2), Math.max(0.5, enemy.attackRange));
        telegraph.mesh.position.set(0, 0, Math.max(0.25, enemy.attackRange * 0.5));
      } else if (enemy.attackKind === "nova") {
        telegraph.mesh.geometry = new THREE.CircleGeometry(Math.max(0.6, enemy.attackRange), 40);
        telegraph.mesh.position.set(0, 0, 0);
      } else {
        telegraph.mesh.geometry = new THREE.CircleGeometry(
          Math.max(0.6, enemy.attackRange),
          48,
          Math.PI / 2 - Math.max(0.35, enemy.attackWidth),
          Math.max(0.7, enemy.attackWidth * 2),
        );
        telegraph.mesh.position.set(0, 0, 0);
      }
      telegraph.mesh.rotation.set(-Math.PI / 2, 0, 0);
      telegraph.geometryKey = geometryKey;
    }

    telegraph.root.visible = true;
    telegraph.root.rotation.y = normalizeAngle(enemy.attackFacing - rig.facing);
    telegraph.material.color.set(enemyAttackColor(enemy.element));
    const pulse = 0.78 + Math.sin(elapsed * 14 + rig.seed * 0.001) * 0.08;
    telegraph.root.scale.setScalar(enemy.attackPhase === "recover" ? 1.04 + pulse * 0.08 : pulse);
    telegraph.material.opacity = enemy.attackPhase === "windup" ? 0.18 + Math.min(0.22, enemy.attackTimer * 0.08) : 0.34;
  }

  private spawnEnemyAttackImpact(enemy: RemoteEnemyView, rig: ActorRig, groundY: number): void {
    const origin = new THREE.Vector3(rig.displayX, groundY + 0.18, rig.displayZ);
    const color = enemyAttackColor(enemy.element);
    switch (enemy.attackKind) {
      case "line":
        this.spawnBeamEffect(origin, enemy.attackFacing, color, Math.max(1.2, enemy.attackRange), 0.28, Math.max(0.16, enemy.attackWidth * 0.48));
        break;
      case "nova":
        this.spawnPulseEffect(new THREE.Vector3(origin.x, groundY + 0.08, origin.z), color, Math.max(1, enemy.attackRange), 0.36);
        this.spawnBurstEffect(new THREE.Vector3(origin.x, groundY + 0.42, origin.z), color, 1.5, 0.3);
        break;
      default:
        this.spawnSlashEffect(origin, enemy.attackFacing, color, Math.max(1.1, enemy.attackRange * 0.95), 0.24);
        break;
    }
  }

  private updatePackWarriorAnimation(rig: ActorRig, player: RemotePlayerView, deltaSeconds: number, animationRestarted: boolean): void {
    const animationRig = rig.animationRig;
    if (!animationRig) {
      return;
    }

    rig.parts.body.position.set(0, 0, 0);
    rig.parts.body.rotation.set(0, 0, 0);
    rig.shadow.scale.setScalar(player.alive ? 0.94 : 0.82);

    const animation = this.resolvePackPlayerAnimation(player);
    this.playActorClip(rig, animation.name, animation.loop, animation.clampWhenFinished, animationRestarted, animation.timeScale);
    animationRig.mixer.update(deltaSeconds);
  }

  private updatePackEnemyAnimation(rig: ActorRig, enemy: RemoteEnemyView, deltaSeconds: number, animationRestarted: boolean): void {
    const animationRig = rig.animationRig;
    if (!animationRig) {
      return;
    }

    rig.parts.body.position.set(0, 0, 0);
    rig.parts.body.rotation.set(0, 0, 0);
    rig.shadow.scale.setScalar(enemy.hp > 0 ? enemy.scale * 0.92 : enemy.scale * 0.8);

    const animation = this.resolvePackEnemyAnimation(enemy);
    this.playActorClip(rig, animation.name, animation.loop, animation.clampWhenFinished, animationRestarted, animation.timeScale);
    animationRig.mixer.update(deltaSeconds);
  }

  private resolvePackPlayerAnimation(player: RemotePlayerView): {
    name: string;
    loop: THREE.AnimationActionLoopStyles;
    clampWhenFinished: boolean;
    timeScale: number;
  } {
    if (!player.alive || player.animationState === "death") {
      return { name: "Death", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
    }

    switch (player.animationState) {
      case "run":
        return { name: "Run_Weapon", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 1.1 };
      case "dodge":
        return { name: "Roll", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1.2 };
      case "jump":
        return { name: "Idle_Weapon", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 1 };
      case "attack_melee":
      case "attack":
        return { name: "Sword_Attack", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1.15 };
      case "special_melee":
        return { name: "Sword_Attack2", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1.05 };
      case "attack_ranged":
      case "throw":
        return { name: "Punch", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1.08 };
      case "special_cast":
        return { name: "Idle_Attacking", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
      case "pickup":
        return { name: "PickUp", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
      case "hurt":
      case "stagger":
        return { name: "RecieveHit", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
      default:
        return { name: "Idle_Weapon", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 1 };
    }
  }

  private resolvePackEnemyAnimation(enemy: RemoteEnemyView): {
    name: string;
    loop: THREE.AnimationActionLoopStyles;
    clampWhenFinished: boolean;
    timeScale: number;
  } {
    if (enemy.hp <= 0 || enemy.animationState === "death") {
      return { name: "Death", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
    }

    switch (enemy.animationState) {
      case "patrol":
        return { name: "Walk", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 0.92 };
      case "alert_run":
      case "run":
        return { name: "Run", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 1 };
      case "attack":
        return { name: "Punch", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1.05 };
      case "throw":
      case "special_cast":
        return { name: "Weapon", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
      case "stagger":
      case "hurt":
        return { name: "HitReact", loop: THREE.LoopOnce, clampWhenFinished: true, timeScale: 1 };
      default:
        return { name: "Idle", loop: THREE.LoopRepeat, clampWhenFinished: false, timeScale: 1 };
    }
  }

  private playActorClip(
    rig: ActorRig,
    clipName: string,
    loop: THREE.AnimationActionLoopStyles,
    clampWhenFinished: boolean,
    restart: boolean,
    timeScale = 1,
  ): void {
    const animationRig = rig.animationRig;
    if (!animationRig) {
      return;
    }

    const nextAction =
      animationRig.actions.get(clipName) ??
      animationRig.actions.get("Idle_Weapon") ??
      animationRig.actions.get("Idle");
    if (!nextAction) {
      return;
    }

    nextAction.enabled = true;
    nextAction.paused = false;
    nextAction.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity);
    nextAction.clampWhenFinished = clampWhenFinished;
    nextAction.setEffectiveTimeScale(timeScale);
    nextAction.setEffectiveWeight(1);
    const activeClipName = nextAction.getClip().name;

    const currentAction = animationRig.activeClip ? animationRig.actions.get(animationRig.activeClip) : null;
    if (currentAction === nextAction) {
      if (restart) {
        nextAction.reset().play();
      }
      animationRig.activeClip = activeClipName;
      return;
    }

    if (currentAction) {
      currentAction.fadeOut(0.14);
    }

    nextAction.reset();
    nextAction.fadeIn(0.14);
    nextAction.play();
    animationRig.activeClip = activeClipName;
  }

  private applyWarriorAnimation(rig: ActorRig, player: RemotePlayerView, elapsed: number, specialReady: boolean): void {
    const movePulse = Math.sin(elapsed * 9);
    const idlePulse = Math.sin(elapsed * 2.4);
    rig.parts.body.position.set(0, 0.92 + idlePulse * 0.03, 0);
    rig.parts.torso.rotation.set(0, 0, 0);
    rig.parts.head.rotation.set(0, 0, 0);
    rig.parts.leftArm.rotation.set(0, 0, 0);
    rig.parts.rightArm.rotation.set(0, 0, 0);
    rig.parts.leftLeg.rotation.set(0, 0, 0);
    rig.parts.rightLeg.rotation.set(0, 0, 0);
    rig.parts.weapon.rotation.set(0, 0, 0);
    rig.parts.weapon.position.set(0.06, -1.1, 0.04);
    rig.shadow.scale.setScalar(player.alive ? 1 : 0.8);

    const family =
      rig.familyOrKind === WeaponFamily.Axe
        ? { lunge: 0.18, arm: 2.25, twist: 0.56, off: 0.8, duration: 0.48 }
        : rig.familyOrKind === WeaponFamily.Dagger
          ? { lunge: 0.24, arm: 1.7, twist: 0.34, off: 0.46, duration: 0.28 }
          : rig.familyOrKind === WeaponFamily.Fist
            ? { lunge: 0.22, arm: 1.52, twist: 0.28, off: 0.32, duration: 0.24 }
            : { lunge: 0.16, arm: 1.92, twist: 0.42, off: 0.58, duration: 0.38 };

    switch (player.animationState) {
      case "run":
        rig.parts.body.position.y = 0.9 + Math.abs(movePulse) * 0.06;
        rig.parts.torso.rotation.z = movePulse * 0.04;
        rig.parts.leftArm.rotation.x = movePulse * 0.8;
        rig.parts.rightArm.rotation.x = -movePulse * 0.8;
        rig.parts.leftLeg.rotation.x = -movePulse * 0.7;
        rig.parts.rightLeg.rotation.x = movePulse * 0.7;
        break;
      case "dodge":
        rig.parts.body.position.y = 0.82;
        rig.parts.body.position.z = 0.18;
        rig.parts.torso.rotation.x = 0.55;
        rig.parts.leftArm.rotation.x = -0.9;
        rig.parts.rightArm.rotation.x = -1.2;
        rig.parts.leftLeg.rotation.x = 0.5;
        rig.parts.rightLeg.rotation.x = 0.4;
        break;
      case "jump":
        rig.parts.body.position.y = 0.98;
        rig.parts.torso.rotation.x = -0.12;
        rig.parts.leftArm.rotation.x = -0.35;
        rig.parts.rightArm.rotation.x = -0.35;
        rig.parts.leftArm.rotation.z = 0.22;
        rig.parts.rightArm.rotation.z = -0.22;
        rig.parts.leftLeg.rotation.x = 0.45;
        rig.parts.rightLeg.rotation.x = 0.15;
        break;
      case "attack_melee":
      case "attack":
        {
          const attackT = clamp(rig.animAge / family.duration, 0, 1);
          const swing = Math.sin(attackT * Math.PI);
          const windup = clamp(1 - attackT * 2.2, 0, 1);
          rig.parts.body.position.y = 0.88 - windup * 0.06 + swing * 0.04;
          rig.parts.body.position.z = family.lunge * swing;
          rig.parts.torso.rotation.y = -family.twist * windup + family.twist * 0.82 * swing;
          rig.parts.torso.rotation.x = 0.18 * windup;
          rig.parts.rightArm.rotation.x = -0.82 - swing * family.arm - windup * 0.7;
          rig.parts.rightArm.rotation.z = -0.3 - swing * 0.6;
          rig.parts.leftArm.rotation.x = family.off + swing * 0.22;
          rig.parts.leftArm.rotation.z = 0.16;
          rig.parts.rightLeg.rotation.x = -0.36 - swing * 0.24;
          rig.parts.leftLeg.rotation.x = 0.14 + swing * 0.14;
          rig.parts.weapon.rotation.z = swing * 0.36;
        }
        break;
      case "attack_ranged":
      case "throw":
        {
          const castT = clamp(rig.animAge / 0.34, 0, 1);
          const castPulse = Math.sin(castT * Math.PI);
          rig.parts.body.position.y = 0.94 + castPulse * 0.02;
          rig.parts.body.position.z = 0.08 * castPulse;
          rig.parts.torso.rotation.y = -0.16 + castPulse * 0.22;
          rig.parts.torso.rotation.x = -0.08;
          rig.parts.rightArm.rotation.x = -1.15 - castPulse * 0.72;
          rig.parts.rightArm.rotation.z = -0.18;
          rig.parts.leftArm.rotation.x = -0.44 - castPulse * 0.22;
          rig.parts.leftArm.rotation.z = 0.14;
          rig.parts.head.rotation.x = -0.1;
          rig.parts.weapon.position.y += castPulse * 0.06;
        }
        break;
      case "special_melee":
        {
          const specialT = clamp(rig.animAge / 0.58, 0, 1);
          const slam = Math.sin(specialT * Math.PI);
          rig.parts.body.position.y = 0.82 - (1 - slam) * 0.08 + slam * 0.06;
          rig.parts.body.position.z = 0.24 * slam;
          rig.parts.torso.rotation.y = -0.52 + slam * 0.46;
          rig.parts.torso.rotation.x = 0.28 - slam * 0.22;
          rig.parts.rightArm.rotation.x = -1.5 - slam * 1.2;
          rig.parts.rightArm.rotation.z = -0.58;
          rig.parts.leftArm.rotation.x = 0.84 + slam * 0.24;
          rig.parts.leftLeg.rotation.x = 0.18;
          rig.parts.rightLeg.rotation.x = -0.42;
          rig.parts.weapon.rotation.z = 0.24 + slam * 0.32;
        }
        break;
      case "special_cast":
        {
          const castT = clamp(rig.animAge / 0.62, 0, 1);
          const pulse = Math.sin(castT * Math.PI);
          rig.parts.body.position.y = 0.98 + pulse * 0.04;
          rig.parts.torso.rotation.x = -0.18;
          rig.parts.torso.rotation.y = pulse * 0.12;
          rig.parts.leftArm.rotation.x = -1.18 - pulse * 0.54;
          rig.parts.rightArm.rotation.x = -1.3 - pulse * 0.68;
          rig.parts.leftArm.rotation.z = 0.2;
          rig.parts.rightArm.rotation.z = -0.2;
          rig.parts.head.rotation.x = -0.14;
          rig.parts.weapon.position.y += pulse * 0.12;
        }
        break;
      case "pickup":
        rig.parts.body.position.y = 0.8;
        rig.parts.torso.rotation.x = 0.74;
        rig.parts.leftArm.rotation.x = 0.5;
        rig.parts.rightArm.rotation.x = 0.4;
        break;
      case "hurt":
      case "stagger":
        rig.parts.body.position.y = 0.9;
        rig.parts.torso.rotation.x = -0.24;
        rig.parts.head.rotation.x = 0.16;
        rig.parts.leftArm.rotation.x = 0.2;
        rig.parts.rightArm.rotation.x = 0.2;
        break;
      default:
        rig.parts.leftArm.rotation.x = idlePulse * 0.05;
        rig.parts.rightArm.rotation.x = -idlePulse * 0.05;
        rig.parts.leftLeg.rotation.x = -idlePulse * 0.04;
        rig.parts.rightLeg.rotation.x = idlePulse * 0.04;
        break;
    }

    if (specialReady) {
      rig.parts.weapon.position.y += Math.sin(elapsed * 8) * 0.03;
    }
  }

  private applyGoblinAnimation(rig: ActorRig, enemy: RemoteEnemyView, elapsed: number): void {
    const gait = Math.sin(elapsed * 8.2 + rig.seed * 0.001);
    const earPulse = Math.sin(elapsed * 6 + rig.seed * 0.0005);
    rig.parts.body.position.y = 0.82 * (enemy.scale || 1) + Math.abs(gait) * 0.03;
    rig.parts.head.rotation.set(0, 0, earPulse * 0.08);
    rig.parts.torso.rotation.set(0, 0, -0.12);
    rig.parts.leftArm.rotation.set(0, 0, 0);
    rig.parts.rightArm.rotation.set(0, 0, 0);
    rig.parts.leftLeg.rotation.set(0, 0, 0);
    rig.parts.rightLeg.rotation.set(0, 0, 0);

    switch (enemy.animationState) {
      case "patrol":
        rig.parts.leftArm.rotation.x = gait * 0.42;
        rig.parts.rightArm.rotation.x = -gait * 0.42;
        rig.parts.leftLeg.rotation.x = -gait * 0.55;
        rig.parts.rightLeg.rotation.x = gait * 0.55;
        break;
      case "alert_run":
      case "run":
        rig.parts.body.position.y = 0.82 * enemy.scale + Math.abs(gait) * 0.08;
        rig.parts.torso.rotation.x = 0.18;
        rig.parts.leftArm.rotation.x = gait * 0.86;
        rig.parts.rightArm.rotation.x = -gait * 0.86;
        rig.parts.leftLeg.rotation.x = -gait * 0.78;
        rig.parts.rightLeg.rotation.x = gait * 0.78;
        break;
      case "attack":
        if (enemy.attackPhase === "windup") {
          const windup = clamp(rig.animAge / 0.6, 0, 1);
          rig.parts.body.position.y = 0.78 * enemy.scale - windup * 0.04;
          rig.parts.body.position.z = -0.08 * windup;
          rig.parts.torso.rotation.x = 0.18;
          rig.parts.torso.rotation.y = -0.42 - windup * 0.24;
          rig.parts.head.rotation.x = 0.08;
          rig.parts.rightArm.rotation.x = -0.92 - windup * 1.05;
          rig.parts.rightArm.rotation.z = -0.22;
          rig.parts.leftArm.rotation.x = 0.38 + windup * 0.28;
          rig.parts.leftLeg.rotation.x = 0.14;
          rig.parts.rightLeg.rotation.x = -0.14;
        } else {
          const release = Math.sin(clamp(rig.animAge / 0.28, 0, 1) * Math.PI * 0.8);
          rig.parts.body.position.y = 0.82 * enemy.scale + release * 0.03;
          rig.parts.body.position.z = 0.14 * release;
          rig.parts.torso.rotation.y = -0.12 + release * 0.58;
          rig.parts.torso.rotation.x = -0.08;
          rig.parts.rightArm.rotation.x = -2.1 + release * 0.48;
          rig.parts.rightArm.rotation.z = -0.54 - release * 0.12;
          rig.parts.leftArm.rotation.x = 0.58 + release * 0.16;
          rig.parts.leftLeg.rotation.x = -0.18 - release * 0.16;
          rig.parts.rightLeg.rotation.x = 0.24 + release * 0.18;
        }
        break;
      case "throw":
      case "special_cast":
        if (enemy.attackPhase === "windup") {
          const gather = clamp(rig.animAge / 0.72, 0, 1);
          rig.parts.body.position.y = 0.82 * enemy.scale - gather * 0.02;
          rig.parts.body.position.z = -0.05 * gather;
          rig.parts.torso.rotation.y = -0.24 - gather * 0.16;
          rig.parts.torso.rotation.x = -0.08;
          rig.parts.rightArm.rotation.x = -0.78 - gather * 1.02;
          rig.parts.rightArm.rotation.z = -0.18;
          rig.parts.leftArm.rotation.x = -0.24 - gather * 0.22;
          rig.parts.head.rotation.x = -0.14;
        } else {
          const release = Math.sin(clamp(rig.animAge / 0.32, 0, 1) * Math.PI * 0.7);
          rig.parts.body.position.z = 0.08 * release;
          rig.parts.torso.rotation.y = -0.06 + release * 0.34;
          rig.parts.rightArm.rotation.x = -1.82 + release * 0.4;
          rig.parts.leftArm.rotation.x = -0.32;
          rig.parts.head.rotation.x = -0.08;
          rig.parts.weapon.position.y += release * 0.08;
        }
        break;
      case "stagger":
      case "hurt":
        rig.parts.torso.rotation.x = -0.22;
        rig.parts.head.rotation.x = 0.18;
        rig.parts.leftArm.rotation.x = 0.25;
        rig.parts.rightArm.rotation.x = 0.25;
        break;
      case "death":
        rig.root.rotation.z = -1.26;
        rig.parts.body.position.y = 0.34;
        break;
      default:
        rig.parts.leftArm.rotation.x = gait * 0.08;
        rig.parts.rightArm.rotation.x = -gait * 0.08;
        break;
    }

    if (enemy.animationState !== "death") {
      rig.root.rotation.z = 0;
    }
  }

  private updateEffects(deltaSeconds: number): void {
    for (let index = this.effects.length - 1; index >= 0; index -= 1) {
      const effect = this.effects[index]!;
      effect.age += deltaSeconds;
      const progress = clamp(effect.age / effect.ttl, 0, 1);
      effect.update(progress, deltaSeconds);
      if (effect.age >= effect.ttl) {
        this.effectRoot.remove(effect.group);
        this.effects.splice(index, 1);
      }
    }
  }

  private addEffect(effect: EffectInstance): void {
    this.effectRoot.add(effect.group);
    this.effects.push(effect);
  }

  private skillColor(player: RemotePlayerView): string {
    const text = `${player.specialName} ${player.weaponName}`.toLowerCase();
    if (text.includes("storm") || text.includes("skybreaker") || text.includes("shock") || text.includes("lightning")) {
      return "#8ad2ff";
    }
    if (text.includes("cinder") || text.includes("magma") || text.includes("fire")) {
      return "#ff9d58";
    }
    if (text.includes("frost") || text.includes("shatter") || text.includes("ice")) {
      return "#c9f4ff";
    }
    if (text.includes("toxic") || text.includes("needle") || text.includes("venom") || text.includes("poison")) {
      return "#9dfb87";
    }
    if (text.includes("halo") || text.includes("pulse") || text.includes("heal")) {
      return "#f0ffaf";
    }
    return player.color;
  }

  private spawnPlayerAnimationEffect(player: RemotePlayerView, rig: ActorRig): void {
    const groundY = this.getGroundHeight(player.x, player.z);
    const origin = new THREE.Vector3(player.x, groundY + 1.05, player.z);
    const color = this.skillColor(player);
    const facing = rig.facing;
    switch (player.animationState) {
      case "attack_melee":
        this.spawnSlashEffect(origin, facing, color, rig.familyOrKind === WeaponFamily.Axe ? 2.4 : rig.familyOrKind === WeaponFamily.Dagger ? 1.45 : 1.9, 0.28);
        if (rig.familyOrKind === WeaponFamily.Fist) {
          this.spawnPulseEffect(origin, color, 1.1, 0.22);
        }
        break;
      case "attack_ranged":
        this.spawnBoltEffect(origin, facing, color, rig.familyOrKind === WeaponFamily.Staff ? 6.4 : 5.4, 0.32);
        break;
      case "special_melee":
        this.spawnSpecialEffect(player.specialName, origin, facing, color, true);
        break;
      case "special_cast":
        this.spawnSpecialEffect(player.specialName, origin, facing, color, false);
        break;
      case "dodge":
        this.spawnPulseEffect(new THREE.Vector3(player.x, groundY + 0.15, player.z), "#d6e4c2", 1.6, 0.2);
        break;
      case "jump":
        this.spawnPulseEffect(new THREE.Vector3(player.x, groundY + 0.08, player.z), "#e8dcb4", 1.25, 0.18);
        break;
      default:
        break;
    }
  }

  private spawnSpecialEffect(name: string, origin: THREE.Vector3, facing: number, color: string, melee: boolean): void {
    switch (name) {
      case "Storm Lunge":
        this.spawnSlashEffect(origin, facing, "#8ad2ff", 2.35, 0.34);
        this.spawnBeamEffect(origin, facing, "#8ad2ff", 5.2, 0.32, 0.16);
        break;
      case "Cinder Cross":
        this.spawnSlashEffect(origin, facing - 0.22, "#ff9d58", 2.1, 0.3);
        this.spawnSlashEffect(origin, facing + 0.22, "#ffcf72", 2.1, 0.34);
        break;
      case "Magma Splitter":
        this.spawnBurstEffect(origin, "#ff8d54", 2.8, 0.46);
        this.spawnPulseEffect(new THREE.Vector3(origin.x, 0.1, origin.z), "#ffb067", 2.8, 0.5);
        break;
      case "Shatterfall":
        this.spawnBurstEffect(origin, "#c9f4ff", 2.5, 0.46);
        this.spawnPulseEffect(new THREE.Vector3(origin.x, 0.1, origin.z), "#c9f4ff", 2.6, 0.5);
        break;
      case "Toxic Bloom":
        this.spawnBurstEffect(origin, "#9dfb87", 2.3, 0.42);
        this.spawnBeamEffect(origin, facing, "#9dfb87", 3.8, 0.28, 0.12);
        break;
      case "Needle Rush":
        this.spawnBoltEffect(origin, facing - 0.12, "#9dfb87", 4.8, 0.22);
        this.spawnBoltEffect(origin, facing, "#7ef0ad", 5.2, 0.24);
        this.spawnBoltEffect(origin, facing + 0.12, "#b7ff7f", 4.8, 0.26);
        break;
      case "Verdant Halo":
        this.spawnPulseEffect(new THREE.Vector3(origin.x, 0.1, origin.z), "#f0ffaf", 3.2, 0.58);
        this.spawnBurstEffect(origin, "#d8f7ba", 1.6, 0.52);
        break;
      case "Skybreaker Beam":
        this.spawnBeamEffect(origin, facing, "#8ad2ff", 8.4, 0.44, 0.2);
        this.spawnBurstEffect(origin, "#bfdfff", 1.2, 0.24);
        break;
      case "Frost Coil":
        this.spawnOrbEffect(origin, facing, "#c9f4ff", 5.8, 0.46);
        break;
      case "Pulse Driver":
        this.spawnSlashEffect(origin, facing, "#f0ffaf", 1.75, 0.24);
        this.spawnPulseEffect(new THREE.Vector3(origin.x, 0.1, origin.z), "#f0ffaf", 2.2, 0.34);
        break;
      default:
        if (melee) {
          this.spawnSlashEffect(origin, facing, color, 2.05, 0.34);
        } else {
          this.spawnBeamEffect(origin, facing, color, 5.6, 0.34, 0.16);
        }
        break;
    }
  }

  private spawnSlashEffect(origin: THREE.Vector3, facing: number, color: string, radius: number, ttl: number): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    group.rotation.y = facing;
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.08, 8, 28, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 }),
    );
    mesh.rotation.x = Math.PI * 0.25;
    mesh.rotation.z = Math.PI * 0.7;
    group.add(mesh);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const material = mesh.material as THREE.MeshBasicMaterial;
        group.scale.setScalar(0.7 + progress * 0.55);
        group.position.y = origin.y + progress * 0.34;
        material.opacity = 0.72 * (1 - progress);
      },
    });
  }

  private spawnBeamEffect(origin: THREE.Vector3, facing: number, color: string, length: number, ttl: number, radius: number): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    group.rotation.y = facing;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 10, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.66 }),
    );
    mesh.rotation.z = Math.PI / 2;
    mesh.position.z = -length * 0.5;
    group.add(mesh);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.opacity = 0.66 * (1 - progress);
        group.scale.set(1 + progress * 0.18, 1, 1);
      },
    });
  }

  private spawnPulseEffect(origin: THREE.Vector3, color: string, radius: number, ttl: number): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.35, radius * 0.42, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const material = ring.material as THREE.MeshBasicMaterial;
        ring.scale.setScalar(0.65 + progress * 1.2);
        material.opacity = 0.6 * (1 - progress);
      },
    });
  }

  private spawnBurstEffect(origin: THREE.Vector3, color: string, scale: number, ttl: number): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    const bloom = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.62 }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.48 }),
    );
    ring.rotation.x = Math.PI / 2;
    group.add(bloom, ring);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const bloomMaterial = bloom.material as THREE.MeshBasicMaterial;
        const ringMaterial = ring.material as THREE.MeshBasicMaterial;
        group.scale.setScalar(0.8 + progress * scale);
        group.position.y = origin.y + progress * 0.5;
        bloomMaterial.opacity = 0.62 * (1 - progress);
        ringMaterial.opacity = 0.48 * (1 - progress);
      },
    });
  }

  private spawnBoltEffect(origin: THREE.Vector3, facing: number, color: string, distance: number, ttl: number): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    group.rotation.y = facing;
    const bolt = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.76, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.74 }),
    );
    bolt.rotation.x = Math.PI / 2;
    group.add(bolt);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const material = bolt.material as THREE.MeshBasicMaterial;
        group.position.set(origin.x + Math.sin(facing) * distance * progress, origin.y, origin.z + Math.cos(facing) * distance * progress);
        material.opacity = 0.74 * (1 - progress);
      },
    });
  }

  private spawnOrbEffect(origin: THREE.Vector3, facing: number, color: string, distance: number, ttl: number): void {
    const group = new THREE.Group();
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 14, 14),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.74 }),
    );
    const trail = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.04, 8, 18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.34 }),
    );
    trail.rotation.x = Math.PI / 2;
    group.add(orb, trail);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const orbMaterial = orb.material as THREE.MeshBasicMaterial;
        const trailMaterial = trail.material as THREE.MeshBasicMaterial;
        group.position.set(origin.x + Math.sin(facing) * distance * progress, origin.y + 0.18 + Math.sin(progress * Math.PI) * 0.22, origin.z + Math.cos(facing) * distance * progress);
        trail.scale.setScalar(0.8 + progress * 0.8);
        orbMaterial.opacity = 0.74 * (1 - progress * 0.85);
        trailMaterial.opacity = 0.34 * (1 - progress);
      },
    });
  }

  private spawnHitSpark(origin: THREE.Vector3, color: string, ttl: number, scale: number): void {
    const group = new THREE.Group();
    const spark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14 * scale, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.16 * scale, 0.24 * scale, 18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    group.position.copy(origin);
    group.add(spark, ring);
    this.addEffect({
      group,
      age: 0,
      ttl,
      update: (progress) => {
        const sparkMaterial = spark.material as THREE.MeshBasicMaterial;
        const ringMaterial = ring.material as THREE.MeshBasicMaterial;
        group.position.y = origin.y + progress * 0.24;
        group.scale.setScalar(0.8 + progress * 0.6);
        sparkMaterial.opacity = 0.8 * (1 - progress);
        ringMaterial.opacity = 0.5 * (1 - progress);
      },
    });
  }

  private updateSectorVisibility(state: RoomStateView): void {
    const localPlayer = state.players.find((player) => player.id === this.localPlayerId) ?? state.players[0];
    if (!localPlayer) {
      return;
    }
    const localRig = this.playerRigs.get(localPlayer.id);
    const focusX = localRig?.displayX ?? localPlayer.x;
    const focusZ = localRig?.displayZ ?? localPlayer.z;
    for (const sector of this.propSectors) {
      sector.group.visible =
        sector.alwaysVisible === true || Math.hypot(focusX - sector.center.x, focusZ - sector.center.z) <= VISIBILITY_RADIUS;
    }
  }

  private updateEncounterFeedback(state: RoomStateView): void {
    const intensity = state.encounterIntensity;
    const inCitadel = state.areaName === "Seed Rise Citadel";
    const fog = this.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.color.set(inCitadel ? "#9f9385" : state.areaName === "Seed Rise" ? "#b5a58c" : state.areaName === "Goblin Thicket" ? "#8ea07f" : "#9cb39b");
      fog.near = 68 - intensity * 10;
      fog.far = 168 - intensity * 18;
    }
    this.scene.background = new THREE.Color(inCitadel ? "#9d9588" : state.areaName === "Seed Rise" ? "#bca48a" : state.areaName === "Goblin Thicket" ? "#8ca180" : "#9ab6a2");
    this.dangerLight.intensity = 0.45 + intensity * 0.85;
    this.dangerLight.color.set(state.bossPhase > 1 ? "#ff9974" : intensity > 0.75 ? "#ffd07f" : "#e6efb7");
    const areaMaterial = this.areaWash.material as THREE.MeshBasicMaterial;
    areaMaterial.color.set(
      state.bossPhase > 1 ? "#ff9a84" : inCitadel ? "#ccb27e" : state.threatBand === "Extreme" ? "#ffb76d" : state.threatBand === "High" ? "#d6cb7d" : "#87a96a",
    );
    areaMaterial.opacity = 0.06 + intensity * 0.08;
    const referencePlayer = state.players.find((player) => player.id === this.localPlayerId) ?? state.players[0];
    const referenceRig = referencePlayer ? this.playerRigs.get(referencePlayer.id) : undefined;
    if (referencePlayer) {
      const washX = referenceRig?.displayX ?? referencePlayer.x;
      const washZ = referenceRig?.displayZ ?? referencePlayer.z;
      this.areaWash.position.set(washX, this.getGroundHeight(washX, washZ) + 0.04, washZ);
      this.areaWash.scale.setScalar(1 + intensity * 0.35);
    }
    const aimMaterial = this.aimMarker.material as THREE.MeshBasicMaterial;
    aimMaterial.color.set(state.bossPhase > 1 ? "#ffb8a5" : "#d8f4a5");
    aimMaterial.opacity = 0.58 + intensity * 0.18;
  }

  private updateCamera(state: RoomStateView): void {
    const localPlayer = state.players.find((player) => player.id === this.localPlayerId) ?? state.players[0];
    if (!localPlayer) {
      return;
    }
    const localRig = this.playerRigs.get(localPlayer.id);
    const focusX = localRig?.displayX ?? localPlayer.x;
    const focusZ = localRig?.displayZ ?? localPlayer.z;
    const focusGround = this.getGroundHeight(focusX, focusZ);
    const cosPitch = Math.cos(this.orbitPitch);
    const forward = new THREE.Vector3(Math.sin(this.orbitYaw) * cosPitch, -Math.sin(this.orbitPitch), -Math.cos(this.orbitYaw) * cosPitch);
    const lookAhead = new THREE.Vector3(Math.sin(this.orbitYaw) * 1.25, 0, -Math.cos(this.orbitYaw) * 1.25);
    const aimTargetX = focusX + lookAhead.x * 6.4;
    const aimTargetZ = focusZ + lookAhead.z * 6.4;
    const aimGround = this.getGroundHeight(aimTargetX, aimTargetZ);
    this.currentAimPoint.set(aimTargetX, aimGround, aimTargetZ);
    this.aimMarker.position.set(this.currentAimPoint.x, aimGround + 0.12, this.currentAimPoint.z);
    this.cameraFocusPoint.set(focusX, focusGround + 1.55, focusZ);
    const desired = new THREE.Vector3(
      clamp(this.cameraFocusPoint.x - forward.x * 9.25, WORLD_MIN_X + 3, WORLD_MAX_X - 3),
      clamp(this.cameraFocusPoint.y - forward.y * 9.25, 6.5, 20),
      clamp(this.cameraFocusPoint.z - forward.z * 9.25, WORLD_MIN_Z + 3, WORLD_MAX_Z - 3),
    );
    const target = new THREE.Vector3(this.cameraFocusPoint.x + lookAhead.x, this.cameraFocusPoint.y + 0.15, this.cameraFocusPoint.z + lookAhead.z);
    this.camera.position.lerp(desired, 0.12);
    if (this.cameraLookTarget.lengthSq() === 0) {
      this.cameraLookTarget.copy(target);
    } else {
      this.cameraLookTarget.lerp(target, 0.18);
    }
    this.camera.lookAt(this.cameraLookTarget);
  }

  private handleMouseMove(event: MouseEvent): void {
    this.pointerScreenX = event.clientX;
    this.pointerScreenY = event.clientY;
    this.pointerOverViewport = this.isPointerWithinViewport(event.clientX, event.clientY);
    if (!this.cameraInputEnabled) {
      return;
    }
    if (this.cameraDragActive && (event.buttons & 1) === 0) {
      this.stopCameraDrag();
      return;
    }
    if (!this.cameraDragActive) {
      return;
    }
    const deltaX = event.clientX - this.lastDragX;
    const deltaY = event.clientY - this.lastDragY;
    this.lastDragX = event.clientX;
    this.lastDragY = event.clientY;
    this.dragDistance += Math.hypot(deltaX, deltaY);
    const sensitivity = 0.0028;
    const invertX = this.invertCameraX ? -1 : 1;
    const invertY = this.invertCameraY ? -1 : 1;
    this.orbitYaw -= deltaX * sensitivity * invertX;
    this.orbitPitch = clamp(this.orbitPitch - deltaY * sensitivity * 0.86 * invertY, 0.38, 1.05);
  }

  private handleMouseDown(event: MouseEvent): void {
    if (!this.cameraInputEnabled || event.button !== 0) {
      return;
    }
    this.pointerOverViewport = this.isPointerWithinViewport(event.clientX, event.clientY);
    if (!this.pointerOverViewport) {
      return;
    }
    this.cameraDragActive = true;
    this.dragDistance = 0;
    this.mouseDownX = event.clientX;
    this.mouseDownY = event.clientY;
    this.lastDragX = event.clientX;
    this.lastDragY = event.clientY;
    this.pointerScreenX = event.clientX;
    this.pointerScreenY = event.clientY;
    event.preventDefault();
  }

  private handleMouseUp(event: MouseEvent): void {
    this.pointerOverViewport = this.isPointerWithinViewport(event.clientX, event.clientY);
    if (event.button === 0 && this.cameraInputEnabled && this.pointerOverViewport && this.dragDistance < 8) {
      this.pendingTargetSelection = this.pickEnemyAtScreenPoint(event.clientX, event.clientY);
    }
    if (event.button === 0) {
      this.stopCameraDrag();
    }
  }

  private handleWindowBlur(): void {
    this.pointerOverViewport = false;
    this.stopCameraDrag();
  }

  private isPointerWithinViewport(x: number, y: number): boolean {
    const rect = this.viewportElement.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  private stopCameraDrag(): void {
    this.cameraDragActive = false;
    this.dragDistance = 0;
  }

  private pickEnemyAtScreenPoint(screenX: number, screenY: number): string | null {
    const state = this.latestState;
    if (!state) {
      return null;
    }
    const rect = this.viewportElement.getBoundingClientRect();
    let bestEnemyId: string | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const enemy of state.enemies) {
      const rig = this.enemyRigs.get(enemy.id);
      if (!rig || enemy.hp <= 0) {
        continue;
      }
      const projected = new THREE.Vector3(rig.displayX, rig.root.position.y + 1.1 * enemy.scale, rig.displayZ).project(this.camera);
      if (projected.z < -1 || projected.z > 1) {
        continue;
      }
      const enemyScreenX = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
      const enemyScreenY = rect.top + (-projected.y * 0.5 + 0.5) * rect.height;
      const distance = Math.hypot(screenX - enemyScreenX, screenY - enemyScreenY);
      const threshold = 42 + enemy.scale * 10;
      if (distance <= threshold && distance < bestDistance) {
        bestDistance = distance;
        bestEnemyId = enemy.id;
      }
    }
    return bestEnemyId;
  }

  private readonly preventContextMenu = (event: Event): void => {
    if (this.cameraInputEnabled) {
      event.preventDefault();
    }
  };

  private handleResize(): void {
    const rect = this.viewportElement.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }
}

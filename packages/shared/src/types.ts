export type Id = string;
export const BACKPACK_CAPACITY = 48;

export enum WeaponFamily {
  Sword = "sword",
  Axe = "axe",
  Dagger = "dagger",
  Staff = "staff",
  Wand = "wand",
  Fist = "fist",
}

export enum StatType {
  Strength = "strength",
  Intelligence = "intelligence",
  Dexterity = "dexterity",
}

export enum ElementType {
  Physical = "physical",
  Fire = "fire",
  Ice = "ice",
  Lightning = "lightning",
  Poison = "poison",
}

export enum StatusType {
  Burn = "burn",
  Chill = "chill",
  Shock = "shock",
  Poison = "poison",
}

export enum TriggerType {
  OnHit = "on_hit",
  OnCrit = "on_crit",
  OnDodge = "on_dodge",
  OnKill = "on_kill",
  OnSpecialCast = "on_special_cast",
  Periodic = "periodic",
  LowHealth = "low_health",
}

export enum ItemSlotType {
  Weapon = "weapon",
  Helm = "helm",
  Chest = "chest",
  Boots = "boots",
  RingA = "ring_a",
  RingB = "ring_b",
  Amulet = "amulet",
}

export enum ReactionTag {
  BurnMark = "burn_mark",
  ShockMark = "shock_mark",
  VenomMark = "venom_mark",
  FrostMark = "frost_mark",
  HealSeed = "heal_seed",
  BurstReady = "burst_ready",
}

export enum EffectPayloadType {
  Projectile = "projectile",
  Arc = "arc",
  Slam = "slam",
  Burst = "burst",
  Beam = "beam",
  HealPulse = "heal_pulse",
  ShieldPulse = "shield_pulse",
  Zone = "zone",
  Chain = "chain",
}

export enum BehaviorPackageFamily {
  AttackSource = "attack_source",
  WeaponSpecial = "weapon_special",
  SupportModifier = "support_modifier",
  PassiveProc = "passive_proc",
  DefensiveProc = "defensive_proc",
  RecoveryProc = "recovery_proc",
}

export enum Rarity {
  Common = "common",
  Magic = "magic",
  Rare = "rare",
  Epic = "epic",
}

export enum AnimationState {
  Idle = "idle",
  Run = "run",
  Dodge = "dodge",
  Jump = "jump",
  AttackMelee = "attack_melee",
  AttackRanged = "attack_ranged",
  SpecialMelee = "special_melee",
  SpecialCast = "special_cast",
  Pickup = "pickup",
  Hurt = "hurt",
  Patrol = "patrol",
  AlertRun = "alert_run",
  Attack = "attack",
  Throw = "throw",
  Stagger = "stagger",
  Death = "death",
}

export enum EnemyVisualKind {
  GoblinScout = "goblin_scout",
  GoblinRaider = "goblin_raider",
  GoblinShaman = "goblin_shaman",
  GoblinElite = "goblin_elite",
  GoblinBoss = "goblin_boss",
}

export type EnemyAttackKind = "none" | "arc" | "line" | "nova";
export type EnemyAttackPhase = "idle" | "windup" | "recover";

export type Stats = Record<StatType, number>;
export type ItemTag =
  | "melee"
  | "ranged"
  | "projectile"
  | "spell"
  | "cleave"
  | "rapid"
  | "heavy"
  | "mobility"
  | "support"
  | "heal"
  | "burst"
  | "chain"
  | "zone"
  | "fire"
  | "ice"
  | "lightning"
  | "poison";

export type ProcModifierKey =
  | "multi_hit"
  | "attack_echo"
  | "projectile_split"
  | "chain_lightning"
  | "spell_on_hit"
  | "spell_on_special"
  | "heal_burst"
  | "shield_pulse"
  | "element_zone"
  | "kill_explosion"
  | "consume_status"
  | "double_cast";

export interface StatRollRange {
  min: number;
  max: number;
}

export interface AttackProfile {
  id: Id;
  name: string;
  payload: EffectPayloadType;
  tags: ItemTag[];
  baseDamage: number;
  cadenceSeconds: number;
  range: number;
  element: ElementType;
  chargeGain: number;
}

export interface WeaponSpecialDefinition {
  id: Id;
  name: string;
  description: string;
  payload: EffectPayloadType;
  tags: ItemTag[];
  chargeCost: number;
  cooldownSeconds: number;
  baseDamage: number;
  element: ElementType;
  appliedReactionTags: ReactionTag[];
  detonatorTags: ReactionTag[];
  healAmount?: number;
  shieldAmount?: number;
  range: number;
}

export interface WeaponBaseDefinition {
  id: Id;
  family: WeaponFamily;
  name: string;
  attackProfile: AttackProfile;
  candidateSpecialIds: Id[];
  legalTags: ItemTag[];
  scaling: Partial<Record<StatType, number>>;
  elementBias: ElementType[];
}

export interface SupportModifierDefinition {
  id: Id;
  name: string;
  description: string;
  key: ProcModifierKey;
  trigger: TriggerType;
  targetTags: ItemTag[];
  magnitudeRange: StatRollRange;
  appliesToSpecial?: boolean;
  appliesToAttack?: boolean;
}

export interface EffectFragmentDefinition {
  id: Id;
  family: BehaviorPackageFamily;
  name: string;
  description: string;
  trigger: TriggerType;
  payload: EffectPayloadType;
  tags: ItemTag[];
  element?: ElementType;
  magnitudeRange: StatRollRange;
  key?: ProcModifierKey;
  appliedReactionTags?: ReactionTag[];
}

export interface ArmorAccessoryDefinition {
  id: Id;
  slot: ItemSlotType;
  name: string;
  legalTags: ItemTag[];
  statBias: Partial<Record<StatType, StatRollRange>>;
  allowedFamilies: BehaviorPackageFamily[];
}

export interface ReactionDefinition {
  id: Id;
  name: string;
  setupTag: ReactionTag;
  detonatorTag: ReactionTag;
  windowSeconds: number;
  outcome: "damage_explosion" | "healing_explosion" | "status_explosion";
  payload: EffectPayloadType;
  element: ElementType;
  baseMagnitude: number;
  statusApplied?: StatusType;
  description: string;
}

export interface GeneratedModifier {
  definitionId: Id;
  name: string;
  description: string;
  key: ProcModifierKey;
  magnitude: number;
  trigger: TriggerType;
  targetTags: ItemTag[];
  appliesToSpecial: boolean;
  appliesToAttack: boolean;
}

export interface GeneratedEffectFragment {
  definitionId: Id;
  name: string;
  family: BehaviorPackageFamily;
  trigger: TriggerType;
  payload: EffectPayloadType;
  magnitude: number;
  tags: ItemTag[];
  element?: ElementType;
  key?: ProcModifierKey;
  appliedReactionTags: ReactionTag[];
}

export interface GeneratedItemInstance {
  id: Id;
  seed: number;
  slot: ItemSlotType;
  rarity: Rarity;
  baseId: Id;
  name: string;
  family?: WeaponFamily;
  primaryElement?: ElementType;
  stats: Partial<Stats>;
  attackProfile?: AttackProfile;
  special?: WeaponSpecialDefinition;
  modifiers: GeneratedModifier[];
  effects: GeneratedEffectFragment[];
  tooltip: string[];
  value: number;
}

export interface EquipmentSlots {
  weapon: GeneratedItemInstance;
  helm: GeneratedItemInstance;
  chest: GeneratedItemInstance;
  boots: GeneratedItemInstance;
  ringA: GeneratedItemInstance;
  ringB: GeneratedItemInstance;
  amulet: GeneratedItemInstance;
}

export interface CombatStatBlock {
  primary: Stats;
  maxHealth: number;
  armor: number;
  attackRate: number;
  critChance: number;
  statusChance: number;
  statusDuration: number;
  moveSpeed: number;
  specialGainRate: number;
}

export interface PlayerLoadoutSnapshot {
  level: number;
  equipment: EquipmentSlots;
  combatStats: CombatStatBlock;
}

export interface SaveProfile {
  id: Id;
  version: number;
  level: number;
  xp: number;
  allocatedStats: Stats;
  inventory: GeneratedItemInstance[];
  equipped: Record<ItemSlotType, Id>;
  lastSpawnPointId?: Id;
}

export interface RoomDefinition {
  id: Id;
  label: string;
  kind: "combat" | "boss";
  enemyArchetypes: Id[];
  totalEnemies: number;
}

export interface EnemyArchetypeDefinition {
  id: Id;
  name: string;
  kind: "standard" | "elite" | "boss";
  health: number;
  damage: number;
  speed: number;
  range: number;
  element: ElementType;
  scale: number;
  visualKind?: EnemyVisualKind;
}

export interface OverworldSpawnPoint {
  id: Id;
  x: number;
  z: number;
  safe: boolean;
  label: string;
}

export interface OverworldRegionDefinition {
  id: Id;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  theme: "refuge" | "causeway" | "thicket" | "rise" | "citadel";
  threat: number;
  propFamilies: string[];
  encounterIds: Id[];
}

export interface CampDefinition {
  id: Id;
  x: number;
  z: number;
  radius: number;
  leashRadius: number;
  enemyArchetypes: Id[];
  elite: boolean;
  respawnSeconds: number;
  rewardTier: "normal" | "elite" | "boss";
}

export interface PatrolRouteDefinition {
  id: Id;
  points: Array<{ x: number; z: number }>;
  enemyArchetypes: Id[];
  aggroRadius: number;
}

export interface WorldObstacleDefinition {
  id: Id;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  kind: "outer_wall" | "inner_wall" | "gatehouse" | "blocker";
}

export interface GroundLootState {
  id: Id;
  rarity: Rarity;
  x: number;
  z: number;
  pickupRadius: number;
  sourceType: "camp" | "patrol" | "boss" | "world" | "drop";
}

export interface CampRuntimeState {
  campId: Id;
  aliveEnemyIds: Id[];
  clearedAt?: number;
  respawnAt?: number;
  activeLootIds: Id[];
}

export interface PatrolRuntimeState {
  patrolId: Id;
  enemyIds: Id[];
  currentWaypoint: number;
  alertTargetId?: Id;
  returningToRoute: boolean;
}

export interface BossRuntimeState {
  encounterActive: boolean;
  phase: number;
  hpThresholdFlags: number[];
  summonFlags: number[];
}

export interface OverworldStateSnapshot {
  runId: Id;
  mapLabel: string;
  objective: string;
  areaName: string;
  threatBand: string;
  playerIds: Id[];
  enemyIds: Id[];
  lootIds: Id[];
  bossPhase: number;
}

export interface ActorVisualDefinition {
  modelKind: "warrior" | "goblin";
  colorSet: Record<string, string>;
  scale: number;
  weaponOffset: { x: number; y: number; z: number };
}

export interface InventoryOverlayState {
  open: boolean;
  selectedItemId?: Id;
  hoveredItemId?: Id;
  compareItemId?: Id;
}

export interface MatchStateSnapshot {
  runId: Id;
  roomIndex: number;
  roomId: Id;
  enemyIds: Id[];
  playerIds: Id[];
  seed: number;
}

export interface ClientInputMessage {
  seq: number;
  moveX: number;
  moveZ: number;
  targetEnemyId?: Id;
  aimX: number;
  aimZ: number;
  dodge: boolean;
  jump: boolean;
  interact: boolean;
}

export interface CastWeaponSpecialRequest {
  targetEnemyId?: Id;
  aimX: number;
  aimZ: number;
}

export interface EquipmentChangeRequest {
  itemId: Id;
  targetSlot: ItemSlotType;
}

export interface UnequipItemRequest {
  slot: ItemSlotType;
}

export interface DropItemRequest {
  itemId: Id;
}

export interface ReactionTrigger {
  targetId: Id;
  sourcePlayerId: Id;
  tag: ReactionTag;
  createdAt: number;
}

export interface ServerStateDelta {
  serverTime: number;
  roomIndex: number;
  roomLabel: string;
}

export interface DamageContext {
  sourceStats: CombatStatBlock;
  attack: AttackProfile | WeaponSpecialDefinition;
  modifiers: GeneratedModifier[];
  targetArmor: number;
  reactionBonus?: number;
}

export interface RuntimeChargeState {
  current: number;
  max: number;
}

export interface LootRoll {
  item: GeneratedItemInstance;
  fromRoom: number;
}

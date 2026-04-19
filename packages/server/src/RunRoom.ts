import { Client, Room } from "colyseus";
import {
  AnimationState,
  BACKPACK_CAPACITY,
  calculateDamage,
  CampDefinition,
  CastWeaponSpecialRequest,
  ClientInputMessage,
  type ChunkData,
  createStarterProfile,
  ensureStarterInventory,
  ElementType,
  EnemyAttackKind,
  EnemyAttackPhase,
  EnemyArchetypeDefinition,
  EquipmentChangeRequest,
  DropItemRequest,
  gatherAllModifiers,
  gainSpecialCharge,
  generateGear,
  generateWeapon,
  GeneratedItemInstance,
  hashStringSeed,
  ItemSlotType,
  materializeLoadout,
  MESSAGE_CAST_SPECIAL,
  MESSAGE_CHUNK_DATA,
  MESSAGE_CHUNK_RELEASE,
  MESSAGE_CHUNK_REQUEST,
  MESSAGE_DROP_ITEM,
  MESSAGE_EQUIP_ITEM,
  MESSAGE_INPUT,
  MESSAGE_REQUEST_PROFILE,
  MESSAGE_SET_LOADOUT,
  MESSAGE_UNEQUIP_ITEM,
  PatrolRouteDefinition,
  reactions,
  ReactionTag,
  ReactionTrigger,
  Rarity,
  RuntimeChargeState,
  SaveProfile,
  SeededRng,
  specialEchoChance,
  spendSpecialCharge,
  StatType,
  StatusType,
  TriggerType,
  UnequipItemRequest,
  WeaponFamily,
  WeaponSpecialDefinition,
} from "@motherseed/shared";
import { EnemyState, LootState, PlayerState, RunState } from "./schema.js";
import { ProfileRepository } from "./profileRepository.js";
import { markRoomCreated, markRoomDisposed, markRoomSnapshot, markSimulation, recordServerError } from "./serverStatus.js";
import { World } from "./worldgen/index.js";
import { chunkCoordsForPosition } from "./worldgen/chunk.js";
import { WorldPersistence } from "./worldgen/persistence.js";

type RuntimePlayer = {
  profile: SaveProfile;
  input: ClientInputMessage;
  attackTimer: number;
  specialTimer: number;
  dodgeTimer: number;
  jumpCooldown: number;
  y: number;
  verticalVelocity: number;
  shield: number;
  charge: RuntimeChargeState;
};

type RuntimeEnemy = {
  archetype: EnemyArchetypeDefinition;
  attackTimer: number;
  abilityTimer: number;
  attackPhase: EnemyAttackPhase;
  attackPhaseTimer: number;
  attackFacing: number;
  attackKind: EnemyAttackKind;
  attackRange: number;
  attackWidth: number;
  attackDamage: number;
  attackName: string;
  attackTargetId: string | undefined;
  attackAnimation: AnimationState;
  attackRecoverSeconds: number;
  attackTravelDistance: number;
  reactionTriggers: ReactionTrigger[];
  statusType: StatusType | null;
  statusRemaining: number;
  statusTickTimer: number;
  homeX: number;
  homeZ: number;
  leashRadius: number;
  campId: string | undefined;
  patrolId: string | undefined;
  patrolWaypoint: number | undefined;
  rewardTier: "normal" | "elite" | "boss" | "patrol" | "add";
  aggroTargetId: string | undefined;
  dead: boolean;
};

type RuntimeCamp = {
  definition: CampDefinition;
  enemyIds: Set<string>;
  clearedAt: number | null;
  respawnAt: number | null;
  rewardLooted: boolean;
};

type RuntimePatrol = {
  definition: PatrolRouteDefinition;
  enemyIds: Set<string>;
  currentWaypoint: number;
};

type EnemyAttackDefinition = {
  kind: Exclude<EnemyAttackKind, "none">;
  name: string;
  animation: AnimationState;
  windupSeconds: number;
  recoverSeconds: number;
  cooldownSeconds: number;
  range: number;
  width: number;
  damageBonus: number;
  travelDistance?: number;
};

type TimedEvent = {
  text: string;
  expiresAt: number;
};

const PICKUP_RADIUS = 2.25;
const PLAYER_COLLIDER_RADIUS = 0.68;
const DODGE_IFRAME_THRESHOLD = 0.34;
const JUMP_INITIAL_VELOCITY = 6.2;
const JUMP_GRAVITY = 18;
const JUMP_COOLDOWN_SECONDS = 0.12;

const ENEMY_ATTACKS = {
  scoutBolt: {
    kind: "line",
    name: "Goblin scout bolt",
    animation: AnimationState.Throw,
    windupSeconds: 0.58,
    recoverSeconds: 0.3,
    cooldownSeconds: 1.45,
    range: 8.8,
    width: 0.85,
    damageBonus: 0,
  },
  raiderSlash: {
    kind: "arc",
    name: "Goblin raider slash",
    animation: AnimationState.Attack,
    windupSeconds: 0.42,
    recoverSeconds: 0.28,
    cooldownSeconds: 1.05,
    range: 2.1,
    width: 0.92,
    damageBonus: 0,
    travelDistance: 0.35,
  },
  shamanHex: {
    kind: "line",
    name: "Goblin shaman hex",
    animation: AnimationState.SpecialCast,
    windupSeconds: 0.68,
    recoverSeconds: 0.38,
    cooldownSeconds: 1.8,
    range: 8.6,
    width: 1.05,
    damageBonus: 2,
  },
  bruteSlam: {
    kind: "line",
    name: "Goblin brute slam",
    animation: AnimationState.Attack,
    windupSeconds: 0.7,
    recoverSeconds: 0.38,
    cooldownSeconds: 1.6,
    range: 3.4,
    width: 1.3,
    damageBonus: 6,
    travelDistance: 1.15,
  },
  bruteCleave: {
    kind: "arc",
    name: "Goblin brute cleave",
    animation: AnimationState.Attack,
    windupSeconds: 0.54,
    recoverSeconds: 0.32,
    cooldownSeconds: 1.25,
    range: 2.45,
    width: 1.04,
    damageBonus: 2,
    travelDistance: 0.42,
  },
  warlordCleave: {
    kind: "arc",
    name: "Goblin Warlord cleaver",
    animation: AnimationState.Attack,
    windupSeconds: 0.58,
    recoverSeconds: 0.36,
    cooldownSeconds: 1.1,
    range: 3,
    width: 1.08,
    damageBonus: 4,
    travelDistance: 0.48,
  },
  warlordCry: {
    kind: "nova",
    name: "Goblin Warlord war cry",
    animation: AnimationState.SpecialCast,
    windupSeconds: 0.92,
    recoverSeconds: 0.48,
    cooldownSeconds: 4.8,
    range: 6.2,
    width: 0,
    damageBonus: 8,
  },
} satisfies Record<string, EnemyAttackDefinition>;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

export class RunRoom extends Room<RunState> {
  public maxClients = 2;

  private world!: World;
  private worldPersistence!: WorldPersistence;
  private readonly runtimePlayers = new Map<string, RuntimePlayer>();
  private readonly runtimeEnemies = new Map<string, RuntimeEnemy>();
  private readonly runtimeCamps = new Map<string, RuntimeCamp>();
  private readonly runtimePatrols = new Map<string, RuntimePatrol>();
  private readonly pendingLoot = new Map<string, GeneratedItemInstance>();
  private readonly bossPhaseThresholds = new Set<number>();
  private readonly chunkSubscriptions = new Map<string, Set<string>>();
  private readonly warmedChunkIds = new Set<string>();
  private readonly pendingChunkIds = new Set<string>();
  private readonly timedEvents: TimedEvent[] = [];
  private readonly sessionSeed = hashStringSeed(`overworld-${Date.now()}`);
  private profileRepository!: ProfileRepository;

  public async onCreate(options: { profileRepository: ProfileRepository; world: World; worldPersistence: WorldPersistence }): Promise<void> {
    this.profileRepository = options.profileRepository;
    this.world = options.world;
    this.worldPersistence = options.worldPersistence;
    this.setState(new RunState());
    this.state.runId = `run-${Date.now()}`;
    this.state.mapLabel = "MotherSeed Overworld";
    this.state.roomIndex = 0;
    this.state.roomLabel = "Refuge Edge";
    this.state.areaName = "Refuge Edge";
    this.state.threatBand = "Low";
    this.state.objective = "Leave refuge and clear goblin camps.";
    this.state.encounterIntensity = 0.15;
    this.state.bossPhase = 1;
    markRoomCreated(this.state.runId, this.state.roomLabel);
    this.initializeOverworld();

    this.onMessage(MESSAGE_INPUT, (client, message: ClientInputMessage) => {
      const runtime = this.runtimePlayers.get(client.sessionId);
      if (!runtime) {
        return;
      }
      runtime.input = message;
      if (message.dodge && runtime.dodgeTimer <= 0) {
        runtime.dodgeTimer = 0.55;
        runtime.shield = Math.max(runtime.shield, this.findShieldPulse(runtime.profile));
        const state = this.state.players.get(client.sessionId);
        if (state) {
          this.setPlayerAnimation(state, AnimationState.Dodge, 0.32);
        }
      }
      if (message.jump && runtime.jumpCooldown <= 0 && runtime.y <= 0.001 && runtime.dodgeTimer <= 0) {
        runtime.verticalVelocity = JUMP_INITIAL_VELOCITY;
        runtime.jumpCooldown = JUMP_COOLDOWN_SECONDS;
        const state = this.state.players.get(client.sessionId);
        if (state) {
          const airTime = (2 * JUMP_INITIAL_VELOCITY) / JUMP_GRAVITY;
          this.setPlayerAnimation(state, AnimationState.Jump, airTime);
        }
      }
    });

    this.onMessage(MESSAGE_CAST_SPECIAL, (client, message: CastWeaponSpecialRequest) => {
      this.handleCastSpecial(client, message);
    });

    this.onMessage(MESSAGE_SET_LOADOUT, async (client, payload: { weaponId: string }) => {
      await this.handleEquipItem(client, { itemId: payload.weaponId, targetSlot: ItemSlotType.Weapon });
    });

    this.onMessage(MESSAGE_EQUIP_ITEM, async (client, payload: EquipmentChangeRequest) => {
      await this.handleEquipItem(client, payload);
    });

    this.onMessage(MESSAGE_UNEQUIP_ITEM, async (client, payload: UnequipItemRequest) => {
      await this.handleUnequipItem(client, payload);
    });

    this.onMessage(MESSAGE_DROP_ITEM, async (client, payload: DropItemRequest) => {
      await this.handleDropItem(client, payload);
    });

    this.onMessage(MESSAGE_REQUEST_PROFILE, (client) => {
      const runtime = this.runtimePlayers.get(client.sessionId);
      if (runtime) {
        client.send("profile", runtime.profile);
      }
    });

    this.onMessage(MESSAGE_CHUNK_REQUEST, (client, payload: { cx: number; cz: number }) => {
      void this.handleChunkRequest(client, payload);
    });

    this.onMessage(MESSAGE_CHUNK_RELEASE, (client, payload: { cx: number; cz: number }) => {
      this.handleChunkRelease(client, payload);
    });

    this.setSimulationInterval((deltaMs) => {
      try {
        this.update(deltaMs / 1000);
        markSimulation({
          runId: this.state.runId,
          roomLabel: this.state.roomLabel,
          activePlayers: this.state.players.size,
          activeEnemies: this.state.enemies.size,
          activeLoot: this.state.loot.size,
          deltaMs,
        });
      } catch (error) {
        recordServerError("room.update", error);
        console.error("RunRoom update failed", error);
      }
    }, 50);
  }

  public async onJoin(client: Client, options: { profileId?: string; displayName?: string }): Promise<void> {
    const profileId = options.profileId ?? `guest-${client.sessionId}`;
    const loadedProfile = (await this.profileRepository.loadOrCreate(profileId)) ?? createStarterProfile(profileId);
    const profile = ensureStarterInventory(loadedProfile);
    const spawnPoint = this.findPreferredSpawnPoint(profile);
    if (profile.lastSpawnPointId !== spawnPoint.id) {
      profile.lastSpawnPointId = spawnPoint.id;
    }
    await this.profileRepository.save(profile);
    const loadout = materializeLoadout(profile);
    const state = new PlayerState();
    state.id = client.sessionId;
    state.profileId = profileId;
    state.name = options.displayName || `Seeker ${this.clients.length + 1}`;
    state.color = this.clients.length === 0 ? "#7ec8ff" : "#ffb36d";
    const spawnPosition = this.resolveWorldCollision(spawnPoint.x + this.clients.length * 1.5, spawnPoint.z, PLAYER_COLLIDER_RADIUS);
    state.x = spawnPosition.x;
    state.z = spawnPosition.z;
    state.hp = loadout.combatStats.maxHealth;
    state.maxHp = loadout.combatStats.maxHealth;
    state.charge = 1;
    state.level = profile.level;
    state.moveSpeed = loadout.combatStats.moveSpeed;
    state.weaponName = loadout.equipment.weapon.name;
    state.weaponFamily = loadout.equipment.weapon.family ?? "";
    state.specialName = loadout.equipment.weapon.special?.name ?? "";
    state.animationState = AnimationState.Idle;
    state.animationTimer = 0;
    this.state.players.set(client.sessionId, state);
    this.runtimePlayers.set(client.sessionId, {
      profile,
      input: {
        seq: 0,
        moveX: 0,
        moveZ: 0,
        aimX: 0,
        aimZ: -1,
        dodge: false,
        jump: false,
        interact: false,
      },
      attackTimer: 0,
      specialTimer: 0,
      dodgeTimer: 0,
      jumpCooldown: 0,
      y: 0,
      verticalVelocity: 0,
      shield: 0,
      charge: { current: 1, max: 3 },
    });
    this.ensureChunksAroundPosition(state.x, state.z);
    markRoomSnapshot(this.state.runId, this.state.roomLabel, this.state.players.size, this.state.enemies.size, this.state.loot.size);
    this.pushEvent(`${state.name} enters ${this.state.mapLabel}.`);
  }

  public async onLeave(client: Client): Promise<void> {
    const runtime = this.runtimePlayers.get(client.sessionId);
    this.runtimePlayers.delete(client.sessionId);
    this.chunkSubscriptions.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    markRoomSnapshot(this.state.runId, this.state.roomLabel, this.state.players.size, this.state.enemies.size, this.state.loot.size);
    if (runtime) {
      await this.profileRepository.save(runtime.profile);
    }
  }

  public onDispose(): void {
    markRoomDisposed(this.state.runId);
  }

  private initializeOverworld(): void {
    this.state.enemies.clear();
    this.state.loot.clear();
    this.state.events.splice(0, this.state.events.length);
    this.runtimeEnemies.clear();
    this.runtimeCamps.clear();
    this.runtimePatrols.clear();
    this.pendingLoot.clear();
    this.bossPhaseThresholds.clear();
    this.timedEvents.length = 0;
    for (const camp of this.world.camps) {
      this.spawnCamp(camp);
    }
    for (const patrol of this.world.patrolRoutes) {
      this.spawnPatrol(patrol);
    }
  }

  private spawnCamp(definition: CampDefinition): void {
    const runtime: RuntimeCamp = {
      definition,
      enemyIds: new Set<string>(),
      clearedAt: null,
      respawnAt: null,
      rewardLooted: false,
    };
    this.runtimeCamps.set(definition.id, runtime);
    const count = definition.enemyArchetypes.length;
    definition.enemyArchetypes.forEach((archetypeId, index) => {
      const angle = (Math.PI * 2 * index) / Math.max(1, count);
      const radius = Math.max(1.5, definition.radius * 0.55);
      const x = definition.x + Math.cos(angle) * radius;
      const z = definition.z + Math.sin(angle) * radius;
      const enemyId = this.spawnEnemy(archetypeId, x, z, definition.leashRadius, definition.id, undefined, definition.rewardTier);
      if (enemyId) {
        runtime.enemyIds.add(enemyId);
      }
    });
  }

  private spawnPatrol(definition: PatrolRouteDefinition): void {
    const runtime: RuntimePatrol = {
      definition,
      enemyIds: new Set<string>(),
      currentWaypoint: 0,
    };
    this.runtimePatrols.set(definition.id, runtime);
    definition.enemyArchetypes.forEach((archetypeId, index) => {
      const point = definition.points[index % definition.points.length]!;
      const enemyId = this.spawnEnemy(
        archetypeId,
        point.x + index * 1.1,
        point.z + index * 0.8,
        definition.aggroRadius + 10,
        undefined,
        definition.id,
        "patrol",
      );
      if (enemyId) {
        runtime.enemyIds.add(enemyId);
        const enemyRuntime = this.runtimeEnemies.get(enemyId);
        if (enemyRuntime) {
          enemyRuntime.patrolWaypoint = index % definition.points.length;
        }
      }
    });
  }

  private spawnEnemy(
    archetypeId: string,
    x: number,
    z: number,
    leashRadius: number,
    campId?: string,
    patrolId?: string,
    rewardTier: RuntimeEnemy["rewardTier"] = "normal",
  ): string | null {
    const archetype = this.world.getEnemyArchetype(archetypeId);
    if (!archetype) {
      return null;
    }
    const enemy = new EnemyState();
    enemy.id = `enemy-${archetypeId}-${Math.round(x * 10)}-${Math.round(z * 10)}-${Date.now()}-${Math.round(Math.random() * 999)}`;
    enemy.archetypeId = archetype.id;
    enemy.name = archetype.name;
    enemy.kind = archetype.kind;
    enemy.x = x;
    enemy.z = z;
    enemy.hp = archetype.health;
    enemy.maxHp = archetype.health;
    enemy.scale = archetype.scale;
    enemy.element = archetype.element;
    enemy.intent = patrolId ? "patrol" : "idle";
    enemy.threat = archetype.kind === "boss" ? 0.7 : archetype.kind === "elite" ? 0.45 : 0.2;
    enemy.visualKind = archetype.visualKind ?? "";
    enemy.animationState = patrolId ? AnimationState.Patrol : AnimationState.Idle;
    enemy.animationTimer = 0;
    enemy.attackKind = "none";
    enemy.attackPhase = "idle";
    enemy.attackTimer = 0;
    enemy.attackFacing = 0;
    enemy.attackRange = 0;
    enemy.attackWidth = 0;
    this.state.enemies.set(enemy.id, enemy);
    this.runtimeEnemies.set(enemy.id, {
      archetype,
      attackTimer: 0.4 + Math.random() * 0.4,
      abilityTimer: 1 + Math.random() * 1.5,
      attackPhase: "idle",
      attackPhaseTimer: 0,
      attackFacing: 0,
      attackKind: "none",
      attackRange: 0,
      attackWidth: 0,
      attackDamage: 0,
      attackName: "",
      attackTargetId: undefined,
      attackAnimation: AnimationState.Attack,
      attackRecoverSeconds: 0,
      attackTravelDistance: 0,
      reactionTriggers: [],
      statusType: null,
      statusRemaining: 0,
      statusTickTimer: 0,
      homeX: x,
      homeZ: z,
      leashRadius,
      campId,
      patrolId,
      patrolWaypoint: undefined,
      rewardTier,
      aggroTargetId: undefined,
      dead: false,
    });
    return enemy.id;
  }

  private update(deltaSeconds: number): void {
    const now = Date.now();
    this.expireEvents(now);
    this.updatePlayers(deltaSeconds);
    this.updateEnemies(deltaSeconds);
    this.updateStatuses(deltaSeconds);
    this.respawnCamps(now);
    this.updateWorldState();
  }

  private updatePlayers(deltaSeconds: number): void {
    for (const [playerId, runtime] of this.runtimePlayers.entries()) {
      const state = this.state.players.get(playerId);
      if (!state || !state.alive) {
        continue;
      }
      runtime.attackTimer = Math.max(0, runtime.attackTimer - deltaSeconds);
      runtime.specialTimer = Math.max(0, runtime.specialTimer - deltaSeconds);
      runtime.dodgeTimer = Math.max(0, runtime.dodgeTimer - deltaSeconds);
      runtime.jumpCooldown = Math.max(0, runtime.jumpCooldown - deltaSeconds);
      state.specialCooldown = runtime.specialTimer;
      state.dodgeCooldown = runtime.dodgeTimer;
      state.shield = runtime.shield;
      state.animationTimer = Math.max(0, state.animationTimer - deltaSeconds);
      const airborne = runtime.y > 0.001 || runtime.verticalVelocity > 0;
      if (airborne) {
        runtime.verticalVelocity -= JUMP_GRAVITY * deltaSeconds;
        runtime.y += runtime.verticalVelocity * deltaSeconds;
        if (runtime.y <= 0) {
          runtime.y = 0;
          runtime.verticalVelocity = 0;
        }
      }
      state.y = runtime.y;
      if (state.animationTimer <= 0 && runtime.dodgeTimer <= 0 && !airborne) {
        state.animationState = AnimationState.Idle;
      }
      this.movePlayer(state, runtime, deltaSeconds);
      this.performAutoAttack(playerId, state, runtime);
      this.updatePlayerSpawnProgress(runtime.profile, state);
      if (runtime.input.interact) {
        this.tryPickupNearbyLoot(playerId, state, runtime);
        runtime.input.interact = false;
      }
    }
  }

  private movePlayer(state: PlayerState, runtime: RuntimePlayer, deltaSeconds: number): void {
    const moveLength = Math.hypot(runtime.input.moveX, runtime.input.moveZ);
    const speedMultiplier = runtime.dodgeTimer > 0.35 ? 2.8 : 1;
    if (moveLength > 0.01) {
      const nx = runtime.input.moveX / moveLength;
      const nz = runtime.input.moveZ / moveLength;
      state.x += nx * state.moveSpeed * speedMultiplier * deltaSeconds;
      state.z += nz * state.moveSpeed * speedMultiplier * deltaSeconds;
      const next = this.resolveWorldCollision(state.x, state.z, PLAYER_COLLIDER_RADIUS);
      state.x = next.x;
      state.z = next.z;
      this.ensureChunksAroundPosition(state.x, state.z);
      if (runtime.dodgeTimer <= 0 && state.animationTimer <= 0) {
        state.animationState = AnimationState.Run;
      }
    } else if (state.animationTimer <= 0 && runtime.dodgeTimer <= 0) {
      state.animationState = AnimationState.Idle;
    }
  }

  private performAutoAttack(playerId: string, state: PlayerState, runtime: RuntimePlayer): void {
    const loadout = materializeLoadout(runtime.profile);
    const attack = loadout.equipment.weapon.attackProfile;
    if (!attack || runtime.attackTimer > 0) {
      return;
    }
    const target = runtime.input.targetEnemyId
      ? this.state.enemies.get(runtime.input.targetEnemyId) ?? this.findNearestEnemy(state.x, state.z, attack.range)
      : this.findNearestEnemy(state.x, state.z, attack.range);
    if (!target) {
      return;
    }
    if (Math.hypot(target.x - state.x, target.z - state.z) > attack.range + 0.25) {
      return;
    }
    this.setPlayerAnimation(
      state,
      attack.tags.includes("projectile") || attack.tags.includes("spell") ? AnimationState.AttackRanged : AnimationState.AttackMelee,
      Math.min(0.38, attack.cadenceSeconds * 0.8),
    );
    const hits = 1 + Math.max(0, Math.round(this.sumModifierMagnitude(runtime.profile, "multi_hit", TriggerType.OnHit)));
    for (let hitIndex = 0; hitIndex < hits; hitIndex += 1) {
      this.applyDamageToEnemy(playerId, target.id, attack.baseDamage, `${state.name} uses ${attack.name}.`, runtime.profile);
    }
    const charge = gainSpecialCharge(runtime.charge, attack.chargeGain, loadout.combatStats);
    runtime.charge = charge;
    state.charge = charge.current;
    runtime.attackTimer = attack.cadenceSeconds / loadout.combatStats.attackRate;
    this.triggerOnHitEffects(playerId, target.id, runtime.profile);
  }

  private triggerOnHitEffects(playerId: string, enemyId: string, profile: SaveProfile): void {
    const state = this.state.players.get(playerId);
    const runtimeEnemy = this.runtimeEnemies.get(enemyId);
    const enemyState = this.state.enemies.get(enemyId);
    if (!state || !runtimeEnemy || !enemyState) {
      return;
    }
    const loadout = materializeLoadout(profile);
    const weapon = loadout.equipment.weapon;
    for (const item of Object.values(loadout.equipment)) {
      for (const effect of item.effects) {
        if (effect.trigger !== TriggerType.OnHit) {
          continue;
        }
        if (effect.appliedReactionTags.length > 0) {
          for (const tag of effect.appliedReactionTags) {
            this.applyReactionTag(enemyState, runtimeEnemy, playerId, tag);
          }
        }
        if (effect.key === "spell_on_hit") {
          this.applyDamageToEnemy(playerId, enemyId, effect.magnitude, `${state.name} triggers ${effect.name}.`, profile);
        }
        if (effect.key === "chain_lightning") {
          const chained = this.findNearestEnemy(enemyState.x, enemyState.z, 4.2, enemyId);
          if (chained) {
            this.applyDamageToEnemy(playerId, chained.id, effect.magnitude + weapon.attackProfile!.baseDamage * 0.3, `${state.name} chains ${effect.name}.`, profile);
          }
        }
      }
    }
    if (this.rollCrit(loadout.combatStats.critChance)) {
      const critPulse = this.sumModifierMagnitude(profile, "spell_on_hit", TriggerType.OnCrit);
      if (critPulse > 0) {
        this.applyDamageToEnemy(playerId, enemyId, critPulse, `${state.name} releases a crit pulse.`, profile);
      }
    }
  }

  private handleCastSpecial(client: Client, request: CastWeaponSpecialRequest): void {
    const runtime = this.runtimePlayers.get(client.sessionId);
    const playerState = this.state.players.get(client.sessionId);
    if (!runtime || !playerState || !playerState.alive) {
      return;
    }
    const loadout = materializeLoadout(runtime.profile);
    const special = loadout.equipment.weapon.special;
    if (!special || runtime.specialTimer > 0) {
      return;
    }
    const nextCharge = spendSpecialCharge(runtime.charge, special);
    if (!nextCharge) {
      this.pushEvent(`${playerState.name} needs more charge for ${special.name}.`);
      return;
    }
    const target = request.targetEnemyId
      ? this.state.enemies.get(request.targetEnemyId) ?? this.findNearestEnemy(playerState.x, playerState.z, special.range)
      : this.findEnemyInAim(playerState.x, playerState.z, request.aimX, request.aimZ, special.range);
    if (!target) {
      return;
    }
    runtime.charge = nextCharge;
    playerState.charge = nextCharge.current;
    runtime.specialTimer = special.cooldownSeconds;
    this.setPlayerAnimation(
      playerState,
      special.tags.includes("spell") || special.tags.includes("projectile") ? AnimationState.SpecialCast : AnimationState.SpecialMelee,
      0.62,
    );
    this.executeSpecialAgainstTarget(client.sessionId, playerState, runtime.profile, special, target.id);
    const echoChance = specialEchoChance(runtime.profile);
    if (Math.random() * 100 <= echoChance) {
      this.executeSpecialAgainstTarget(client.sessionId, playerState, runtime.profile, special, target.id, true);
    }
  }

  private executeSpecialAgainstTarget(
    playerId: string,
    playerState: PlayerState,
    profile: SaveProfile,
    special: WeaponSpecialDefinition,
    enemyId: string,
    isEcho = false,
  ): void {
    const runtimeEnemy = this.runtimeEnemies.get(enemyId);
    const enemyState = this.state.enemies.get(enemyId);
    if (!runtimeEnemy || !enemyState) {
      return;
    }
    const reaction = this.resolveReaction(runtimeEnemy, special);
    const baseDamage = isEcho ? special.baseDamage * 0.55 : special.baseDamage;
    this.applyDamageToEnemy(
      playerId,
      enemyId,
      reaction ? baseDamage + reaction.baseMagnitude : baseDamage,
      `${playerState.name} casts ${special.name}${isEcho ? " (echo)" : ""}.`,
      profile,
      reaction?.baseMagnitude,
    );
    for (const appliedTag of special.appliedReactionTags) {
      this.applyReactionTag(enemyState, runtimeEnemy, playerId, appliedTag);
    }
    if (reaction) {
      this.resolveMotherload(playerId, playerState, reaction, enemyId, profile);
    }
    const healBurst = this.sumModifierMagnitude(profile, "heal_burst", TriggerType.OnSpecialCast);
    if ((special.healAmount ?? 0) + healBurst > 0) {
      this.healParty(playerId, (special.healAmount ?? 0) + healBurst, `${special.name} releases a heal burst.`);
    }
  }

  private resolveMotherload(
    playerId: string,
    playerState: PlayerState,
    reaction: (typeof reactions)[number],
    enemyId: string,
    profile: SaveProfile,
  ): void {
    const epicenter = this.state.enemies.get(enemyId);
    if (!epicenter) {
      return;
    }
    this.pushEvent(`${playerState.name} triggers ${reaction.name}.`);
    if (reaction.outcome === "healing_explosion") {
      this.healParty(playerId, reaction.baseMagnitude, `${reaction.name} restores the party.`);
      return;
    }
    for (const enemy of this.findEnemiesInRadius(epicenter.x, epicenter.z, 4)) {
      this.applyDamageToEnemy(playerId, enemy.id, reaction.baseMagnitude, `${reaction.name} erupts.`, profile, reaction.baseMagnitude * 0.5);
      if (reaction.statusApplied) {
        const runtimeEnemy = this.runtimeEnemies.get(enemy.id);
        const enemyState = this.state.enemies.get(enemy.id);
        if (runtimeEnemy && enemyState) {
          runtimeEnemy.statusType = reaction.statusApplied;
          runtimeEnemy.statusRemaining = 4;
          runtimeEnemy.statusTickTimer = 1;
          enemyState.status = reaction.statusApplied;
          enemyState.statusRemaining = 4;
          this.setEnemyAnimation(enemyState, AnimationState.Stagger, 0.36);
        }
      }
    }
  }

  private resolveReaction(runtimeEnemy: RuntimeEnemy, special: WeaponSpecialDefinition) {
    for (const detonatorTag of special.detonatorTags) {
      const trigger = runtimeEnemy.reactionTriggers.find((entry) => entry.tag === detonatorTag && entry.createdAt + 3000 >= Date.now());
      if (!trigger) {
        continue;
      }
      runtimeEnemy.reactionTriggers = runtimeEnemy.reactionTriggers.filter((entry) => entry !== trigger);
      return reactions.find((candidate) => candidate.detonatorTag === detonatorTag && candidate.setupTag === trigger.tag) ?? null;
    }
    return null;
  }

  private applyReactionTag(enemyState: EnemyState, runtimeEnemy: RuntimeEnemy, sourcePlayerId: string, tag: ReactionTag): void {
    const trigger: ReactionTrigger = {
      targetId: enemyState.id,
      sourcePlayerId,
      tag,
      createdAt: Date.now(),
    };
    runtimeEnemy.reactionTriggers = runtimeEnemy.reactionTriggers.filter((entry) => entry.tag !== tag).concat(trigger);
    this.syncReactionTags(enemyState, runtimeEnemy);
  }

  private updateEnemies(deltaSeconds: number): void {
    for (const [enemyId, runtime] of this.runtimeEnemies.entries()) {
      const enemy = this.state.enemies.get(enemyId);
      if (!enemy || runtime.dead) {
        continue;
      }
      runtime.attackTimer = Math.max(0, runtime.attackTimer - deltaSeconds);
      runtime.abilityTimer = Math.max(0, runtime.abilityTimer - deltaSeconds);
      if (runtime.attackPhase !== "idle") {
        runtime.attackPhaseTimer = Math.max(0, runtime.attackPhaseTimer - deltaSeconds);
        enemy.attackTimer = runtime.attackPhaseTimer;
      }
      runtime.reactionTriggers = runtime.reactionTriggers.filter((entry) => entry.createdAt + 3000 >= Date.now());
      enemy.animationTimer = Math.max(0, enemy.animationTimer - deltaSeconds);
      if (enemy.animationTimer <= 0 && enemy.animationState === AnimationState.Stagger) {
        enemy.animationState = runtime.patrolId ? AnimationState.Patrol : AnimationState.Idle;
      }
      this.syncReactionTags(enemy, runtime);
      if (runtime.attackPhase !== "idle") {
        this.updateEnemyAttackState(enemy, runtime);
        this.resolveEnemyCollision(enemy);
        continue;
      }
      const target = this.findTargetForEnemy(enemy, runtime);
      if (!target) {
        if (runtime.patrolId) {
          this.updatePatrolMovement(enemy, runtime, deltaSeconds);
        } else {
          this.returnEnemyHome(enemy, runtime, deltaSeconds);
        }
        this.resolveEnemyCollision(enemy);
        continue;
      }
      runtime.aggroTargetId = target.id;
      const dx = target.x - enemy.x;
      const dz = target.z - enemy.z;
      const distance = Math.hypot(dx, dz);
      const nx = dx / Math.max(distance, 0.001);
      const nz = dz / Math.max(distance, 0.001);
      enemy.intent = "advance";
      enemy.threat = 0.25;
      switch (runtime.archetype.id) {
        case "goblin-scout":
          this.updateGoblinScout(enemy, runtime, target, nx, nz, distance, deltaSeconds);
          break;
        case "goblin-raider":
          this.updateGoblinRaider(enemy, runtime, target, nx, nz, distance, deltaSeconds);
          break;
        case "goblin-shaman":
          this.updateGoblinShaman(enemy, runtime, target, nx, nz, distance, deltaSeconds);
          break;
        case "goblin-elite":
          this.updateGoblinElite(enemy, runtime, target, nx, nz, distance, deltaSeconds);
          break;
        case "goblin-boss":
          this.updateGoblinBoss(enemy, runtime, target, nx, nz, distance, deltaSeconds);
          break;
        default:
          this.returnEnemyHome(enemy, runtime, deltaSeconds);
          break;
      }
      this.resolveEnemyCollision(enemy);
    }
  }

  private startEnemyAttack(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    attack: EnemyAttackDefinition,
  ): void {
    runtime.attackTimer = attack.cooldownSeconds;
    runtime.attackPhase = "windup";
    runtime.attackPhaseTimer = attack.windupSeconds;
    runtime.attackFacing = Math.atan2(target.x - enemy.x, target.z - enemy.z);
    runtime.attackKind = attack.kind;
    runtime.attackRange = attack.range;
    runtime.attackWidth = attack.width;
    runtime.attackDamage = runtime.archetype.damage + attack.damageBonus;
    runtime.attackName = attack.name;
    runtime.attackTargetId = target.id;
    runtime.attackAnimation = attack.animation;
    runtime.attackRecoverSeconds = attack.recoverSeconds;
    runtime.attackTravelDistance = attack.travelDistance ?? 0;
    enemy.intent = attack.kind === "nova" ? "nova" : "attack";
    enemy.threat = attack.kind === "nova" ? 1 : 0.96;
    enemy.attackKind = attack.kind;
    enemy.attackPhase = "windup";
    enemy.attackTimer = attack.windupSeconds;
    enemy.attackFacing = runtime.attackFacing;
    enemy.attackRange = attack.range;
    enemy.attackWidth = attack.width;
    this.setEnemyAnimation(enemy, attack.animation, attack.windupSeconds);
  }

  private updateEnemyAttackState(enemy: EnemyState, runtime: RuntimeEnemy): void {
    enemy.attackPhase = runtime.attackPhase;
    enemy.attackTimer = runtime.attackPhaseTimer;
    enemy.attackFacing = runtime.attackFacing;
    enemy.attackKind = runtime.attackKind;
    enemy.attackRange = runtime.attackRange;
    enemy.attackWidth = runtime.attackWidth;
    enemy.intent = runtime.attackKind === "nova" ? "nova" : "attack";
    enemy.threat = runtime.attackKind === "nova" ? 1 : 0.96;

    if (runtime.attackPhaseTimer > 0) {
      return;
    }

    if (runtime.attackPhase === "windup") {
      this.resolveEnemyAttack(enemy, runtime);
      return;
    }

    this.clearEnemyAttack(enemy, runtime);
  }

  private resolveEnemyAttack(enemy: EnemyState, runtime: RuntimeEnemy): void {
    if (runtime.attackTravelDistance > 0) {
      enemy.x += Math.sin(runtime.attackFacing) * runtime.attackTravelDistance;
      enemy.z += Math.cos(runtime.attackFacing) * runtime.attackTravelDistance;
      this.resolveEnemyCollision(enemy);
    }

    for (const player of this.state.players.values()) {
      if (!player.alive || !this.isPlayerInsideEnemyAttack(player, runtime, enemy)) {
        continue;
      }
      this.damagePlayer(player.id, runtime.attackDamage, runtime.attackName);
    }

    runtime.attackPhase = "recover";
    runtime.attackPhaseTimer = Math.max(0.12, runtime.attackRecoverSeconds);
    enemy.attackPhase = "recover";
    enemy.attackTimer = runtime.attackPhaseTimer;
    this.setEnemyAnimation(enemy, runtime.attackAnimation, runtime.attackPhaseTimer);
  }

  private isPlayerInsideEnemyAttack(player: PlayerState, runtime: RuntimeEnemy, enemy: EnemyState): boolean {
    const playerRuntime = this.runtimePlayers.get(player.id);
    if (playerRuntime && playerRuntime.dodgeTimer >= DODGE_IFRAME_THRESHOLD) {
      return false;
    }

    const dx = player.x - enemy.x;
    const dz = player.z - enemy.z;
    const distance = Math.hypot(dx, dz);
    const forwardX = Math.sin(runtime.attackFacing);
    const forwardZ = Math.cos(runtime.attackFacing);
    const along = dx * forwardX + dz * forwardZ;
    const across = dx * -forwardZ + dz * forwardX;

    switch (runtime.attackKind) {
      case "arc": {
        if (distance > runtime.attackRange + PLAYER_COLLIDER_RADIUS) {
          return false;
        }
        const angle = Math.atan2(dx, dz);
        const delta = Math.abs(normalizeAngle(angle - runtime.attackFacing));
        return delta <= runtime.attackWidth + 0.22;
      }
      case "line":
        return along >= -PLAYER_COLLIDER_RADIUS && along <= runtime.attackRange + PLAYER_COLLIDER_RADIUS && Math.abs(across) <= runtime.attackWidth + PLAYER_COLLIDER_RADIUS;
      case "nova":
        return distance <= runtime.attackRange + PLAYER_COLLIDER_RADIUS;
      default:
        return false;
    }
  }

  private clearEnemyAttack(enemy: EnemyState, runtime: RuntimeEnemy): void {
    runtime.attackPhase = "idle";
    runtime.attackPhaseTimer = 0;
    runtime.attackFacing = 0;
    runtime.attackKind = "none";
    runtime.attackRange = 0;
    runtime.attackWidth = 0;
    runtime.attackDamage = 0;
    runtime.attackName = "";
    runtime.attackTargetId = undefined;
    runtime.attackRecoverSeconds = 0;
    runtime.attackTravelDistance = 0;
    enemy.attackKind = "none";
    enemy.attackPhase = "idle";
    enemy.attackTimer = 0;
    enemy.attackFacing = 0;
    enemy.attackRange = 0;
    enemy.attackWidth = 0;
    if (enemy.animationTimer <= 0 && enemy.animationState !== AnimationState.Stagger) {
      enemy.animationState = runtime.patrolId ? AnimationState.Patrol : AnimationState.Idle;
    }
  }

  private updateStatuses(deltaSeconds: number): void {
    for (const [enemyId, runtime] of this.runtimeEnemies.entries()) {
      const enemy = this.state.enemies.get(enemyId);
      if (!enemy || !runtime.statusType || runtime.dead) {
        continue;
      }
      runtime.statusRemaining = Math.max(0, runtime.statusRemaining - deltaSeconds);
      runtime.statusTickTimer = Math.max(0, runtime.statusTickTimer - deltaSeconds);
      enemy.statusRemaining = runtime.statusRemaining;
      if (runtime.statusTickTimer <= 0 && runtime.statusRemaining > 0) {
        runtime.statusTickTimer = 1;
        this.applyRawEnemyDamage(enemyId, 6, `${runtime.statusType} ticks.`);
      }
      if (runtime.statusRemaining <= 0) {
        runtime.statusType = null;
        enemy.status = "";
        enemy.statusRemaining = 0;
      }
    }
  }

  private findTargetForEnemy(enemy: EnemyState, runtime: RuntimeEnemy): PlayerState | null {
    const livingPlayers = [...this.state.players.values()].filter((player) => player.alive);
    let nearest: PlayerState | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const player of livingPlayers) {
      const distanceToPlayer = Math.hypot(player.x - enemy.x, player.z - enemy.z);
      const distanceFromHome = Math.hypot(player.x - runtime.homeX, player.z - runtime.homeZ);
      if (distanceToPlayer < bestDistance && distanceFromHome <= runtime.leashRadius + 6) {
        bestDistance = distanceToPlayer;
        nearest = player;
      }
    }
    return nearest;
  }

  private resolveEnemyCollision(enemy: EnemyState): void {
    const next = this.resolveWorldCollision(enemy.x, enemy.z, Math.max(0.52, enemy.scale * 0.58));
    enemy.x = next.x;
    enemy.z = next.z;
  }

  private resolveWorldCollision(x: number, z: number, radius: number): { x: number; z: number } {
    const bounds = this.world.bounds;
    const next = {
      x: clamp(x, bounds.minX + radius, bounds.maxX - radius),
      z: clamp(z, bounds.minZ + radius, bounds.maxZ - radius),
    };

    for (let iteration = 0; iteration < 4; iteration += 1) {
      let adjusted = false;
      for (const obstacle of this.world.getObstaclesInBox(next.x - radius, next.x + radius, next.z - radius, next.z + radius)) {
        const halfWidth = obstacle.width / 2;
        const halfDepth = obstacle.depth / 2;
        const nearestX = clamp(next.x, obstacle.x - halfWidth, obstacle.x + halfWidth);
        const nearestZ = clamp(next.z, obstacle.z - halfDepth, obstacle.z + halfDepth);
        const dx = next.x - nearestX;
        const dz = next.z - nearestZ;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= radius * radius) {
          continue;
        }

        adjusted = true;
        if (distanceSquared > 0.00001) {
          const distance = Math.sqrt(distanceSquared);
          const push = radius - distance + 0.01;
          next.x += (dx / distance) * push;
          next.z += (dz / distance) * push;
        } else {
          const leftGap = Math.abs(next.x - (obstacle.x - halfWidth));
          const rightGap = Math.abs(obstacle.x + halfWidth - next.x);
          const northGap = Math.abs(next.z - (obstacle.z - halfDepth));
          const southGap = Math.abs(obstacle.z + halfDepth - next.z);
          const smallestGap = Math.min(leftGap, rightGap, northGap, southGap);
          if (smallestGap === leftGap) {
            next.x = obstacle.x - halfWidth - radius - 0.01;
          } else if (smallestGap === rightGap) {
            next.x = obstacle.x + halfWidth + radius + 0.01;
          } else if (smallestGap === northGap) {
            next.z = obstacle.z - halfDepth - radius - 0.01;
          } else {
            next.z = obstacle.z + halfDepth + radius + 0.01;
          }
        }

        next.x = clamp(next.x, bounds.minX + radius, bounds.maxX - radius);
        next.z = clamp(next.z, bounds.minZ + radius, bounds.maxZ - radius);
      }
      if (!adjusted) {
        break;
      }
    }

    return next;
  }

  private returnEnemyHome(enemy: EnemyState, runtime: RuntimeEnemy, deltaSeconds: number): void {
    const dx = runtime.homeX - enemy.x;
    const dz = runtime.homeZ - enemy.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= 0.2) {
      enemy.intent = runtime.patrolId ? "patrol" : "idle";
      enemy.animationState = runtime.patrolId ? AnimationState.Patrol : AnimationState.Idle;
      return;
    }
    enemy.intent = runtime.patrolId ? "patrol" : "return";
    enemy.threat = 0.18;
    enemy.x += (dx / distance) * runtime.archetype.speed * 0.85 * deltaSeconds;
    enemy.z += (dz / distance) * runtime.archetype.speed * 0.85 * deltaSeconds;
    enemy.animationState = runtime.patrolId ? AnimationState.Patrol : AnimationState.Run;
  }

  private updatePatrolMovement(enemy: EnemyState, runtime: RuntimeEnemy, deltaSeconds: number): void {
    const patrol = runtime.patrolId ? this.runtimePatrols.get(runtime.patrolId) : null;
    if (!patrol) {
      this.returnEnemyHome(enemy, runtime, deltaSeconds);
      return;
    }
    const waypointIndex = runtime.patrolWaypoint ?? 0;
    const target = patrol.definition.points[waypointIndex]!;
    const dx = target.x - enemy.x;
    const dz = target.z - enemy.z;
    const distance = Math.hypot(dx, dz);
    enemy.intent = "patrol";
    enemy.threat = 0.15;
    enemy.animationState = AnimationState.Patrol;
    if (distance <= 1) {
      runtime.patrolWaypoint = (waypointIndex + 1) % patrol.definition.points.length;
      return;
    }
    enemy.x += (dx / distance) * runtime.archetype.speed * 0.75 * deltaSeconds;
    enemy.z += (dz / distance) * runtime.archetype.speed * 0.75 * deltaSeconds;
    runtime.homeX = target.x;
    runtime.homeZ = target.z;
  }

  private updateGoblinScout(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    nx: number,
    nz: number,
    distance: number,
    deltaSeconds: number,
  ): void {
    if (distance < 5) {
      enemy.intent = "kite";
      enemy.threat = 0.5;
      enemy.x -= nx * 2.2 * deltaSeconds;
      enemy.z -= nz * 2.2 * deltaSeconds;
    } else if (distance > 8) {
      enemy.intent = "advance";
      enemy.threat = 0.25;
      enemy.x += nx * runtime.archetype.speed * deltaSeconds;
      enemy.z += nz * runtime.archetype.speed * deltaSeconds;
    } else {
      enemy.intent = "throw";
      enemy.threat = Math.max(0.55, 1 - runtime.attackTimer / 1.4);
      enemy.x += -nz * 0.9 * deltaSeconds;
      enemy.z += nx * 0.9 * deltaSeconds;
    }
    enemy.animationState = enemy.intent === "throw" ? AnimationState.Throw : AnimationState.AlertRun;
    if (runtime.attackTimer <= 0 && distance <= 8.5) {
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.scoutBolt);
    }
  }

  private updateGoblinRaider(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    nx: number,
    nz: number,
    distance: number,
    deltaSeconds: number,
  ): void {
    if (distance > runtime.archetype.range) {
      enemy.intent = "rush";
      enemy.threat = Math.max(0.4, 1 - distance / 12);
      enemy.x += nx * runtime.archetype.speed * 1.05 * deltaSeconds;
      enemy.z += nz * runtime.archetype.speed * 1.05 * deltaSeconds;
      enemy.animationState = AnimationState.AlertRun;
    } else if (runtime.attackTimer <= 0) {
      enemy.intent = "attack";
      enemy.threat = 0.92;
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.raiderSlash);
    }
  }

  private updateGoblinShaman(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    nx: number,
    nz: number,
    distance: number,
    deltaSeconds: number,
  ): void {
    if (distance < 6) {
      enemy.intent = "retreat";
      enemy.threat = 0.55;
      enemy.x -= nx * 1.8 * deltaSeconds;
      enemy.z -= nz * 1.8 * deltaSeconds;
      enemy.animationState = AnimationState.AlertRun;
    } else if (distance > 11) {
      enemy.intent = "advance";
      enemy.threat = 0.25;
      enemy.x += nx * runtime.archetype.speed * 0.8 * deltaSeconds;
      enemy.z += nz * runtime.archetype.speed * 0.8 * deltaSeconds;
      enemy.animationState = AnimationState.AlertRun;
    } else if (runtime.attackTimer <= 0) {
      enemy.intent = "throw";
      enemy.threat = 1;
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.shamanHex);
    }
  }

  private updateGoblinElite(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    nx: number,
    nz: number,
    distance: number,
    deltaSeconds: number,
  ): void {
    if (runtime.abilityTimer <= 0 && distance > 3 && distance < 9) {
      enemy.intent = "pounce";
      enemy.threat = 1;
      runtime.abilityTimer = 3.2;
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.bruteSlam);
      return;
    }
    if (distance > runtime.archetype.range) {
      enemy.intent = "rush";
      enemy.threat = Math.max(0.45, 1 - distance / 10);
      enemy.x += nx * runtime.archetype.speed * deltaSeconds;
      enemy.z += nz * runtime.archetype.speed * deltaSeconds;
      enemy.animationState = AnimationState.AlertRun;
    } else if (runtime.attackTimer <= 0) {
      enemy.intent = "attack";
      enemy.threat = 0.96;
      runtime.abilityTimer = Math.max(runtime.abilityTimer, 0.8);
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.bruteCleave);
    }
  }

  private updateGoblinBoss(
    enemy: EnemyState,
    runtime: RuntimeEnemy,
    target: PlayerState,
    nx: number,
    nz: number,
    distance: number,
    deltaSeconds: number,
  ): void {
    this.updateBossPhase(enemy);
    if (distance > 3) {
      enemy.intent = "stalk";
      enemy.threat = 0.72;
      enemy.x += nx * runtime.archetype.speed * 0.82 * deltaSeconds;
      enemy.z += nz * runtime.archetype.speed * 0.82 * deltaSeconds;
      enemy.animationState = AnimationState.AlertRun;
    }
    if (runtime.abilityTimer <= 0) {
      enemy.intent = "nova";
      enemy.threat = 1;
      runtime.abilityTimer = this.state.bossPhase >= 3 ? 4.4 : 5.8;
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.warlordCry);
      this.pushEvent("Goblin Warlord draws in a crushing war cry.");
      return;
    }
    if (runtime.attackTimer <= 0 && distance <= 3) {
      enemy.intent = "attack";
      enemy.threat = 0.97;
      this.startEnemyAttack(enemy, runtime, target, ENEMY_ATTACKS.warlordCleave);
    }
  }

  private updateBossPhase(enemy: EnemyState): void {
    if (enemy.archetypeId !== "goblin-boss") {
      return;
    }
    const hpRatio = enemy.hp / Math.max(1, enemy.maxHp);
    if (hpRatio <= 0.7 && !this.bossPhaseThresholds.has(2)) {
      this.bossPhaseThresholds.add(2);
      this.state.bossPhase = 2;
      this.state.objective = "Phase 2: survive the goblin reinforcements.";
      this.spawnBossAdds(["goblin-scout", "goblin-raider"]);
      this.pushEvent("Goblin Warlord enters Phase 2.");
    }
    if (hpRatio <= 0.35 && !this.bossPhaseThresholds.has(3)) {
      this.bossPhaseThresholds.add(3);
      this.state.bossPhase = 3;
      this.state.objective = "Phase 3: finish the Warlord.";
      this.spawnBossAdds(["goblin-elite"]);
      this.pushEvent("Goblin Warlord enters Phase 3.");
    }
  }

  private spawnBossAdds(archetypeIds: string[]): void {
    const bossCamp = this.world.getCamp("boss-seed-rise");
    if (!bossCamp) {
      return;
    }
    const addSpawnPoints = [
      { x: 68, z: -72 },
      { x: 78, z: -72 },
      { x: 73, z: -61 },
      { x: 68, z: -61 },
      { x: 78, z: -61 },
    ];
    archetypeIds.forEach((archetypeId, index) => {
      const anchor = addSpawnPoints[index % addSpawnPoints.length] ?? { x: bossCamp.x, z: bossCamp.z - 6 };
      const next = this.resolveWorldCollision(anchor.x, anchor.z, 0.58);
      this.spawnEnemy(archetypeId, next.x, next.z, bossCamp.leashRadius, bossCamp.id, undefined, "add");
    });
  }

  private damagePlayer(playerId: string, amount: number, sourceName: string): void {
    const state = this.state.players.get(playerId);
    const runtime = this.runtimePlayers.get(playerId);
    if (!state || !runtime || !state.alive) {
      return;
    }
    const absorbed = Math.min(runtime.shield, amount);
    runtime.shield -= absorbed;
    const actual = amount - absorbed;
    if (actual <= 0) {
      return;
    }
    state.hp = Math.max(0, state.hp - actual);
    this.setPlayerAnimation(state, AnimationState.Hurt, 0.24);
    if (state.hp <= 0) {
      state.alive = false;
      state.animationState = AnimationState.Hurt;
      this.pushEvent(`${state.name} falls to ${sourceName}.`);
      const spawn = this.world.getDefaultSafeSpawnPoint();
      const spawnPosition = this.resolveWorldCollision(spawn.x, spawn.z, PLAYER_COLLIDER_RADIUS);
      state.hp = Math.round(state.maxHp * 0.5);
      state.alive = true;
      state.x = spawnPosition.x;
      state.z = spawnPosition.z;
      this.pushEvent(`${state.name} withdraws to ${spawn.label}.`);
    }
  }

  private healParty(sourcePlayerId: string, amount: number, reason: string): void {
    for (const state of this.state.players.values()) {
      if (!state.alive) {
        continue;
      }
      state.hp = Math.min(state.maxHp, state.hp + amount);
    }
    this.pushEvent(reason);
  }

  private applyDamageToEnemy(
    playerId: string,
    enemyId: string,
    rawBaseDamage: number,
    logText: string,
    profile: SaveProfile,
    reactionBonus?: number,
  ): void {
    const enemy = this.state.enemies.get(enemyId);
    const runtimeEnemy = this.runtimeEnemies.get(enemyId);
    if (!enemy || !runtimeEnemy) {
      return;
    }
    const loadout = materializeLoadout(profile);
    const modifiers = gatherAllModifiers(profile);
    const attack = loadout.equipment.weapon.attackProfile ?? loadout.equipment.weapon.special!;
    const damage = calculateDamage({
      sourceStats: loadout.combatStats,
      attack: { ...attack, baseDamage: rawBaseDamage },
      modifiers,
      targetArmor: runtimeEnemy.rewardTier === "boss" ? 12 : runtimeEnemy.rewardTier === "elite" ? 7 : 4,
      ...(reactionBonus !== undefined ? { reactionBonus } : {}),
    });
    this.applyRawEnemyDamage(enemyId, damage, logText, playerId, profile);
  }

  private applyRawEnemyDamage(enemyId: string, damage: number, logText: string, playerId?: string, profile?: SaveProfile): void {
    const enemy = this.state.enemies.get(enemyId);
    const runtimeEnemy = this.runtimeEnemies.get(enemyId);
    if (!enemy || !runtimeEnemy || runtimeEnemy.dead) {
      return;
    }
    enemy.hp = Math.max(0, Number((enemy.hp - damage).toFixed(2)));
    this.pushEvent(logText);
    if (runtimeEnemy.attackPhase !== "idle") {
      this.clearEnemyAttack(enemy, runtimeEnemy);
    }
    this.setEnemyAnimation(enemy, AnimationState.Stagger, 0.24);
    if (enemy.hp > 0) {
      return;
    }
    runtimeEnemy.dead = true;
    enemy.animationState = AnimationState.Death;
    enemy.animationTimer = 0.8;
    this.finalizeEnemyDeath(enemyId, playerId, profile);
  }

  private finalizeEnemyDeath(enemyId: string, playerId?: string, profile?: SaveProfile): void {
    const enemy = this.state.enemies.get(enemyId);
    const runtimeEnemy = this.runtimeEnemies.get(enemyId);
    if (!enemy || !runtimeEnemy) {
      return;
    }
    this.state.enemies.delete(enemyId);
    this.runtimeEnemies.delete(enemyId);
    if (runtimeEnemy.campId) {
      const camp = this.runtimeCamps.get(runtimeEnemy.campId);
      if (camp) {
        camp.enemyIds.delete(enemyId);
        if (camp.enemyIds.size === 0) {
          camp.clearedAt = Date.now();
          camp.respawnAt = camp.definition.rewardTier === "boss" ? null : Date.now() + camp.definition.respawnSeconds * 1000;
          this.pushEvent(`${camp.definition.rewardTier === "boss" ? "Boss" : "Camp"} at ${this.describeCamp(camp.definition)} is cleared.`);
          if (!camp.rewardLooted) {
            camp.rewardLooted = true;
            this.spawnCampReward(camp.definition);
          }
        }
      }
    }
    if (runtimeEnemy.patrolId) {
      const patrol = this.runtimePatrols.get(runtimeEnemy.patrolId);
      patrol?.enemyIds.delete(enemyId);
      if (Math.random() <= 0.25) {
        this.spawnLootAt(enemy.x, enemy.z, this.rollDrop("patrol"), "patrol");
      }
    }
    if (runtimeEnemy.rewardTier === "add") {
      this.spawnLootAt(enemy.x, enemy.z, this.rollDrop("world"), "world");
    }
    if (playerId && profile) {
      profile.xp += runtimeEnemy.rewardTier === "boss" ? 60 : runtimeEnemy.rewardTier === "elite" ? 24 : 12;
      if (profile.xp >= profile.level * 50) {
        profile.level += 1;
        profile.allocatedStats[StatType.Strength] += 1;
        profile.allocatedStats[StatType.Intelligence] += 1;
        profile.allocatedStats[StatType.Dexterity] += 1;
        profile.xp = 0;
      }
      void this.profileRepository.save(profile);
      this.refreshPlayerSnapshot(playerId);
    }
  }

  private spawnCampReward(camp: CampDefinition): void {
    const item = this.rollDrop(camp.rewardTier);
    this.spawnLootAt(camp.x + 0.5, camp.z + 0.5, item, camp.rewardTier === "boss" ? "boss" : "camp");
  }

  private rollDrop(tier: "normal" | "elite" | "boss" | "patrol" | "world"): GeneratedItemInstance {
    const rng = new SeededRng(this.sessionSeed ^ hashStringSeed(`${tier}-${Date.now()}-${Math.random()}`));
    if (tier === "boss") {
      return generateWeapon(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([WeaponFamily.Sword, WeaponFamily.Axe, WeaponFamily.Staff, WeaponFamily.Dagger]));
    }
    if (tier === "elite") {
      return rng.chance(0.55)
        ? generateWeapon(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([WeaponFamily.Sword, WeaponFamily.Axe, WeaponFamily.Dagger, WeaponFamily.Staff]))
        : generateGear(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([
            ItemSlotType.Helm,
            ItemSlotType.Chest,
            ItemSlotType.Boots,
            ItemSlotType.RingA,
            ItemSlotType.RingB,
            ItemSlotType.Amulet,
          ]));
    }
    if (tier === "patrol") {
      return generateGear(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([ItemSlotType.RingA, ItemSlotType.RingB, ItemSlotType.Boots]));
    }
    return rng.chance(0.4)
      ? generateWeapon(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([WeaponFamily.Sword, WeaponFamily.Dagger, WeaponFamily.Wand, WeaponFamily.Fist]))
      : generateGear(this.sessionSeed ^ rng.int(1000, 999999), rng.pick([
          ItemSlotType.Helm,
          ItemSlotType.Chest,
          ItemSlotType.Boots,
          ItemSlotType.RingA,
          ItemSlotType.RingB,
          ItemSlotType.Amulet,
        ]));
  }

  private spawnLootAt(x: number, z: number, item: GeneratedItemInstance, sourceType: LootState["sourceType"]): void {
    const loot = new LootState();
    loot.id = `${item.id}-${Math.round(x * 10)}-${Math.round(z * 10)}-${Date.now()}`;
    loot.itemName = item.name;
    loot.slot = item.slot;
    loot.rarity = item.rarity;
    loot.sourceType = sourceType;
    loot.pickupRadius = PICKUP_RADIUS;
    loot.x = x;
    loot.z = z;
    this.state.loot.set(loot.id, loot);
    this.pendingLoot.set(loot.id, item);
  }

  private respawnCamps(now: number): void {
    for (const camp of this.runtimeCamps.values()) {
      if (camp.definition.rewardTier === "boss" || camp.respawnAt === null || camp.respawnAt > now || camp.enemyIds.size > 0) {
        continue;
      }
      const playerNearby = [...this.state.players.values()].some(
        (player) => player.alive && Math.hypot(player.x - camp.definition.x, player.z - camp.definition.z) <= camp.definition.leashRadius + 8,
      );
      if (playerNearby) {
        continue;
      }
      camp.clearedAt = null;
      camp.respawnAt = null;
      camp.rewardLooted = false;
      camp.definition.enemyArchetypes.forEach((archetypeId, index) => {
        const angle = (Math.PI * 2 * index) / Math.max(1, camp.definition.enemyArchetypes.length);
        const x = camp.definition.x + Math.cos(angle) * Math.max(1.5, camp.definition.radius * 0.55);
        const z = camp.definition.z + Math.sin(angle) * Math.max(1.5, camp.definition.radius * 0.55);
        const enemyId = this.spawnEnemy(archetypeId, x, z, camp.definition.leashRadius, camp.definition.id, undefined, camp.definition.rewardTier);
        if (enemyId) {
          camp.enemyIds.add(enemyId);
        }
      });
      this.pushEvent(`${this.describeCamp(camp.definition)} repopulates.`);
    }
  }

  private async handleEquipItem(client: Client, payload: EquipmentChangeRequest): Promise<void> {
    const runtime = this.runtimePlayers.get(client.sessionId);
    if (!runtime) {
      return;
    }
    const item = runtime.profile.inventory.find((entry) => entry.id === payload.itemId);
    if (!item || item.slot !== payload.targetSlot) {
      return;
    }
    runtime.profile.equipped[payload.targetSlot] = item.id;
    await this.profileRepository.save(runtime.profile);
    this.refreshPlayerSnapshot(client.sessionId);
    client.send("profile", runtime.profile);
  }

  private async handleUnequipItem(client: Client, payload: UnequipItemRequest): Promise<void> {
    const runtime = this.runtimePlayers.get(client.sessionId);
    if (!runtime) {
      return;
    }
    if (this.countBackpackItems(runtime.profile) >= BACKPACK_CAPACITY) {
      this.pushEvent("Backpack full. Unequip rejected.");
      return;
    }
    const currentId = runtime.profile.equipped[payload.slot];
    const fallback = runtime.profile.inventory.find((entry) => entry.slot === payload.slot && entry.id !== currentId);
    if (!fallback) {
      return;
    }
    runtime.profile.equipped[payload.slot] = fallback.id;
    await this.profileRepository.save(runtime.profile);
    this.refreshPlayerSnapshot(client.sessionId);
    client.send("profile", runtime.profile);
  }

  private async handleDropItem(client: Client, payload: DropItemRequest): Promise<void> {
    const runtime = this.runtimePlayers.get(client.sessionId);
    const playerState = this.state.players.get(client.sessionId);
    if (!runtime || !playerState) {
      return;
    }
    const equippedIds = new Set(Object.values(runtime.profile.equipped));
    if (equippedIds.has(payload.itemId)) {
      this.pushEvent("Equipped items must stay worn. Unequip or swap before dropping.");
      return;
    }
    const itemIndex = runtime.profile.inventory.findIndex((entry) => entry.id === payload.itemId);
    if (itemIndex < 0) {
      return;
    }
    const [item] = runtime.profile.inventory.splice(itemIndex, 1);
    if (!item) {
      return;
    }
    this.spawnLootAt(playerState.x + 0.8, playerState.z + 0.45, item, "drop");
    await this.profileRepository.save(runtime.profile);
    client.send("profile", runtime.profile);
    this.pushEvent(`${playerState.name} drops ${item.name}.`);
  }

  private refreshPlayerSnapshot(playerId: string): void {
    const runtime = this.runtimePlayers.get(playerId);
    const state = this.state.players.get(playerId);
    if (!runtime || !state) {
      return;
    }
    const loadout = materializeLoadout(runtime.profile);
    state.maxHp = loadout.combatStats.maxHealth;
    state.hp = Math.min(state.maxHp, state.hp);
    state.level = runtime.profile.level;
    state.weaponName = loadout.equipment.weapon.name;
    state.weaponFamily = loadout.equipment.weapon.family ?? "";
    state.specialName = loadout.equipment.weapon.special?.name ?? "";
    state.moveSpeed = loadout.combatStats.moveSpeed;
  }

  private updateWorldState(): void {
    const referencePlayer = [...this.state.players.values()].find((player) => player.alive) ?? [...this.state.players.values()][0];
    if (referencePlayer) {
      const region = this.world.getRegionAt(referencePlayer.x, referencePlayer.z);
      this.state.areaName = region?.name ?? "Wilderness";
      this.state.roomLabel = this.state.areaName;
      this.state.threatBand = region ? this.threatBandFor(region.threat) : "Low";
    }
    const activeEnemies = this.state.enemies.size;
    const nearbyThreat = referencePlayer
      ? [...this.state.enemies.values()]
          .filter((enemy) => Math.hypot(enemy.x - referencePlayer.x, enemy.z - referencePlayer.z) <= 18)
          .reduce((sum, enemy) => sum + enemy.threat, 0)
      : 0;
    const regionThreat = referencePlayer ? this.world.getRegionAt(referencePlayer.x, referencePlayer.z)?.threat ?? 0.1 : 0.1;
    this.state.encounterIntensity = Math.min(1, 0.18 + regionThreat * 0.45 + Math.min(0.4, nearbyThreat * 0.08));
    if (this.state.enemies.size === 0) {
      this.state.objective = "Explore the overworld.";
    } else if (this.runtimeCamps.get("boss-seed-rise")?.enemyIds.size) {
      const bossEnemyId = [...(this.runtimeCamps.get("boss-seed-rise")?.enemyIds ?? [])][0];
      if (bossEnemyId && this.state.enemies.has(bossEnemyId)) {
        this.state.objective =
          this.state.bossPhase > 1
            ? `Goblin Warlord Phase ${this.state.bossPhase}`
            : this.state.areaName === "Seed Rise Citadel"
              ? "Breach the citadel and confront the Goblin Warlord."
              : "Reach Seed Rise and confront the Goblin Warlord.";
      } else if (this.state.areaName === "Seed Rise") {
        this.state.objective = "Finish clearing Seed Rise.";
      }
    }
    if (this.state.loot.size > 0 && referencePlayer && [...this.state.loot.values()].some((loot) => Math.hypot(loot.x - referencePlayer.x, loot.z - referencePlayer.z) <= PICKUP_RADIUS + 1)) {
      this.state.objective = "Claim the dropped loot.";
    }
    if (activeEnemies > 0 && this.state.areaName === "Refuge Edge") {
      this.state.objective = "Push into the causeway and break the outer goblin camps.";
    }
  }

  private updatePlayerSpawnProgress(profile: SaveProfile, state: PlayerState): void {
    const safeSpawn = this.world.findSafeSpawnPointNear(state.x, state.z, 8);
    if (!safeSpawn || profile.lastSpawnPointId === safeSpawn.id) {
      return;
    }
    profile.lastSpawnPointId = safeSpawn.id;
    void this.profileRepository.save(profile);
  }

  private findPreferredSpawnPoint(profile: SaveProfile) {
    const savedSpawn = profile.lastSpawnPointId ? this.world.getSpawnPoint(profile.lastSpawnPointId) : undefined;
    if (savedSpawn?.safe) {
      return savedSpawn;
    }
    return this.world.getDefaultSafeSpawnPoint();
  }

  private tryPickupNearbyLoot(playerId: string, playerState: PlayerState, runtime: RuntimePlayer): void {
    const loot = this.findNearestLoot(playerState.x, playerState.z, PICKUP_RADIUS);
    if (!loot) {
      return;
    }
    if (this.countBackpackItems(runtime.profile) >= BACKPACK_CAPACITY) {
      this.pushEvent("Backpack full. Clear space before picking up more loot.");
      return;
    }
    const item = this.pendingLoot.get(loot.id);
    if (!item) {
      this.state.loot.delete(loot.id);
      return;
    }
    runtime.profile.inventory.push(item);
    this.pendingLoot.delete(loot.id);
    this.state.loot.delete(loot.id);
    this.refreshPlayerSnapshot(playerId);
    const state = this.state.players.get(playerId);
    if (state) {
      this.setPlayerAnimation(state, AnimationState.Pickup, 0.26);
    }
    this.pushEvent(`${playerState.name} claims ${item.name}.`);
    void this.profileRepository.save(runtime.profile);
    const client = this.clients.find((entry) => entry.sessionId === playerId);
    client?.send("profile", runtime.profile);
  }

  private countBackpackItems(profile: SaveProfile): number {
    const equippedIds = new Set(Object.values(profile.equipped));
    return profile.inventory.filter((item) => !equippedIds.has(item.id)).length;
  }

  private findNearestLoot(x: number, z: number, range: number): LootState | null {
    let nearest: LootState | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const loot of this.state.loot.values()) {
      const distance = Math.hypot(loot.x - x, loot.z - z);
      if (distance <= range && distance < bestDistance) {
        bestDistance = distance;
        nearest = loot;
      }
    }
    return nearest;
  }

  private findNearestEnemy(x: number, z: number, range: number, excludedId?: string): EnemyState | null {
    let nearest: EnemyState | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const enemy of this.state.enemies.values()) {
      if (excludedId && enemy.id === excludedId) {
        continue;
      }
      const distance = Math.hypot(enemy.x - x, enemy.z - z);
      if (distance <= range && distance < bestDistance) {
        bestDistance = distance;
        nearest = enemy;
      }
    }
    return nearest;
  }

  private findEnemyInAim(x: number, z: number, aimX: number, aimZ: number, range: number): EnemyState | null {
    const aimLength = Math.hypot(aimX, aimZ) || 1;
    const nx = aimX / aimLength;
    const nz = aimZ / aimLength;
    let bestEnemy: EnemyState | null = null;
    let bestScore = -1;
    for (const enemy of this.state.enemies.values()) {
      const dx = enemy.x - x;
      const dz = enemy.z - z;
      const distance = Math.hypot(dx, dz);
      if (distance > range) {
        continue;
      }
      const score = (dx / Math.max(distance, 0.001)) * nx + (dz / Math.max(distance, 0.001)) * nz;
      if (score > bestScore) {
        bestScore = score;
        bestEnemy = enemy;
      }
    }
    return bestEnemy;
  }

  private findEnemiesInRadius(x: number, z: number, radius: number): EnemyState[] {
    return [...this.state.enemies.values()].filter((enemy) => Math.hypot(enemy.x - x, enemy.z - z) <= radius);
  }

  private threatBandFor(threat: number): string {
    if (threat < 0.25) {
      return "Low";
    }
    if (threat < 0.55) {
      return "Medium";
    }
    if (threat < 0.8) {
      return "High";
    }
    return "Extreme";
  }

  private describeCamp(camp: CampDefinition): string {
    const region = this.world.getRegionAt(camp.x, camp.z);
    return region ? `${region.name} camp` : "goblin camp";
  }

  private ensureChunksAroundPosition(x: number, z: number): void {
    const { cx, cz } = chunkCoordsForPosition(x, z);
    for (let offsetZ = -1; offsetZ <= 1; offsetZ += 1) {
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        this.ensureChunk(cx + offsetX, cz + offsetZ);
      }
    }
  }

  private ensureChunk(cx: number, cz: number): void {
    const chunkId = `${cx}:${cz}`;
    if (this.warmedChunkIds.has(chunkId) || this.pendingChunkIds.has(chunkId)) {
      return;
    }

    this.pendingChunkIds.add(chunkId);
    void this.worldPersistence
      .ensureChunk(this.world, cx, cz)
      .then(() => {
        this.warmedChunkIds.add(chunkId);
      })
      .catch((error) => {
        recordServerError(`world.chunk.${chunkId}`, error);
      })
      .finally(() => {
        this.pendingChunkIds.delete(chunkId);
      });
  }

  private async handleChunkRequest(client: Client, payload: { cx: number; cz: number }): Promise<void> {
    const subscriptionSet = this.chunkSubscriptions.get(client.sessionId) ?? new Set<string>();
    this.chunkSubscriptions.set(client.sessionId, subscriptionSet);
    subscriptionSet.add(`${payload.cx}:${payload.cz}`);

    const chunk = await this.worldPersistence.ensureChunk(this.world, payload.cx, payload.cz);
    client.send(MESSAGE_CHUNK_DATA, {
      cx: payload.cx,
      cz: payload.cz,
      payload: this.serializeChunk(chunk),
    });
  }

  private handleChunkRelease(client: Client, payload: { cx: number; cz: number }): void {
    this.chunkSubscriptions.get(client.sessionId)?.delete(`${payload.cx}:${payload.cz}`);
  }

  private serializeChunk(chunk: ChunkData) {
    return {
      ...chunk,
      heightGrid: Array.from(chunk.heightGrid),
      biomeGrid: Array.from(chunk.biomeGrid),
    };
  }

  private setPlayerAnimation(state: PlayerState, animation: AnimationState, duration: number): void {
    state.animationState = animation;
    state.animationTimer = duration;
  }

  private setEnemyAnimation(state: EnemyState, animation: AnimationState, duration: number): void {
    state.animationState = animation;
    state.animationTimer = duration;
  }

  private syncReactionTags(enemyState: EnemyState, runtimeEnemy: RuntimeEnemy): void {
    enemyState.reactionTags.splice(0, enemyState.reactionTags.length);
    for (const entry of runtimeEnemy.reactionTriggers) {
      enemyState.reactionTags.push(entry.tag);
    }
  }

  private findShieldPulse(profile: SaveProfile): number {
    return this.sumModifierMagnitude(profile, "shield_pulse", TriggerType.OnDodge);
  }

  private sumModifierMagnitude(profile: SaveProfile, key: string, trigger: TriggerType): number {
    return gatherAllModifiers(profile)
      .filter((modifier) => modifier.key === key && modifier.trigger === trigger)
      .reduce((sum, modifier) => sum + modifier.magnitude, 0);
  }

  private pushEvent(text: string): void {
    this.timedEvents.push({
      text,
      expiresAt: Date.now() + 6000,
    });
    this.syncEvents();
  }

  private expireEvents(now: number): void {
    for (let index = this.timedEvents.length - 1; index >= 0; index -= 1) {
      if (this.timedEvents[index]!.expiresAt < now) {
        this.timedEvents.splice(index, 1);
      }
    }
    this.syncEvents();
  }

  private syncEvents(): void {
    while (this.timedEvents.length > 8) {
      this.timedEvents.shift();
    }
    this.state.events.splice(0, this.state.events.length);
    for (const event of this.timedEvents) {
      this.state.events.push(event.text);
    }
  }

  private rollCrit(chance: number): boolean {
    return Math.random() <= chance;
  }
}

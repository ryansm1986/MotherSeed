import { ArraySchema, MapSchema, Schema, type } from "@colyseus/schema";

export class PlayerState extends Schema {
  @type("string") public id = "";
  @type("string") public profileId = "";
  @type("string") public name = "";
  @type("string") public color = "#7ec8ff";
  @type("number") public x = 0;
  @type("number") public z = 0;
  @type("number") public y = 0;
  @type("number") public hp = 0;
  @type("number") public maxHp = 0;
  @type("number") public shield = 0;
  @type("number") public charge = 0;
  @type("number") public maxCharge = 3;
  @type("number") public flaskCharges = 2;
  @type("number") public level = 1;
  @type("number") public specialCooldown = 0;
  @type("number") public dodgeCooldown = 0;
  @type("number") public moveSpeed = 4.5;
  @type("string") public weaponName = "";
  @type("string") public weaponFamily = "";
  @type("string") public specialName = "";
  @type("string") public animationState = "idle";
  @type("number") public animationTimer = 0;
  @type("boolean") public alive = true;
}

export class EnemyState extends Schema {
  @type("string") public id = "";
  @type("string") public archetypeId = "";
  @type("string") public name = "";
  @type("string") public kind = "";
  @type("number") public x = 0;
  @type("number") public z = 0;
  @type("number") public hp = 0;
  @type("number") public maxHp = 0;
  @type("number") public scale = 1;
  @type("string") public element = "";
  @type("string") public status = "";
  @type("number") public statusRemaining = 0;
  @type("string") public visualKind = "";
  @type("string") public intent = "idle";
  @type("number") public threat = 0;
  @type("string") public animationState = "idle";
  @type("number") public animationTimer = 0;
  @type("string") public attackKind = "none";
  @type("string") public attackPhase = "idle";
  @type("number") public attackTimer = 0;
  @type("number") public attackFacing = 0;
  @type("number") public attackRange = 0;
  @type("number") public attackWidth = 0;
  @type(["string"]) public reactionTags = new ArraySchema<string>();
}

export class LootState extends Schema {
  @type("string") public id = "";
  @type("string") public itemName = "";
  @type("string") public slot = "";
  @type("string") public rarity = "";
  @type("string") public sourceType = "world";
  @type("number") public pickupRadius = 2.2;
  @type("number") public x = 0;
  @type("number") public z = 0;
}

export class RunState extends Schema {
  @type("string") public runId = "";
  @type("string") public mapLabel = "";
  @type("number") public roomIndex = 0;
  @type("string") public roomLabel = "";
  @type("string") public objective = "";
  @type("string") public areaName = "";
  @type("string") public threatBand = "";
  @type("number") public encounterIntensity = 0;
  @type("number") public bossPhase = 1;
  @type("boolean") public completed = false;
  @type({ map: PlayerState }) public players = new MapSchema<PlayerState>();
  @type({ map: EnemyState }) public enemies = new MapSchema<EnemyState>();
  @type({ map: LootState }) public loot = new MapSchema<LootState>();
  @type(["string"]) public events = new ArraySchema<string>();
}

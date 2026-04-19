import {
  armorAccessories,
  effectFragments,
  rarityWeights,
  supportModifiers,
  weaponBases,
  weaponSpecials,
} from "./content.js";
import { hashStringSeed, SeededRng } from "./rng.js";
import {
  ArmorAccessoryDefinition,
  BehaviorPackageFamily,
  CombatStatBlock,
  EffectFragmentDefinition,
  EquipmentSlots,
  GeneratedEffectFragment,
  GeneratedItemInstance,
  GeneratedModifier,
  ItemSlotType,
  PlayerLoadoutSnapshot,
  ProcModifierKey,
  Rarity,
  SaveProfile,
  StatType,
  Stats,
  SupportModifierDefinition,
  WeaponBaseDefinition,
  WeaponFamily,
} from "./types.js";

const rarityOrder = [Rarity.Common, Rarity.Magic, Rarity.Rare, Rarity.Epic] as const;

function formatItemId(seed: number): string {
  return `item-${seed >>> 0}`;
}

function rollRarity(rng: SeededRng): Rarity {
  const roll = rng.next();
  let cursor = 0;
  for (const rarity of rarityOrder) {
    cursor += rarityWeights[rarity];
    if (roll <= cursor) {
      return rarity;
    }
  }
  return Rarity.Common;
}

function rollStatValue(rng: SeededRng, min: number, max: number): number {
  return Number((min + rng.next() * (max - min)).toFixed(2));
}

function rarityModifier(rarity: Rarity): number {
  switch (rarity) {
    case Rarity.Common:
      return 1;
    case Rarity.Magic:
      return 1.12;
    case Rarity.Rare:
      return 1.25;
    case Rarity.Epic:
      return 1.45;
  }
}

function createModifier(rng: SeededRng, definition: SupportModifierDefinition): GeneratedModifier {
  return {
    definitionId: definition.id,
    name: definition.name,
    description: definition.description,
    key: definition.key,
    magnitude: rollStatValue(rng, definition.magnitudeRange.min, definition.magnitudeRange.max),
    trigger: definition.trigger,
    targetTags: definition.targetTags,
    appliesToSpecial: Boolean(definition.appliesToSpecial),
    appliesToAttack: Boolean(definition.appliesToAttack),
  };
}

function createFragment(rng: SeededRng, definition: EffectFragmentDefinition): GeneratedEffectFragment {
  const fragment: GeneratedEffectFragment = {
    definitionId: definition.id,
    name: definition.name,
    family: definition.family,
    trigger: definition.trigger,
    payload: definition.payload,
    magnitude: rollStatValue(rng, definition.magnitudeRange.min, definition.magnitudeRange.max),
    tags: definition.tags,
    appliedReactionTags: definition.appliedReactionTags ?? [],
  };
  if (definition.element) {
    fragment.element = definition.element;
  }
  if (definition.key) {
    fragment.key = definition.key;
  }
  return fragment;
}

function buildTooltip(item: GeneratedItemInstance): string[] {
  const lines = [`${item.name} [${item.rarity}]`];
  if (item.attackProfile) {
    lines.push(`Auto: ${item.attackProfile.name} (${item.attackProfile.element}, ${item.attackProfile.baseDamage.toFixed(0)} dmg)`);
  }
  if (item.special) {
    lines.push(`Special: ${item.special.name} (${item.special.element}, cost ${item.special.chargeCost})`);
  }
  for (const [stat, value] of Object.entries(item.stats)) {
    lines.push(`+${Number(value).toFixed(1)} ${stat}`);
  }
  for (const modifier of item.modifiers) {
    lines.push(`${modifier.name}: ${modifier.description} (${modifier.magnitude.toFixed(0)})`);
  }
  for (const effect of item.effects) {
    lines.push(`${effect.name}: ${effect.trigger} -> ${effect.payload} (${effect.magnitude.toFixed(0)})`);
  }
  return lines;
}

function createEmptyStats(): Partial<Stats> {
  return {};
}

function rollWeaponBase(rng: SeededRng, family?: WeaponFamily): WeaponBaseDefinition {
  const pool = family ? weaponBases.filter((base) => base.family === family) : weaponBases;
  return rng.pick(pool);
}

function rollArmorBase(slot: ItemSlotType, rng: SeededRng): ArmorAccessoryDefinition {
  const pool = armorAccessories.filter((base) => base.slot === slot);
  return rng.pick(pool);
}

function rollMinorModifierCount(rarity: Rarity): number {
  switch (rarity) {
    case Rarity.Common:
      return 0;
    case Rarity.Magic:
      return 1;
    case Rarity.Rare:
      return 2;
    case Rarity.Epic:
      return 2;
  }
}

function pickModifiers(rng: SeededRng, allowedKeys?: ProcModifierKey[], count = 1): GeneratedModifier[] {
  const pool = allowedKeys
    ? supportModifiers.filter((modifier) => allowedKeys.includes(modifier.key))
    : supportModifiers;
  const picked: GeneratedModifier[] = [];
  const seen = new Set<string>();
  while (picked.length < count && pool.length > seen.size) {
    const definition = rng.pick(pool);
    if (seen.has(definition.id)) {
      continue;
    }
    seen.add(definition.id);
    picked.push(createModifier(rng, definition));
  }
  return picked;
}

function pickEffects(rng: SeededRng, allowedFamilies: BehaviorPackageFamily[], count = 1): GeneratedEffectFragment[] {
  const pool = effectFragments.filter((effect) => allowedFamilies.includes(effect.family));
  const picked: GeneratedEffectFragment[] = [];
  const seen = new Set<string>();
  while (picked.length < count && pool.length > seen.size) {
    const definition = rng.pick(pool);
    if (seen.has(definition.id)) {
      continue;
    }
    seen.add(definition.id);
    picked.push(createFragment(rng, definition));
  }
  return picked;
}

export function generateWeapon(seed: number, family?: WeaponFamily): GeneratedItemInstance {
  const rng = new SeededRng(seed);
  const base = rollWeaponBase(rng, family);
  const rarity = rollRarity(rng);
  const specialId = rng.pick(base.candidateSpecialIds);
  const special = weaponSpecials.find((entry) => entry.id === specialId)!;
  const primaryElement = rng.pick(base.elementBias);
  const stats = createEmptyStats();
  for (const [stat, scalar] of Object.entries(base.scaling) as [StatType, number][]) {
    stats[stat] = Number((rollStatValue(rng, 1.5, 6.5) * scalar * rarityModifier(rarity)).toFixed(2));
  }
  const modifiers = pickModifiers(rng, undefined, rollMinorModifierCount(rarity));
  const effects = pickEffects(
    rng,
    [BehaviorPackageFamily.PassiveProc, BehaviorPackageFamily.SupportModifier, BehaviorPackageFamily.RecoveryProc],
    rarity === Rarity.Common ? 0 : 1,
  );
  const name = `${primaryElement.charAt(0).toUpperCase()}${primaryElement.slice(1)} ${base.name}`;
  const attackProfile = {
    ...base.attackProfile,
    element: primaryElement,
    baseDamage: Number((base.attackProfile.baseDamage * rarityModifier(rarity)).toFixed(2)),
  };
  const item: GeneratedItemInstance = {
    id: formatItemId(seed),
    seed,
    slot: ItemSlotType.Weapon,
    rarity,
    baseId: base.id,
    name,
    family: base.family,
    primaryElement,
    stats,
    attackProfile,
    special: {
      ...special,
      baseDamage: Number((special.baseDamage * rarityModifier(rarity)).toFixed(2)),
      element: special.element === base.attackProfile.element ? primaryElement : special.element,
    },
    modifiers,
    effects,
    tooltip: [],
    value: Math.round(50 * rarityModifier(rarity) + modifiers.length * 20 + effects.length * 18),
  };
  item.tooltip = buildTooltip(item);
  return item;
}

export function generateGear(seed: number, slot: Exclude<ItemSlotType, ItemSlotType.Weapon>): GeneratedItemInstance {
  const rng = new SeededRng(seed);
  const base = rollArmorBase(slot, rng);
  const rarity = rollRarity(rng);
  const stats = createEmptyStats();
  for (const [stat, range] of Object.entries(base.statBias) as [StatType, { min: number; max: number }][]) {
    stats[stat] = Number((rollStatValue(rng, range.min, range.max) * rarityModifier(rarity)).toFixed(2));
  }
  const modifiers = pickModifiers(rng, undefined, Math.max(1, rollMinorModifierCount(rarity)));
  const effects = pickEffects(rng, base.allowedFamilies, rarity === Rarity.Common ? 1 : 2);
  const item: GeneratedItemInstance = {
    id: formatItemId(seed),
    seed,
    slot,
    rarity,
    baseId: base.id,
    name: `${base.name} of ${rng.pick(["Echoes", "Tides", "Venom", "Tempests", "Mercy", "Ash"] as const)}`,
    stats,
    modifiers,
    effects,
    tooltip: [],
    value: Math.round(35 * rarityModifier(rarity) + modifiers.length * 12 + effects.length * 15),
  };
  item.tooltip = buildTooltip(item);
  return item;
}

export function defaultAllocatedStats(): Stats {
  return {
    [StatType.Strength]: 5,
    [StatType.Intelligence]: 5,
    [StatType.Dexterity]: 5,
  };
}

export function deriveCombatStats(profile: SaveProfile): CombatStatBlock {
  const primary: Stats = {
    ...defaultAllocatedStats(),
    [StatType.Strength]: profile.allocatedStats[StatType.Strength],
    [StatType.Intelligence]: profile.allocatedStats[StatType.Intelligence],
    [StatType.Dexterity]: profile.allocatedStats[StatType.Dexterity],
  };
  const equippedItems = profile.inventory.filter((item) => Object.values(profile.equipped).includes(item.id));
  for (const item of equippedItems) {
    for (const [stat, value] of Object.entries(item.stats) as [StatType, number][]) {
      primary[stat] += value;
    }
  }
  return {
    primary,
    maxHealth: 95 + profile.level * 8 + primary[StatType.Strength] * 5,
    armor: 6 + primary[StatType.Strength] * 1.6,
    attackRate: 1 + primary[StatType.Dexterity] * 0.02,
    critChance: 0.05 + primary[StatType.Dexterity] * 0.005,
    statusChance: 0.1 + primary[StatType.Intelligence] * 0.006,
    statusDuration: 1 + primary[StatType.Intelligence] * 0.03,
    moveSpeed: 4.5 + primary[StatType.Dexterity] * 0.045,
    specialGainRate: 1 + primary[StatType.Intelligence] * 0.025,
  };
}

export function materializeLoadout(profile: SaveProfile): PlayerLoadoutSnapshot {
  const byId = new Map(profile.inventory.map((item) => [item.id, item]));
  const equipment: EquipmentSlots = {
    weapon: byId.get(profile.equipped[ItemSlotType.Weapon])!,
    helm: byId.get(profile.equipped[ItemSlotType.Helm])!,
    chest: byId.get(profile.equipped[ItemSlotType.Chest])!,
    boots: byId.get(profile.equipped[ItemSlotType.Boots])!,
    ringA: byId.get(profile.equipped[ItemSlotType.RingA])!,
    ringB: byId.get(profile.equipped[ItemSlotType.RingB])!,
    amulet: byId.get(profile.equipped[ItemSlotType.Amulet])!,
  };
  return {
    level: profile.level,
    equipment,
    combatStats: deriveCombatStats(profile),
  };
}

function createStarterEquipment(seedSource: string): GeneratedItemInstance[] {
  const seed = hashStringSeed(seedSource);
  return [
    generateWeapon(seed ^ 0x11111111, WeaponFamily.Sword),
    generateGear(seed ^ 0x44444444, ItemSlotType.Helm),
    generateGear(seed ^ 0x55555555, ItemSlotType.Chest),
    generateGear(seed ^ 0x66666666, ItemSlotType.Boots),
    generateGear(seed ^ 0x77777777, ItemSlotType.RingA),
    generateGear(seed ^ 0x88888888, ItemSlotType.RingB),
    generateGear(seed ^ 0x99999999, ItemSlotType.Amulet),
  ];
}

export function ensureStarterInventory(profile: SaveProfile): SaveProfile {
  const starterEquipment = createStarterEquipment(`${profile.id}-starter-kit`);
  for (const starterItem of starterEquipment) {
    if (!profile.inventory.some((item) => item.slot === starterItem.slot)) {
      profile.inventory.push(starterItem);
    }
  }

  const equippedIds = new Set(profile.inventory.map((item) => item.id));
  for (const slot of [
    ItemSlotType.Weapon,
    ItemSlotType.Helm,
    ItemSlotType.Chest,
    ItemSlotType.Boots,
    ItemSlotType.RingA,
    ItemSlotType.RingB,
    ItemSlotType.Amulet,
  ] as const) {
    const equippedId = profile.equipped[slot];
    if (equippedId && equippedIds.has(equippedId)) {
      continue;
    }
    const fallback = profile.inventory.find((item) => item.slot === slot);
    if (fallback) {
      profile.equipped[slot] = fallback.id;
    }
  }

  if (!profile.lastSpawnPointId) {
    profile.lastSpawnPointId = "spawn-refuge";
  }
  return profile;
}

export function normalizeProfileItemIds(profile: SaveProfile): boolean {
  let changed = false;
  const remappedIds = new Map<string, string>();

  for (const item of profile.inventory) {
    const normalizedId = formatItemId(item.seed);
    if (item.id === normalizedId) {
      continue;
    }
    remappedIds.set(item.id, normalizedId);
    item.id = normalizedId;
    changed = true;
  }

  if (!changed) {
    return false;
  }

  for (const slot of Object.values(ItemSlotType)) {
    const equippedId = profile.equipped[slot];
    const normalizedId = remappedIds.get(equippedId);
    if (normalizedId) {
      profile.equipped[slot] = normalizedId;
    }
  }

  return true;
}

export function createStarterProfile(seedSource: string): SaveProfile {
  const inventory = createStarterEquipment(seedSource);
  return ensureStarterInventory({
    id: `profile-${hashStringSeed(seedSource)}`,
    version: 1,
    level: 1,
    xp: 0,
    lastSpawnPointId: "spawn-refuge",
    allocatedStats: defaultAllocatedStats(),
    inventory,
    equipped: {
      [ItemSlotType.Weapon]: inventory.find((item) => item.slot === ItemSlotType.Weapon)!.id,
      [ItemSlotType.Helm]: inventory.find((item) => item.slot === ItemSlotType.Helm)!.id,
      [ItemSlotType.Chest]: inventory.find((item) => item.slot === ItemSlotType.Chest)!.id,
      [ItemSlotType.Boots]: inventory.find((item) => item.slot === ItemSlotType.Boots)!.id,
      [ItemSlotType.RingA]: inventory.find((item) => item.slot === ItemSlotType.RingA)!.id,
      [ItemSlotType.RingB]: inventory.find((item) => item.slot === ItemSlotType.RingB)!.id,
      [ItemSlotType.Amulet]: inventory.find((item) => item.slot === ItemSlotType.Amulet)!.id,
    },
  });
}

export function generateLootForRoom(seed: number, roomIndex: number): GeneratedItemInstance[] {
  const rng = new SeededRng(seed ^ roomIndex);
  return [
    rng.chance(0.55)
      ? generateWeapon(seed ^ (roomIndex * 0xabcdef))
      : generateGear(seed ^ (roomIndex * 0x13579b), rng.pick([
          ItemSlotType.Helm,
          ItemSlotType.Chest,
          ItemSlotType.Boots,
          ItemSlotType.RingA,
          ItemSlotType.RingB,
          ItemSlotType.Amulet,
        ])),
  ];
}

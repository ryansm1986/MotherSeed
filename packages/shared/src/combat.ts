import { reactions } from "./content.js";
import {
  CombatStatBlock,
  DamageContext,
  GeneratedModifier,
  ItemTag,
  ReactionDefinition,
  ReactionTag,
  RuntimeChargeState,
  SaveProfile,
  StatType,
  TriggerType,
  WeaponSpecialDefinition,
} from "./types.js";
import { materializeLoadout } from "./item-generator.js";

function sumModifierMagnitude(
  modifiers: GeneratedModifier[],
  key: GeneratedModifier["key"],
  trigger: TriggerType,
  appliesTo: "attack" | "special",
  attackTags: ItemTag[],
): number {
  return modifiers
    .filter((modifier) => {
      if (modifier.key !== key || modifier.trigger !== trigger) {
        return false;
      }
      if (appliesTo === "attack" && !modifier.appliesToAttack) {
        return false;
      }
      if (appliesTo === "special" && !modifier.appliesToSpecial) {
        return false;
      }
      return modifier.targetTags.some((tag) => attackTags.includes(tag));
    })
    .reduce((sum, modifier) => sum + modifier.magnitude, 0);
}

export function calculateDamage(context: DamageContext): number {
  const statScale =
    context.sourceStats.primary[StatType.Strength] * 0.35 +
    context.sourceStats.primary[StatType.Intelligence] * 0.3 +
    context.sourceStats.primary[StatType.Dexterity] * 0.25;
  const critBonus = context.sourceStats.critChance * 10;
  const modifierBonus = context.modifiers.reduce((sum, modifier) => sum + modifier.magnitude * 0.12, 0);
  const base = context.attack.baseDamage + statScale + critBonus + modifierBonus + (context.reactionBonus ?? 0);
  const reduced = Math.max(1, base - context.targetArmor * 0.35);
  return Number(reduced.toFixed(2));
}

export function gainSpecialCharge(current: RuntimeChargeState, amount: number, stats: CombatStatBlock): RuntimeChargeState {
  const gained = amount * stats.specialGainRate;
  return {
    ...current,
    current: Math.min(current.max, Number((current.current + gained).toFixed(2))),
  };
}

export function spendSpecialCharge(current: RuntimeChargeState, special: WeaponSpecialDefinition): RuntimeChargeState | null {
  if (current.current < special.chargeCost) {
    return null;
  }
  return {
    ...current,
    current: Number((current.current - special.chargeCost).toFixed(2)),
  };
}

export function reactionForDetonator(activeTags: ReactionTag[], detonator: WeaponSpecialDefinition): ReactionDefinition | null {
  for (const detonatorTag of detonator.detonatorTags) {
    const found = reactions.find((reaction) => reaction.detonatorTag === detonatorTag && activeTags.includes(reaction.setupTag));
    if (found) {
      return found;
    }
  }
  return null;
}

export function applySupportToAttackHits(profile: SaveProfile): number {
  const loadout = materializeLoadout(profile);
  const modifiers = gatherAllModifiers(profile);
  const attack = loadout.equipment.weapon.attackProfile!;
  return 1 + Math.round(sumModifierMagnitude(modifiers, "multi_hit", TriggerType.OnHit, "attack", attack.tags));
}

export function specialEchoChance(profile: SaveProfile): number {
  const loadout = materializeLoadout(profile);
  const modifiers = gatherAllModifiers(profile);
  const special = loadout.equipment.weapon.special!;
  return sumModifierMagnitude(modifiers, "double_cast", TriggerType.OnSpecialCast, "special", special.tags);
}

export function gatherAllModifiers(profile: SaveProfile): GeneratedModifier[] {
  return Object.values(materializeLoadout(profile).equipment).flatMap((item) => item.modifiers);
}

export function gatherActiveReactionTags(profile: SaveProfile): ReactionTag[] {
  return Object.values(materializeLoadout(profile).equipment)
    .flatMap((item) => item.effects)
    .flatMap((effect) => effect.appliedReactionTags);
}

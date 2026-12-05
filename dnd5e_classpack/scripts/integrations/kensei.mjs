export function isKenseiWeapon({ actor, item }) {
  const base = item.system.type?.baseItem;
  return item.type === "weapon" && base && actor.identifiedItems.get("feat:kensei-weapon-" + base)?.size > 0;
}

function weaponDamageType(workflow) {
  return workflow.damageRolls[0]?.options.type ?? workflow.defaultDamageType;
}

async function kenseisShot({ document: effect, workflow }) {
  const { workflowUtils } = cat.utils;
  if (workflow.aborted || !workflow.hitTargets.count || !workflowUtils.isAttackType(workflow, "rangedWeaponAttack")
      || !isKenseiWeapon(workflow)) return;

  await workflowUtils.bonusDamage(workflow, "1d4", {
    damageType: weaponDamageType(workflow), source: effect.name
  });
}

async function magicKenseiWeapon({ workflow }) {
  const { workflowUtils } = cat.utils;
  if (workflow.aborted || !workflowUtils.isAttackType(workflow, "weaponAttack") || !isKenseiWeapon(workflow)) return;

  const rolls = workflow.damageRolls.filter(roll => roll.options.type in CONFIG.DND5E.damageTypes);
  let changed = false;
  for (const roll of rolls) {
    const properties = new Set(roll.options.properties);
    if (properties.has("mgc")) continue;
    roll.options.properties = [...properties, "mgc"];
    changed = true;
  }
  if (changed) await workflow.setDamageRolls(workflow.damageRolls);
}

function deftStrike({ document: feature, DamageBonus, workflow }) {
  const { actor, tokenDocument: token, hitTargets } = workflow;
  const { activityUtils, workflowUtils } = cat.utils;
  if (workflow.aborted || !hitTargets.count || !workflowUtils.isAttackType(workflow, "weaponAttack")
      || !isKenseiWeapon(workflow)) return;

  const combatant = token?.combatant;
  if (combatant && combatant.combat.combatant?.id !== combatant.id) return;
  const action = feature.system.activities.find(activity => activity.identifier === "deft-strike");
  const ki = actor.identifiedItems.get("feat:ki")?.first();
  if (!action || !ki?.system.uses.value || (combatant && !activityUtils.checkCosts(action))) return;

  const bonus = new DamageBonus(action, {
    formula: "@scale.monk.die", type: weaponDamageType(workflow), maxTargets: 1
  }).withOnUse(async () => Boolean(await action.consume({
    consume: { action: false, resources: combatant ? true : [0], spellSlot: false }
  }, {})));

  bonus.targetOptions = hitTargets.documents;
  if (hitTargets.count === 1) bonus.targets = hitTargets.documents;
  return bonus;
}

export const pathOfTheKensei = {
  name: "剑圣之途",
  rules: "2014",
  version: "1.0.0",
  roll: [{ pass: "actorDamageRollBonuses", macro: kenseisShot, priority: 50 }]
};

export const oneWithTheBlade = {
  name: "人剑合一",
  rules: "2014",
  version: "1.0.0",
  roll: [
    { pass: "actorOptionalBonusDamage", macro: deftStrike, priority: 150 },
    { pass: "actorDamageRollComplete", macro: magicKenseiWeapon, priority: 50 }
  ]
};

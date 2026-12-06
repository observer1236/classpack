async function astralBurst({ workflow }) {
  if (workflow.aborted || !["summon-astral-arms", "awaken-astral-self"].includes(workflow.activity.identifier)) return;
  const { actor, tokenDocument: caster } = workflow;
  if (!caster) return;
  const { actorUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const userId = queryUtils.firstOwner(actor, true);
  if (workflow.activity.identifier === "summon-astral-arms") {
    const visage = actorUtils.getItemByIdentifier(actor, "visage-of-the-astral-self");
    const summonVisage = visage?.system.activities.find(activity => activity.type === "utility");
    if (summonVisage && cat.utils.activityUtils.checkCosts(summonVisage)
        && await dialogUtils.confirm(visage.name, "再花 1 点气，同时召唤星我之容？", { userId })) {
      await workflowUtils.completeActivityUse(summonVisage, [caster], {
        userId, spellSlot: false, consumeResources: true,
        config: { consume: { action: false } },
        options: { proceedChecks: { checkBonusAction: false }, workflowOptions: { targetConfirmation: "none" } }
      });
    }
  }
  const nearby = tokenUtils.findNearby(caster, 10, { includeIncapacitated: true })
    .filter(token => tokenUtils.canSee(caster, token));
  if (!nearby.length) return;
  const chosen = await dialogUtils.selectTargetDialog(workflow.item.name, "选择受到召唤伤害的生物。", nearby, {
    type: "multiple", maxAmount: nearby.length, userId
  });
  if (!chosen?.result.length) return;
  const arms = actorUtils.getItemByIdentifier(actor, "arms-of-the-astral-self");
  const attack = itemUtils.getActivityByIdentifier(arms, "astral-arms-burst");
  if (!attack) return;
  await workflowUtils.syntheticActivityRoll(attack, chosen.result, {
    userId, spellSlot: false, consumeResources: false,
    options: { workflowOptions: { targetConfirmation: "none" } }
  });
}

function wisdomInsteadOfStrength({ document: feature, actor, config, D20Bonus, checkId, saveId, skillId, toolId }) {
  const ability = checkId ?? saveId ?? config.ability ?? actor.system.skills?.[skillId]?.ability
    ?? actor.system.tools?.[toolId]?.ability;
  if (ability !== "str" || !actor.appliedEffects.some(effect => effect.active && effect.flags.dnd5e_classpack?.astralArms)) return;
  const { str, wis } = actor.system.abilities;
  const difference = wis.mod - str.mod;
  if (difference) return new D20Bonus(feature, { formula: difference + "[星我之臂]", phase: "preRoll" });
}

async function astralBarrage({ workflow }) {
  if (workflow.aborted || workflow.activity.identifier !== "astral-barrage" || (workflow.inCombat && !workflow.isTurn)) return;
  const { actor } = workflow;
  if (!actor.appliedEffects.some(effect => effect.active && effect.flags.cat?.identifier === "astral-awakening")
      || !actor.appliedEffects.some(effect => effect.active && effect.flags.dnd5e_classpack?.astralArms)) return;
  const { actorUtils, itemUtils } = cat.utils;
  const arms = actorUtils.getItemByIdentifier(actor, "arms-of-the-astral-self");
  const strike = itemUtils.getActivityByIdentifier(arms, "astral-arms-reach");
  if (!strike) return;
  for (let count = 0; count < 3; count++) {
    const attack = await MidiQOL.completeActivityUse(strike, {
      consume: { action: false, resources: false, spellSlot: false },
      midiOptions: { workflowOptions: { targetConfirmation: "always" } }
    });
    if (!attack || attack.aborted) break;
  }
}

const summon = [{ pass: "itemRollFinished", macro: astralBurst, priority: 50 }];
const strengthRoll = [{ pass: "actorOptionalBonus", macro: wisdomInsteadOfStrength, priority: 200 }];
export const astralArms = {
  name: "星我之臂", rules: "2014", version: "1.0.0", roll: summon,
  check: strengthRoll, skill: strengthRoll, tool: strengthRoll, save: strengthRoll
};
export const awakenedAstralSelf = {
  name: "星我觉醒", rules: "2014", version: "1.0.0",
  roll: [...summon, { pass: "itemRollFinished", macro: astralBarrage, priority: 60 }]
};

const energy = new Set(["acid", "cold", "fire", "force", "lightning", "thunder"]);

async function reduceDamage({ document: feature, targetToken, ditem }) {
  const { actorUtils, dialogUtils, itemUtils, queryUtils, workflowUtils } = cat.utils;
  const actor = feature.actor;
  if (actorUtils.hasUsedReaction(actor) || actor.statuses.has("incapacitated")) return;
  if (!actor.appliedEffects.some(effect => effect.active && effect.flags.dnd5e_classpack?.astralArms)) return;
  if (!actor.appliedEffects.some(effect => effect.active && effect.flags.cat?.identifier === "astral-visage")) return;

  const amounts = new Map();
  for (const part of ditem.calculatedDamages) {
    if (!energy.has(part.type) || !(part.value > 0)) continue;
    amounts.set(part.type, (amounts.get(part.type) ?? 0) + part.value);
  }
  if (!amounts.size) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm("拨挡能量", "使用反应拨挡伤害？", { userId }) || actorUtils.hasUsedReaction(actor)) return;
  const activity = itemUtils.getActivityByIdentifier(feature, "deflect-energy");
  const use = await workflowUtils.syntheticActivityRoll(activity, [targetToken], { userId, spellSlot: false });
  if (!use || use.aborted || !use.utilityRoll) return;
  let remaining = Math.max(1, use.utilityRoll.total);
  for (const [type, amount] of amounts) {
    const reduction = Math.min(remaining, amount);
    workflowUtils.modifyDamageAppliedFlat(ditem, -reduction, { type });
    remaining -= reduction;
    if (!remaining) break;
  }
}

function extraDamage({ document: feature, workflow, DamageBonus }) {
  const { actor, activity, hitTargets, tokenDocument } = workflow;
  if (workflow.aborted || !hitTargets.count || !["astral-arms-strike", "astral-arms-reach"].includes(activity.identifier)) return;
  if (!actor.appliedEffects.some(effect => effect.active && effect.flags.cat?.identifier === "astral-visage")) return;
  const combatant = tokenDocument?.combatant;
  if (combatant && combatant.combat.combatant?.id !== combatant.id) return;

  const use = cat.utils.itemUtils.getActivityByIdentifier(feature, "empowered-arms");
  if (combatant && !cat.utils.activityUtils.checkCosts(use)) return;
  const bonus = new DamageBonus(use, {
    formula: "@scale.monk.die", type: "force", maxTargets: 1
  });
  bonus.targetOptions = hitTargets.documents;
  if (hitTargets.count === 1) bonus.targets = hitTargets.documents;
  if (combatant) bonus.withOnUse(async () => Boolean(await use.consume({
    consume: { action: false, resources: true, spellSlot: false }
  }, {})));
  return bonus;
}

export const astralBody = {
  name: "星我之躯", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorOptionalBonusDamage", macro: extraDamage, priority: 150 },
    { pass: "targetDamageFlatReductions", macro: reduceDamage, priority: 200 }
  ]
};

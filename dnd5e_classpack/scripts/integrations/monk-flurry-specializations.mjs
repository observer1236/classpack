function strikeActivity(actor) {
  return actor.items.find(item => item.identifier === "unarmed-strike")?.system.activities.find(activity => activity.type === "attack");
}

function isCprFlurry(workflow) {
  return !workflow.aborted && game.modules.get("chris-premades")?.active
    && workflow.activity.identifier === "flurry-of-blows"
    && workflow.activity.flags.cat?.macros?.roll?.some(macro => macro.source === "chris-premades" && macro.identifier === "extraAttack");
}

async function frenzy({ document: feature, workflow }) {
  if (!isCprFlurry(workflow)) return;
  const { actor, tokenDocument } = workflow;
  const { dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const strike = strikeActivity(actor);
  if (!strike || !tokenDocument) return;
  const nearby = tokenUtils.findNearby(tokenDocument, Number(strike.range?.reach ?? strike.range?.value) || 5, {
    includeIncapacitated: true
  });
  if (nearby.length < 3) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "将疾风连击用在至多五个不同生物身上？", { userId })) return;
  const chosen = await dialogUtils.selectTargetDialog(feature.name, "每个生物最多受到一次攻击。", nearby, {
    type: "multiple", maxAmount: Math.min(5, nearby.length), userId
  });
  if (!chosen?.result.length) return;
  const targets = [...new Map(chosen.result.map(target => [target.actor?.uuid ?? target.uuid, target])).values()];
  if (targets.length < 3) return;
  for (const target of targets) {
    const use = await workflowUtils.completeActivityUse(strike, [target], {
      userId, spellSlot: false, consumeResources: false,
      options: { workflowOptions: { classpackFlurryOfBlows: true, targetConfirmation: "none" } }
    });
    if (!use || use.aborted) break;
  }
  return true;
}

async function healingFlurry({ document: feature, workflow }) {
  if (!isCprFlurry(workflow)) return;
  const { actor, tokenDocument } = workflow;
  const { dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const healing = feature.system.activities.get("KIHR0JFVidGcgMQI");
  const strike = strikeActivity(actor);
  if (!healing || !strike || !tokenDocument) return;
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(feature.name, "用予命之手替代疾风连击中的攻击？", { userId })) return;
  const limit = actor.identifiedItems.get("feat:flurry-of-healing-and-harm")?.size ? 2 : 1;
  let replaced = 0;
  for (let index = 0; index < 2; index++) {
    if (replaced < limit) {
      const near = tokenUtils.findNearby(tokenDocument, 5, { includeIncapacitated: true });
      const target = (await dialogUtils.selectTargetDialog(feature.name, "选择治疗目标，或关闭以执行徒手打击。", [tokenDocument, ...near], {
        userId, skipDeadAndUnconscious: false
      }))?.result;
      if (target) {
        const use = await workflowUtils.syntheticActivityRoll(healing, [target], { userId, spellSlot: false, consumeResources: false });
        if (use && !use.aborted) {
          replaced++;
          continue;
        }
      }
    }
    const use = await MidiQOL.completeActivityUse(strike.uuid, {
      midiOptions: { workflowOptions: { classpackFlurryOfBlows: true, targetConfirmation: "always" } }
    });
    if (!use || use.aborted) break;
  }
  return true;
}

function harmBonus({ document: feature, workflow, DamageBonus }) {
  const { actor, hitTargets, activity, item, tokenDocument } = workflow;
  if (workflow.aborted || !hitTargets.count || !activity.hasAttack
     || (item.identifier !== "unarmed-strike" && item.system.type?.baseItem !== "unarmed-strike")) return;
  const { activityUtils, workflowUtils, documentUtils, effectUtils } = cat.utils;
  const flurry = workflow.workflowOptions.classpackFlurryOfBlows
    || workflowUtils.getWorkflowProperty(workflow, "extraAttack.flurry-of-blows");
  const free = flurry && actor.identifiedItems.get("feat:flurry-of-healing-and-harm")?.size;
  const poison = actor.identifiedItems.get("feat:physicians-touch")?.size;
  const use = feature.system.activities.get(free ? "OdxaUIHIeR9x3H6z" : poison ? "AyjAUIpyI4sB2Smk" : "dnd5eactivity000");
  const combatant = tokenDocument?.combatant;
  if (combatant && !activityUtils.checkCosts(use)) return;
  if (!free && !actor.identifiedItems.get("feat:ki")?.first()?.system.uses.value) return;
  const bonus = new DamageBonus(feature, { formula: "@scale.monk.die + @abilities.wis.mod", type: "necrotic", maxTargets: 1 });
  bonus.targetOptions = hitTargets.documents;
  if (hitTargets.count === 1) bonus.targets = hitTargets.documents;
  return bonus.withOnUse(async ({ bonus }) => {
    const resources = combatant ? true : free ? false : [1];
    if (resources && !await use.consume({ consume: { action: false, resources, spellSlot: false } }, {})) return false;
    if (poison) {
      for (const token of bonus.targets) await effectUtils.createEffects(token.actor, [documentUtils.getEffectData(use, "sUXOfKG8x4LINj9p")]);
    }
  });
}

export const intoxicatedFrenzy = {
  name: "酣醉若狂", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: frenzy, priority: 49 }]
};
export const handOfHealing = {
  name: "予命之手", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: healingFlurry, priority: 49 }]
};
export const handOfHarm = {
  name: "夺命之手", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorOptionalBonusDamage", macro: harmBonus, priority: 200 }]
};

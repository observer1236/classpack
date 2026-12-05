const followUp = "gloriousDefense.counterattacks";

async function defend({ document: feature, hitData, workflow }) {
  if (!hitData.isHit && !hitData.isHitEC) return;
  const actor = feature.actor;
  const target = hitData.target;
  const attacker = workflow.tokenDocument;
  if (!attacker || workflow.actor === actor || workflow.aborted) return;

  const { activityUtils, actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const caster = actorUtils.getFirstToken(actor);
  const activity = feature.system.activities.find(entry => entry.type === "utility");
  if (!caster || !activity || MidiQOL.checkIncapacitated(actor, false) || actorUtils.hasUsedReaction(actor)
      || !activityUtils.checkCosts(activity)) return;
  if (actor !== target.actor && (!tokenUtils.isWithinDistance(caster, target, 10) || !tokenUtils.canSee(caster, target))) return;

  const userId = queryUtils.firstOwner(actor, true);
  const bonus = Math.max(1, actor.system.abilities.cha.mod);
  const prompt = "使用反应，使 " + foundry.utils.escapeHTML(target.name) + " 对这次攻击的 AC 增加 " + bonus + "？";
  if (!await dialogUtils.confirm(feature.name, prompt, { userId }) || actorUtils.hasUsedReaction(actor)) return;

  const use = await workflowUtils.syntheticActivityRoll(activity, [target], {
    userId, consumeResources: true, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none", noProvokeReaction: true } }
  });
  if (!use || use.aborted) return;
  workflowUtils.bonusAC(workflow, hitData, bonus, { document: feature });
  if (hitData.isHit || hitData.isHitEC) return;

  const pending = workflowUtils.getWorkflowProperty(workflow, followUp) ?? [];
  workflowUtils.setWorkflowProperty(workflow, followUp, [...pending, { feature: feature.uuid, target: target.uuid }]);
}

async function counterattack({ document: feature, workflow }) {
  const { activityUtils, actorUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const pending = workflowUtils.getWorkflowProperty(workflow, followUp) ?? [];
  const entry = pending.find(candidate => candidate.feature === feature.uuid);
  if (!entry || workflow.aborted) return;
  const target = workflow.targets.documents.find(token => token.uuid === entry.target);
  if (!target || workflow.hitTargets.has(target) || workflow.hitTargetsEC?.has(target)) return;
  workflowUtils.setWorkflowProperty(workflow, followUp, pending.filter(candidate => candidate !== entry));

  const actor = feature.actor;
  const caster = actorUtils.getFirstToken(actor);
  const attacker = workflow.tokenDocument;
  if (!caster || !attacker || MidiQOL.checkIncapacitated(actor, false)) return;
  const attacks = actor.itemTypes.weapon.filter(weapon => weapon.system.equipped)
    .flatMap(weapon => [...weapon.system.activities].filter(activity => activity.type === "attack"
      && activity.attack.type.value === "melee"
      && tokenUtils.isWithinDistance(caster, attacker,
        activityUtils.getRange(activity, { token: caster }) || itemUtils.getRange(weapon).reach || 5)));
  if (!attacks.length) return;

  const userId = queryUtils.firstOwner(actor, true);
  let activity = attacks[0];
  if (attacks.length > 1) {
    const options = attacks.map(attack => ({
      value: attack.uuid, label: attack.item.name + " — " + attack.name
    }));
    const choice = await dialogUtils.selectDialog(feature.name, "选择用于反击的武器攻击。", {
      label: "武器攻击", name: "attack", options: { options }
    }, { userId });
    activity = attacks.find(attack => attack.uuid === choice);
    if (!activity) return;
  } else if (!await dialogUtils.confirm(feature.name, "用 " + foundry.utils.escapeHTML(activity.item.name) + " 反击？", { userId })) return;
  await workflowUtils.completeActivityUse(activity, [attacker], {
    userId, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const gloriousDefense = {
  name: "辉煌防御",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "sceneBonusAC", macro: defend, priority: 200 },
    { pass: "sceneAttackRollComplete", macro: counterattack, priority: 200 }
  ]
};

import {chooseAttack, rollWeapon} from "./ranger-rogue-weapon-attacks.mjs";

async function recordAttackAction({document: feature, workflow}) {
  const {combatUtils, documentUtils, tokenUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  const followup = workflowUtils.getWorkflowProperty(workflow, "followupAttack");
  if (!token?.combatant || !combatUtils.isOwnTurn(token) || !workflow.attackRoll || workflow.aborted
      || !(followup === "distant-strike" || (!followup && workflow.activity.activation.type === "action"
        && workflowUtils.isAttackType(workflow, "weaponAttack")))) return;
  const combat = tokenUtils.getCombatData(token);
  const stamps = feature.flags.cat?.suddenStrikeAction ?? [];
  if (combatUtils.isStampedThisTurn(stamps, token.id, combat)) return;
  await documentUtils.setFlag(feature, "cat", "suddenStrikeAction", combatUtils.addTurnStamp(stamps, token.id, combat));
}

async function suddenStrikeUse({document: feature, workflow}) {
  const {combatUtils, tokenUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  if (workflow.aborted) return;
  if (!token || !combatUtils.isOwnTurn(token)) {
    await workflowUtils.restoreActionEconomy(workflow);
    return;
  }
  const combat = tokenUtils.getCombatData(token);
  if (combat.inCombat && !combatUtils.isStampedThisTurn(feature.flags.cat?.suddenStrikeAction, token.id, combat)) {
    await workflowUtils.restoreActionEconomy(workflow);
    return ui.notifications.warn("须先执行攻击动作，才能使用瞬息打击。");
  }
  const selected = await chooseAttack(feature, token);
  const attack = selected && await rollWeapon(selected, "sudden-strike");
  if (!attack?.attackRoll || attack.aborted) await workflowUtils.restoreActionEconomy(workflow);
}

function sneakRecord(feature, token) {
  const {combatUtils, tokenUtils} = cat.utils;
  const combat = tokenUtils.getCombatData(token);
  const record = feature.flags.cat?.suddenStrikeSneak;
  return {combat, targets: combatUtils.isStampedThisTurn(record?.stamps, token.id, combat) ? record.targets : []};
}

async function recordSneakAttack({document: feature, workflow, targetToken}) {
  const {combatUtils, documentUtils} = cat.utils;
  const token = workflow.tokenDocument;
  if (!token?.inCombat || !targetToken?.actor) return;
  const {combat, targets} = sneakRecord(feature, token);
  await documentUtils.setFlag(feature, "cat", "suddenStrikeSneak", {
    stamps: combatUtils.addTurnStamp([], token.id, combat), targets: [...new Set([...targets, targetToken.actor.uuid])]
  });
}

function legacySneakTime(workflow) {
  return workflow.actor.getFlag("midi-qol", "sneakAttackTime");
}

function rememberLegacySneakTime({workflow}) {
  if (!workflow.tokenDocument?.inCombat || !cat.utils.workflowUtils.isAttackType(workflow, "weaponAttack")) return;
  cat.utils.workflowUtils.setWorkflowProperty(workflow, "suddenStrike.legacySneakTime", legacySneakTime(workflow) ?? "");
}

async function recordLegacySneakAttack({document: feature, workflow}) {
  const previous = cat.utils.workflowUtils.getWorkflowProperty(workflow, "suddenStrike.legacySneakTime");
  if (previous === undefined || !legacySneakTime(workflow) || previous === legacySneakTime(workflow)) return;
  await recordSneakAttack({document: feature, workflow, targetToken: workflow.hitTargets.documents[0]});
}

async function suddenSneak({document: feature, workflow, DamageBonus}) {
  const {actorUtils, automationUtils, tokenUtils, workflowUtils} = cat.utils;
  const token = workflow.tokenDocument;
  if (!token?.inCombat || workflowUtils.getWorkflowProperty(workflow, "followupAttack") !== "sudden-strike"
      || workflow.hitTargets.count !== 1) return;
  const [targetToken] = workflow.hitTargets.documents;
  const sneak = actorUtils.getItemByIdentifier(feature.actor, "sneak-attack");
  if (!sneak || !targetToken.actor) return;
  const {targets} = sneakRecord(feature, token);
  if (!targets.length || targets.includes(targetToken.actor.uuid)) return;
  const boundToCPR = sneak.flags.cat?.macros?.roll?.some(macro => macro.source === "chris-premades" && macro.identifier === "sneak-attack");
  if (boundToCPR && sneak.system.uses.value && game.modules.get("chris-premades")?.active) return;
  const extraIds = await automationUtils.calledEvent("sneakAttackAdditionalIdentifiers", feature.actor, {
    multiResult: true, canOverlap: true, data: {workflow}
  }) ?? [];
  if (!workflowUtils.isAttackType(workflow, "rangedWeaponAttack") && !workflow.item.system.properties.has("fin")
      && !extraIds.includes(workflow.item.identifier)) return;
  const flanked = !workflow.disadvantage && (workflow.advantage || tokenUtils.findNearby(targetToken, 5, {
    disposition: "enemy", includeIncapacitated: false
  }).some(ally => ally !== token));
  if (!flanked && !await automationUtils.calledEvent("sneakAttackDoSneak", feature.actor, {data: {workflow}})) return;
  const formula = (boundToCPR && automationUtils.getConfigValue(sneak, "formula")) || "@scale.rogue.sneak-attack";
  return new DamageBonus(feature, {formula, type: workflow.defaultDamageType, optional: true, action: "special"})
    .withOnUse(() => recordSneakAttack({document: feature, workflow, targetToken}));
}

export const suddenStrike = {
  name: "瞬息打击", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorAttackRollConfig", macro: rememberLegacySneakTime, priority: 220},
    {pass: "actorAttackRollComplete", macro: recordAttackAction, priority: 220},
    {pass: "actorRollFinished", macro: recordLegacySneakAttack, priority: 220},
    {pass: "itemRollFinished", macro: suddenStrikeUse, priority: 150},
    {pass: "actorOptionalBonusDamage", macro: suddenSneak, priority: 260}],
  called: [{pass: "actorSneakAttackUsed", macro: recordSneakAttack, priority: 200}]
};

export async function transferDamage({ workflow }, identifier) {
  if (workflow.aborted || workflow.activity.identifier !== identifier) return;
  const amount = workflow.utilityRolls?.[0]?.total;
  const { workflowUtils } = cat.utils;
  if (!(amount > 0) || workflowUtils.getWorkflowProperty(workflow, "guardianDamageApplied")) return;
  if (await applyTransferredDamage(workflow.actor, amount, workflow.chatCard)) {
    workflowUtils.setWorkflowProperty(workflow, "guardianDamageApplied", true);
  }
}

async function applyTransferredDamage(actor, amount, message) {
  const { value, temp } = actor.system.attributes.hp;
  await actor.applyDamage(amount, { ignore: true, originatingMessage: message, origin: message });
  const hp = actor.system.attributes.hp;
  return hp.value < value || hp.temp < temp;
}

export async function protectDamage({ document: feature, targetToken, ditem, workflow }, range, identifier) {
  const actor = feature.actor;
  if (targetToken.actor === actor || ditem.totalDamage <= 0 || (workflow.activity.hasAttack && !ditem.isHit)) return;
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const caster = actorUtils.getFirstToken(actor);
  if (!caster || MidiQOL.checkIncapacitated(actor, false) || actorUtils.hasUsedReaction(actor)
      || actorUtils.hasAntimagic(actor) || !tokenUtils.isWithinDistance(caster, targetToken, range)) return;

  const amount = ditem.totalDamage;
  const userId = queryUtils.firstOwner(actor, true);
  const prompt = "使用反应，代替 " + foundry.utils.escapeHTML(targetToken.name) + " 承受 " + amount + " 点伤害？";
  if (!await dialogUtils.confirm(feature.name, prompt, { userId }) || actorUtils.hasUsedReaction(actor)) return;

  const activity = feature.system.activities.find(entry => entry.identifier === identifier);
  if (!activity) return;
  const data = activity.toObject();
  data.roll.formula = String(amount);
  const transfer = await workflowUtils.syntheticActivityDataRoll(data, feature, [caster], {
    userId, consumeResources: false, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none", noProvokeReaction: true } }
  });
  if (!transfer || transfer.aborted || !workflowUtils.getWorkflowProperty(transfer, "guardianDamageApplied")) return;
  workflowUtils.negateDamageItemDamage(ditem);
  await MidiQOL.addCardNote(workflow, feature.name + "：" + foundry.utils.escapeHTML(caster.name) + " 代为承受 " + amount + " 点伤害。", {
    anchor: "bottom", key: identifier + "." + targetToken.id
  });
}

export const auraOfTheGuardian = {
  name: "护卫灵光",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "sceneDamageComplete", macro: event => protectDamage(event, (event.document.actor.classes.paladin?.system.levels ?? 0) >= 18 ? 30 : 10, "guardian-transfer"), priority: 500, thirdParty: true },
    { pass: "itemRollFinished", macro: event => transferDamage(event, "guardian-transfer"), priority: 50 }
  ]
};

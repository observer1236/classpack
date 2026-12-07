const preyIdentifier = "slayers-prey";

function preyOf(actor) {
  const feature = cat.utils.actorUtils.getItemByIdentifier(actor, preyIdentifier);
  const uuid = feature?.flags.cat?.preyEffect;
  const mark = uuid && fromUuidSync(uuid, {strict: false});
  return mark?.active ? mark.parent : undefined;
}

export function isPrey(actor, source) {
  return source && preyOf(actor)?.uuid === source.uuid;
}

async function markPrey({document: feature, workflow}) {
  const [target] = workflow.targets.documents;
  if (workflow.aborted || !target?.actor) return;
  const {documentUtils, effectUtils} = cat.utils;
  const uuid = feature.flags.cat?.preyEffect;
  const old = uuid && fromUuidSync(uuid, {strict: false});
  if (old?.parent.uuid === target.actor.uuid && old.active) return;
  const [mark] = await effectUtils.createEffects(target.actor, [{
    name: feature.name, img: feature.img, type: "base", transfer: false,
    origin: workflow.activity.uuid, flags: {cat: {identifier: preyIdentifier}}
  }]) ?? [];
  if (!mark) return;
  if (await documentUtils.setFlag(feature, "cat", "preyEffect", mark.uuid)) {
    if (old) await documentUtils.deleteDocument(old);
  } else await documentUtils.deleteDocument(mark);
}

async function clearPrey({document: feature}) {
  const uuid = feature.flags.cat?.preyEffect;
  if (!uuid) return;
  const mark = fromUuidSync(uuid, {strict: false});
  if (mark) await cat.utils.documentUtils.deleteDocument(mark);
  await cat.utils.documentUtils.update(feature, {"flags.cat.-=preyEffect": null});
}

async function preyDamage({document: feature, workflow, DamageBonus}) {
  if (game.modules.get("chris-premades")?.active) return;
  const {combatUtils, documentUtils, tokenUtils, workflowUtils} = cat.utils;
  if (!workflow.tokenDocument || !workflowUtils.isAttackType(workflow, "weaponAttack")) return;
  const prey = preyOf(feature.actor);
  const hit = workflow.hitTargets.documents.find(token => token.actor?.uuid === prey?.uuid);
  if (!hit) return;
  const source = workflow.tokenDocument;
  const combat = tokenUtils.getCombatData(source);
  const stamps = feature.flags.cat?.preyDamage ?? [];
  if (combatUtils.isStampedThisTurn(stamps, source.id, combat)) return;
  const bonus = new DamageBonus(feature, {formula: "1d6", optional: false, maxTargets: 1, allowCritical: true});
  bonus.targets = [hit];
  return bonus.withOnUse(async () => {
    if (combat.inCombat) await documentUtils.setFlag(feature, "cat", "preyDamage", combatUtils.addTurnStamp(stamps, source.id, combat));
  });
}

export const slayersPrey = {
  name: "狩猎开始", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemRollFinished", macro: markPrey, priority: 150},
    {pass: "actorOptionalBonusDamage", macro: preyDamage, priority: 200}],
  rest: [{pass: "actorShort", macro: clearPrey, priority: 100}, {pass: "actorLong", macro: clearPrey, priority: 100}]
};

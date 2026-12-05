const wardEffect = "clockBastionWard";
const openDiceDialogs = new Set();

function spentPoints(workflow, feature) {
  const deltas = workflow.chatCard?.system?.deltas;
  if (!deltas) return 1 + Number(workflow.item.flags.dnd5e?.scaling ?? 0);
  const pool = feature.actor.identifiedItems.get("feat:font-of-magic")?.first();
  return deltas.item?.[pool?.id]?.find(change => change.keyPath === "system.uses.spent")?.delta ?? 0;
}

async function placeWard({ workflow }) {
  const [target] = workflow.targets.documents;
  if (workflow.aborted || !target?.actor) return;
  const { documentUtils, effectUtils } = cat.utils;
  const feature = workflow.actor.items.get(workflow.item.id);
  const dice = spentPoints(workflow, feature);
  if (!Number.isInteger(dice) || dice < 1 || dice > 5) return;

  const priorUuid = feature.flags.cat?.bastionOfLaw?.ward;
  const previous = priorUuid ? await fromUuid(priorUuid) : null;
  const data = documentUtils.getEffectData(workflow.activity, wardEffect, {
    duration: { value: null, units: "seconds", expiry: null, expired: false }
  });
  data.system.origin.item = feature.uuid;
  data.system.origin.activity = workflow.activity.uuid;
  data.flags.cat.bastionOfLaw = { item: feature.uuid, dice };
  const [ward] = await effectUtils.createEffects(target.actor, [data]) ?? [];
  if (!ward) return;

  const updated = await documentUtils.setFlag(feature, "cat", "bastionOfLaw.ward", ward.uuid);
  if (!updated) {
    await documentUtils.deleteDocument(ward);
    return;
  }
  if (previous) await documentUtils.deleteDocument(previous);
  await MidiQOL.addCardNote(workflow, "律令之壁：" + foundry.utils.escapeHTML(target.name) + " 获得 " + dice + " 枚 d8。", {
    anchor: "bottom", key: "bastion-of-law.ward"
  });
}

async function reduceDamage({ document: ward, ditem, workflow, targetToken }) {
  const state = ward.flags.cat?.bastionOfLaw;
  if (!state?.dice || ditem.totalDamage <= 0 || (workflow.activity.hasAttack && !ditem.isHit) || openDiceDialogs.has(ward.uuid)) return;

  const { actorUtils, dialogUtils, documentUtils, queryUtils, workflowUtils } = cat.utils;
  const actor = targetToken.actor;
  if (actorUtils.hasAntimagic(actor)) return;
  const feature = await fromUuid(state.item);
  if (feature?.flags.cat?.bastionOfLaw?.ward !== ward.uuid || openDiceDialogs.has(ward.uuid)) return;

  openDiceDialogs.add(ward.uuid);
  try {
    const count = Number(await dialogUtils.numberDialog(ward.name, "选择为本次伤害消耗的屏障骰。", {
      label: "屏障骰", name: "dice", options: { min: 1, max: state.dice, step: 1 }
    }, { userId: queryUtils.firstOwner(actor, true) }));
    const current = await fromUuid(ward.uuid);
    const remaining = current?.flags.cat?.bastionOfLaw?.dice;
    if (!Number.isInteger(count) || count < 1 || !remaining || count > remaining ||
        feature.flags.cat?.bastionOfLaw?.ward !== ward.uuid) return;

    const roll = await new Roll(count + "d8").evaluate();
    const updated = await documentUtils.setFlag(current, "cat", "bastionOfLaw.dice", remaining - count);
    if (!updated) return;
    const before = ditem.totalDamage;
    workflowUtils.modifyDamageAppliedFlat(ditem, -roll.total);
    const prevented = before - ditem.totalDamage;
    await MidiQOL.addCardNote(workflow, "律令之壁：" + count + "d8 = " + roll.total + "，减免 " + prevented
      + " 点伤害，剩余 " + (remaining - count) + " 枚骰。", {
      anchor: "bottom", key: "bastion-of-law." + ward.id
    });
  } finally {
    openDiceDialogs.delete(ward.uuid);
  }
}

async function endWard({ document: feature }) {
  const uuid = feature.flags.cat?.bastionOfLaw?.ward;
  if (!uuid) return;
  const ward = await fromUuid(uuid);
  const { documentUtils } = cat.utils;
  if (ward) await documentUtils.deleteDocument(ward);
  await documentUtils.setFlag(feature, "cat", "bastionOfLaw.ward", null);
}

export const bastionOfLaw = {
  name: "律令之壁",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "itemRollFinished", macro: placeWard, priority: 50 },
    { pass: "targetDamageFlatReductions", macro: reduceDamage, priority: 50 }
  ],
  rest: [{ pass: "actorLong", macro: endWard, priority: 50 }]
};

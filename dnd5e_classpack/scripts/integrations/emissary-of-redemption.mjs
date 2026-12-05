const flag = "emissaryOfRedemption.excluded";

function excluded(feature) {
  return feature.flags.cat?.emissaryOfRedemption?.excluded ?? [];
}

async function exclude(feature, actors) {
  const previous = excluded(feature);
  const next = new Set(previous);
  for (const actor of actors) if (actor && actor.uuid !== feature.actor.uuid) next.add(actor.uuid);
  if (next.size !== previous.length) await cat.utils.documentUtils.setFlag(feature, "cat", flag, [...next]);
}

async function attacked({ document: feature, workflow }) {
  if (!workflow.attackRoll || workflow.aborted) return;
  await exclude(feature, workflow.targets.documents.map(token => token.actor));
}

async function castSpell({ document: feature, workflow }) {
  if (!workflow.aborted && workflow.item.type === "spell") {
    await exclude(feature, workflow.targets.documents.map(token => token.actor));
  }
}

async function dealtDamage({ document: feature, targetToken, ditem, workflow }) {
  if (ditem.totalDamage > 0 && (!workflow.activity.hasAttack || ditem.isHit)) await exclude(feature, [targetToken.actor]);
}

function protectedFrom(feature, workflow) {
  const attacker = workflow.actor;
  return attacker?.system.attributes?.hp && attacker.type !== "vehicle"
    && attacker.uuid !== feature.actor.uuid && !excluded(feature).includes(attacker.uuid);
}

function resist({ document: feature, ditem, workflow }) {
  if (!protectedFrom(feature, workflow) || ditem.totalDamage <= 0 || (workflow.activity.hasAttack && !ditem.isHit)) return;
  const types = new Set(ditem.calculatedDamages.filter(entry => entry.value > 0 && entry.type in CONFIG.DND5E.damageTypes
    && !entry.active?.type?.resistance && !entry.active?.absorption && !entry.active?.type?.absorption).map(entry => entry.type));
  if (types.size) cat.utils.workflowUtils.damageMultiplier(ditem, [...types].map(type => ({ type, multiplier: "resistance" })));
}

async function reflect({ document: feature, ditem, workflow }) {
  if (!protectedFrom(feature, workflow) || !workflow.activity.hasAttack || !ditem.isHit || !workflow.tokenDocument) return;
  const amount = Math.floor(ditem.totalDamage / 2);
  if (amount > 0) await cat.utils.workflowUtils.applyDamage([workflow.tokenDocument], amount, "radiant");
}

async function regain({ document: feature }) {
  if (excluded(feature).length) await cat.utils.documentUtils.setFlag(feature, "cat", flag, []);
}

export const emissaryOfRedemption = {
  name: "救赎使节",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "actorAttackRollComplete", macro: attacked, priority: 50 },
    { pass: "actorRollFinished", macro: castSpell, priority: 50 },
    { pass: "actorDamageComplete", macro: dealtDamage, priority: 700 },
    { pass: "targetDamagePercentReductions", macro: resist, priority: 50 },
    { pass: "targetDamageComplete", macro: reflect, priority: 750 }
  ],
  rest: [{ pass: "actorLong", macro: regain, priority: 50 }]
};

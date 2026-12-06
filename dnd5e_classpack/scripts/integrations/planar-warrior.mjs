async function markPlanarTarget({document: feature, workflow}) {
  const {documentUtils, effectUtils} = cat.utils;
  const [target] = workflow.targets.documents;
  if (workflow.aborted || !target?.actor) return;
  const template = feature.effects.find(effect => effect.flags.cat?.identifier === "planar-warrior-mark");
  const data = documentUtils.getEffectData(feature, template.id);
  data.flags.cat.planarTarget = target.uuid;
  const existing = feature.actor.effects.filter(effect => effect.flags.cat?.identifier === "planar-warrior-mark");
  const [effect] = await effectUtils.createEffects(feature.actor, [data]) ?? [];
  if (effect && existing.length) await documentUtils.deleteEmbeddedDocuments(feature.actor, "ActiveEffect", existing.map(effect => effect.id));
}

function rememberPlanarHit({document: mark, workflow}) {
  const {workflowUtils} = cat.utils;
  if (!workflowUtils.isAttackType(workflow, "weaponAttack")) return;
  const target = workflow.hitTargets.documents.find(target => target.uuid === mark.flags.cat.planarTarget);
  if (!target) return;
  workflowUtils.setWorkflowProperty(workflow, "planarWarrior", {target: target.uuid, mark: mark.uuid});
}

function planarBonus({document: mark, workflow, DamageBonus}) {
  const data = cat.utils.workflowUtils.getWorkflowProperty(workflow, "planarWarrior");
  const target = data?.mark === mark.uuid && workflow.hitTargets.documents.find(token => token.uuid === data.target);
  if (!target) return;
  const ranger = mark.parent.classes.ranger?.system.levels ?? 0;
  const bonus = new DamageBonus(mark, {formula: ranger >= 11 ? "2d8" : "1d8", type: "force", optional: false, maxTargets: 1});
  bonus.targets = [target];
  return bonus;
}

function convertPlanarDamage({document: mark, workflow, targetToken, ditem}) {
  const data = cat.utils.workflowUtils.getWorkflowProperty(workflow, "planarWarrior");
  if (data?.mark !== mark.uuid || data.target !== targetToken.uuid) return;
  if (!ditem.damages.some(entry => CONFIG.DND5E.damageTypes[entry.type] && entry.type !== "force")) return;
  const raw = ditem.damages.map(entry => CONFIG.DND5E.damageTypes[entry.type] ? {...entry, type: "force"} : entry);
  const buckets = MidiQOL.configSettings().singleDamageCalculation ? [raw]
    : Object.values(Object.groupBy(raw, entry => entry.midiCategory ?? "defaultDamage"));
  const damage = buckets.flatMap(entries =>
    targetToken.actor.calculateDamage(foundry.utils.deepClone(entries), foundry.utils.deepClone(ditem.options)) || []);
  const hp = targetToken.actor.system.attributes.hp;
  const heals = entry => entry.type === "healing" || entry.active?.absorption || entry.active?.type?.absorption;
  const totalDamage = Math.max(0, damage.filter(entry => !heals(entry) && !["temphp", "maximum", "vitality", "midi-none"].includes(entry.type))
    .reduce((sum, entry) => sum + entry.value, 0));
  const change = Math.trunc(totalDamage + damage.filter(heals).reduce((sum, entry) => sum + entry.value, 0));
  const maximum = Math.trunc(damage.filter(entry => entry.type === "maximum").reduce((sum, entry) => sum + entry.value, 0));
  const gainedTemp = damage.filter(entry => entry.type === "temphp").reduce((sum, entry) => sum + entry.value, 0);
  const tempDamage = Math.min(hp.temp ?? 0, Math.max(0, change));
  const hpDamage = Math.clamp(change - tempDamage, -hp.damage + maximum, hp.value - maximum);
  Object.assign(ditem, {damages: raw, calculatedDamages: damage, totalDamage, hpDamage, tempDamage,
    newHP: hp.value - hpDamage, newTempHP: Math.max((hp.temp ?? 0) - tempDamage, gainedTemp)});
}

async function spendPlanarMark({document: mark, workflow}) {
  const data = cat.utils.workflowUtils.getWorkflowProperty(workflow, "planarWarrior");
  if (data?.mark === mark.uuid && !workflow.aborted) await cat.utils.documentUtils.deleteDocument(mark);
}

export const planarWarrior = {
  name: "位面战士", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemRollFinished", macro: markPlanarTarget, priority: 150}]
};

export const planarWarriorMark = {
  name: "位面战士标记", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorAttackRollComplete", macro: rememberPlanarHit, priority: 170},
    {pass: "actorOptionalBonusDamage", macro: planarBonus, priority: 200},
    {pass: "actorDamage", macro: convertPlanarDamage, priority: 100},
    {pass: "actorRollFinished", macro: spendPlanarMark, priority: 220}]
};

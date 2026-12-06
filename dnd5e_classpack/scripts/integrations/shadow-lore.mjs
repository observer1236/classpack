function understandsCaster(caster, listener) {
  const casterLanguages = caster.system.traits?.languages;
  const listenerLanguages = listener.system.traits?.languages;
  if (!casterLanguages || !listenerLanguages) return true;
  if (casterLanguages.custom || listenerLanguages.custom) return true;
  return [...casterLanguages.value].some(language => listenerLanguages.value.has(language));
}

function checkLanguage({ document: feature, workflow }) {
  if (workflow.aborted || workflow.item.uuid !== feature.uuid) return;

  const caster = workflow.actor;
  const inaudible = CONFIG.specialStatusEffects.INAUDIBLE ?? "inaudible";
  const deafened = CONFIG.specialStatusEffects.DEAFENED ?? "deafened";
  for (const token of workflow.targets.documents) {
    const listener = token.actor;
    if (!listener) continue;
    if (caster.statuses.has(inaudible) || listener.statuses.has(deafened) || !understandsCaster(caster, listener)) {
      cat.utils.workflowUtils.grantRollModifier(workflow, "succeed", token.id, "shadow-lore", feature.name);
    }
  }
}

async function endCharm({ document: effect, workflow, ditem }) {
  if (workflow.aborted || effect.documentName !== "ActiveEffect") return;
  if (ditem && !(ditem.hpDamage > 0 || ditem.tempDamage > 0 || (ditem.oldHP === 0 && ditem.totalDamage > 0))) return;

  const { actorUtils, documentUtils, effectUtils } = cat.utils;
  const caster = effectUtils.getOriginActivitySync(effect)?.actor;
  const aggressor = workflow.actor;
  if (!caster || !aggressor) return;
  if (caster.uuid !== aggressor.uuid) {
    const token = workflow.tokenDocument;
    if (!token?.disposition) return;
    const ally = actorUtils.getTokens(caster).some(source => source.parent === token.parent && source.disposition === token.disposition);
    if (!ally) return;
  }
  await documentUtils.deleteDocument(effect);
}

async function endCharmFromSave(data) {
  const { document: effect, workflow } = data;
  if (!workflow.saveActivity?.save) return;
  const attempted = [...workflow.saves.documents, ...workflow.failedSaves.documents];
  if (attempted.some(token => token.actor?.uuid === effect.parent?.uuid)) await endCharm(data);
}

export const shadowLore = {
  name: "阴暗学识",
  rules: "2014",
  version: "1.0.0",
  roll: [
    { pass: "itemPreambleComplete", macro: checkLanguage, priority: 50 },
    { pass: "targetAttackRollComplete", macro: endCharm, priority: 50 },
    { pass: "targetSavesComplete", macro: endCharmFromSave, priority: 50 },
    { pass: "targetDamageComplete", macro: endCharm, priority: 50 }
  ]
};

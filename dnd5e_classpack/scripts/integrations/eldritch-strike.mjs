const identifier = "eldritch-strike";
const workflowKey = "eldritchStrike";

function sourceMarks(target, sourceUuid) {
  return target.effects.filter(effect => effect.flags.cat?.identifier === identifier
    && effect.system.origin?.actor === sourceUuid);
}

async function markHits({ document: feature, workflow }) {
  const { workflowUtils, effectUtils, documentUtils } = cat.utils;
  if (workflow.aborted || !workflowUtils.isAttackType(workflow, "weaponAttack")) return;

  const targets = new Set(workflow.hitTargets.documents.map(token => token.actor).filter(Boolean));
  if (!targets.size) return;
  const template = feature.effects.find(effect => effect.flags.cat?.identifier === identifier);
  if (!template) return;

  const sourceUuid = workflow.actor.uuid;
  const data = documentUtils.getEffectData(feature, template.id);
  data.system.origin.actor = sourceUuid;
  for (const target of targets) {
    const previous = sourceMarks(target, sourceUuid);
    const [created] = await effectUtils.createEffects(target, [foundry.utils.deepClone(data)]);
    if (created && previous.length) {
      await documentUtils.deleteEmbeddedDocuments(target, "ActiveEffect", previous.map(effect => effect.id));
    }
  }
}

function grantDisadvantage({ document: feature, workflow }) {
  if (workflow.aborted || workflow.saveItem?.type !== "spell" || !workflow.saveActivity?.save) return;

  const { workflowUtils } = cat.utils;
  const marked = [];
  for (const target of workflow.targets.documents) {
    if (!target.actor) continue;
    const effect = sourceMarks(target.actor, workflow.actor.uuid).find(effect => effect.active);
    if (!effect) continue;
    workflowUtils.grantRollModifier(workflow, "dis", target.id, identifier, feature.name);
    marked.push([target.uuid, effect.uuid]);
  }
  if (marked.length) workflowUtils.setWorkflowProperty(workflow, workflowKey, marked);
}

async function consumeMarks({ workflow }) {
  if (workflow.aborted) return;
  const { workflowUtils, documentUtils } = cat.utils;
  const marked = workflowUtils.getWorkflowProperty(workflow, workflowKey);
  if (!marked?.length) return;

  const effects = new Set(marked.filter(([targetUuid]) => workflow.saveRoll(targetUuid)).map(([, effectUuid]) => effectUuid));
  for (const uuid of effects) {
    const effect = await fromUuid(uuid);
    if (effect) await documentUtils.deleteDocument(effect);
  }
}

export const eldritchStrike = {
  name: "秘法打击",
  rules: "2014",
  version: "1.0.0",
  roll: [
    { pass: "actorAttackRollComplete", macro: markHits, priority: 200 },
    { pass: "actorPreambleComplete", macro: grantDisadvantage, priority: 200 },
    { pass: "actorSavesComplete", macro: consumeMarks, priority: 200 }
  ]
};
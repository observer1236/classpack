const symbiosis = "symbiotic-entity";
const haloDice = "@scale.circle-of-spores.halo-of-spores";

export function getSymbioticEffect(actor) {
  const effect = cat.utils.documentUtils.getEffectByIdentifier(actor, symbiosis);
  return effect?.active ? effect : undefined;
}

export function symbioticHalo(workflow) {
  const data = workflow.activity.toObject();
  data.damage.parts[0].custom.formula = haloDice + " + " + haloDice;
  cat.utils.workflowUtils.setActivity(workflow, data);
}

async function awakenSpores({document: feature, workflow}) {
  if (workflow.aborted || workflow.activity.identifier !== symbiosis) return;
  const {documentUtils, effectUtils, workflowUtils} = cat.utils;
  const actor = feature.actor;
  const amount = 4 * actor.classes.druid.system.levels;
  const before = workflowUtils.getWorkflowProperty(workflow, "symbioticEntity.initialTempHP");
  if (before > amount || actor.system.attributes.hp.temp > amount) return;
  if (actor.system.attributes.hp.temp < amount) {
    await documentUtils.update(actor, {"system.attributes.hp.temp": amount}, {classpackSymbioticEntity: true});
  }
  if (actor.system.attributes.hp.temp !== amount) return;
  const template = documentUtils.getEffectByIdentifier(feature, symbiosis);
  const old = getSymbioticEffect(actor);
  const data = documentUtils.getEffectData(workflow.activity, template.id);
  data.flags.cat.symbioticTempHP = amount;
  const [effect] = await effectUtils.createEffects(actor, [data]) ?? [];
  if (effect && old) await documentUtils.deleteDocument(old);
}

function rememberTempHP({document: feature, workflow}) {
  if (workflow.activity.identifier === symbiosis) {
    cat.utils.workflowUtils.setWorkflowProperty(workflow, "symbioticEntity.initialTempHP", feature.actor.system.attributes.hp.temp);
  }
}

async function endOnWildShape({document: feature, workflow}) {
  if (workflow.aborted || workflow.item.system.identifier !== "wild-shape") return;
  const effect = getSymbioticEffect(feature.actor);
  if (effect) await cat.utils.documentUtils.deleteDocument(effect);
}

function symbioticWeaponDamage({document: feature, workflow, DamageBonus}) {
  if (game.modules.get("chris-premades")?.active || !getSymbioticEffect(feature.actor)
    || !cat.utils.workflowUtils.isAttackType(workflow, "meleeWeaponAttack") || !workflow.hitTargets.count) return;
  return new DamageBonus(feature, {formula: "1d6", type: "necrotic", optional: false, allowCritical: true});
}

export function registerSymbioticTempHPReplacement() {
  Hooks.on("updateActor", async (actor, changes, options) => {
    if (!cat.utils.queryUtils.isTheGM() || options.classpackSymbioticEntity) return;
    const temp = foundry.utils.getProperty(changes, "system.attributes.hp.temp");
    if (!Number.isFinite(temp) || temp <= 0) return;
    const effect = getSymbioticEffect(actor);
    if (!effect) return;
    const previous = effect.flags.cat?.symbioticTempHP;
    if (previous === undefined || temp < previous) {
      await cat.utils.documentUtils.setFlag(effect, "cat", "symbioticTempHP", temp);
    } else if (temp > previous) await cat.utils.documentUtils.deleteDocument(effect);
  });
}

export const symbioticEntity = {
  name: "一体共生", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemPreambleComplete", macro: rememberTempHP, priority: 100},
    {pass: "itemRollFinished", macro: awakenSpores, priority: 150},
    {pass: "actorRollFinished", macro: endOnWildShape, priority: 100},
    {pass: "actorOptionalBonusDamage", macro: symbioticWeaponDamage, priority: 200}]
};

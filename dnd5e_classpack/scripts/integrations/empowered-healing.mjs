async function empower({ document: feature, workflow }) {
  const caster = workflow.tokenDocument;
  const actor = feature.actor;
  const { actorUtils, dialogUtils, documentUtils, queryUtils, rollUtils, tokenUtils, workflowUtils } = cat.utils;
  if (workflow.aborted || workflow.item.type !== "spell" || MidiQOL.checkIncapacitated(actor, false)) return;
  if (workflowUtils.getWorkflowProperty(workflow, "empoweredHealing")) return;

  const owner = actorUtils.getFirstToken(actor);
  if (workflow.actor !== actor && (!caster || !owner || tokenUtils.isEnemy(owner, caster)
      || !tokenUtils.isWithinDistance(owner, caster, 5))) return;
  const inCombat = Boolean(owner?.inCombat);
  const points = actor.identifiedItems.get("feat:font-of-magic")?.first();
  if (!points?.system.uses.value || (inCombat && !feature.system.uses.value)) return;

  const groups = [
    [workflow.damageRolls ?? [], "setDamageRolls"],
    [workflow.otherDamageRolls ?? [], "setOtherDamageRolls"],
    [workflow.bonusDamageRolls ?? [], "setBonusDamageRolls"]
  ];
  const entries = groups.flatMap(([rolls, setter]) => rolls.filter(roll => roll.options?.type === "healing")
    .map(roll => ({ roll, setter })));
  if (!entries.length) return;

  const rolls = entries.map(entry => entry.roll);
  const userId = queryUtils.firstOwner(actor, true);
  const selection = await dialogUtils.selectDie(rolls, feature.name, "花费 1 点术法点，选择要重骰的治疗骰。", {
    max: Number.MAX_SAFE_INTEGER, userId
  });
  if (!selection?.length || !points.system.uses.value || (inCombat && !feature.system.uses.value)) return;

  const costs = [{ _id: points.id, "system.uses.spent": points.system.uses.spent + 1 }];
  if (inCombat) costs.push({ _id: feature.id, "system.uses.spent": feature.system.uses.spent + 1 });
  const spent = await documentUtils.updateEmbeddedDocuments(actor, "Item", costs);
  if (spent?.length !== costs.length) return;

  await rollUtils.rerollDice(rolls, selection, "replace");
  const changed = new Set(selection.map(path => entries[Number(path.split(".")[0])]?.setter));
  for (const [bucket, setter] of groups) if (changed.has(setter)) await workflow[setter](bucket);
  workflowUtils.setWorkflowProperty(workflow, "empoweredHealing", true);
  await MidiQOL.addCardNote(workflow, "强效治疗：重骰了 " + selection.length + " 枚治疗骰，采用新结果。", {
    anchor: "bottom", key: "empowered-healing"
  });
}

export const empoweredHealing = {
  name: "强效治疗",
  version: "1.0.0",
  rules: "2014",
  roll: [
    { pass: "actorDamageRollComplete", macro: empower, priority: 225 },
    { pass: "sceneDamageRollComplete", macro: args => {
      if (args.document.actor !== args.workflow.actor) return empower(args);
    }, priority: 225 }
  ]
};

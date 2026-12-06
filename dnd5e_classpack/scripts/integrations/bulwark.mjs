import { isAllyInRangeWhoCanSeeOrHear } from "./fighter-feature-utils.mjs";

const cprRerolls = new WeakMap();

function correlateCprReroll({ actor, config, roll, saveId }) {
  const workflowId = config.midiOptions?.workflowId;
  if (!workflowId) return;
  const pending = cprRerolls.get(actor) ?? new Map();
  if (cat.utils.workflowUtils.getWorkflowProperty(config, "rerollSaveWithBonus")) {
    if (!["int", "wis", "cha"].includes(saveId)) return;
    pending.set(workflowId, { ability: saveId, confirmed: false });
    cprRerolls.set(actor, pending);
    return;
  }

  const use = pending.get(workflowId);
  pending.delete(workflowId);
  if (use?.confirmed && use.ability === saveId) roll.options.classpackIndomitable = true;
}

function finishCprIndomitable({ workflow }) {
  if (workflow.aborted || workflow.item.identifier !== "indomitable"
      || !workflow.item.flags.cat?.macros?.save?.some(macro =>
        macro.source === "chris-premades" && macro.identifier === "rerollSaveWithBonus")) return;
  const pending = cprRerolls.get(workflow.actor);
  if (pending?.size === 1) pending.values().next().value.confirmed = true;
}

async function extendIndomitable({ document: feature, workflow, sourceToken: fighter }) {
  if (!fighter || workflow.aborted || !workflow.saveActivity?.save
      || MidiQOL.checkIncapacitated(fighter.actor, false)) return;
  const own = workflow.saveRoll(fighter);
  const ability = own?.options.midiChosenId ?? own?.data.abilityId;
  if (!["int", "wis", "cha"].includes(ability) || !own.options.classpackIndomitable) return;

  const { dialogUtils, queryUtils } = cat.utils;
  const allies = workflow.failedSaves.documents.filter(target => isAllyInRangeWhoCanSeeOrHear(fighter, target) && workflow.saveRoll(target));
  if (!allies.length) return;
  const choice = await dialogUtils.selectTargetDialog(feature.name, "选择一名对同一效应豁免失败的盟友。", allies, {
    userId: queryUtils.firstOwner(fighter.actor, true)
  });
  const ally = choice?.result;
  if (!ally || !await dialogUtils.confirm(feature.name, "重掷这次豁免，并采用新的结果？", {
    userId: queryUtils.firstOwner(ally.actor, true)
  })) return;

  const original = workflow.saveRoll(ally);
  const roll = await original.reroll();
  const dc = original.options.target ?? workflow.saveActivity.save.dc.value;
  const saved = MidiQOL.checkRule("criticalSaves")
    ? !roll.isFumble && (roll.isCritical || roll.total >= dc)
    : roll.total >= dc;
  workflow.updateSaveFailSets(ally, saved);
  workflow.criticalSaves.delete(ally);
  workflow.fumbleSaves.delete(ally);
  if (roll.isCritical) workflow.criticalSaves.add(ally);
  if (roll.isFumble) workflow.fumbleSaves.add(ally);

  // Ask Midi to rebuild its own save row and roll metadata with the new result.
  const index = workflow.saveDisplayData.findIndex(entry => entry.id === ally.id);
  if (index >= 0) workflow.saveDisplayData.splice(index, 1);
  await workflow.buildSaveDisplayEntry(ally, roll, saved, dc, workflow.targetSaveDetails[ally.uuid]?.coverSaveBonus ?? 0);
  await workflow.displaySaves(workflow.whisperAttackCard);
}

export const bulwark = {
  name: "意志壁垒", rules: "2014", version: "1.0.0",
  save: [{ pass: "actorPost", macro: correlateCprReroll, priority: 700 }],
  roll: [
    { pass: "actorRollFinished", macro: finishCprIndomitable, priority: 100 },
    { pass: "targetSavesComplete", macro: extendIndomitable, priority: 200 }
  ]
};

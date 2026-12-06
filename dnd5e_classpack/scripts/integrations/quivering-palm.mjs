const scope = "dnd5e_classpack";
const mark = "quiveringPalmMark";

async function offerStrike({ document: feature, workflow }) {
  if (workflow.aborted || !workflow.activity.hasAttack
      || (workflow.activity.attack.type.classification !== "unarmed" && workflow.item.identifier !== "unarmed-strike")) return;
  const targets = workflow.hitTargets.documents;
  if (!targets.length) return;
  const { activityUtils, dialogUtils, itemUtils, queryUtils, workflowUtils } = cat.utils;
  const strike = itemUtils.getActivityByIdentifier(feature, "quivering-palm-strike");
  if (!activityUtils.checkCosts(strike)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  let target;
  if (targets.length === 1) {
    if (await dialogUtils.confirm(feature.name, "消耗 3 点气，击入劲力？", { userId })) [target] = targets;
  } else {
    target = (await dialogUtils.selectTargetDialog(feature.name, "选择击入劲力的目标。", targets, {
      userId, skipDeadAndUnconscious: false
    }))?.result;
  }
  if (target) await workflowUtils.completeActivityUse(strike, [target], {
    userId, spellSlot: false, options: { workflowOptions: { targetConfirmation: "none" } }
  });
}

async function checkMark({ document: feature, workflow }) {
  const action = workflow.activity.identifier;
  if (!["quivering-palm-end", "quivering-palm-release"].includes(action)) return;
  const uuid = feature.getFlag(scope, mark);
  const effect = uuid && await fromUuid(uuid);
  if (!effect?.active) {
    ui.notifications.warn("渗透劲：当前没有生效的劲力。");
    return true;
  }
  if (action === "quivering-palm-end" && workflow.targets.documents[0]?.actor?.uuid !== effect.parent.uuid) {
    ui.notifications.warn("渗透劲：请选择已被击入劲力的生物。");
    return true;
  }
  cat.utils.workflowUtils.setWorkflowProperty(workflow, "quiveringPalmMark", uuid);
}

async function useQuiveringPalm({ document: feature, workflow }) {
  if (workflow.aborted) return;
  const { documentUtils, itemUtils, workflowUtils } = cat.utils;
  const action = workflow.activity.identifier;
  const [target] = workflow.targets.documents;
  if (action === "quivering-palm-strike") {
    const marker = target?.actor.effects.find(effect => effect.active && effect.flags[scope]?.quiveringPalm
      && effect.system.origin?.activity === workflow.activity.uuid);
    if (!marker) return;
    const old = feature.getFlag(scope, mark);
    if (old === marker.uuid) return;
    const previous = old && await fromUuid(old);
    if (previous) await documentUtils.deleteDocument(previous);
    await documentUtils.setFlag(feature, scope, mark, marker.uuid);
    return;
  }
  const uuid = workflowUtils.getWorkflowProperty(workflow, "quiveringPalmMark");
  if (!uuid || feature.getFlag(scope, mark) !== uuid) return;
  const effect = await fromUuid(uuid);
  if (!effect?.active) return;
  if (action === "quivering-palm-end") {
    if (workflow.failedSaves.has(target)) {
      await documentUtils.update(effect.parent, { "system.attributes.hp.value": 0 });
    } else if (workflow.saves.has(target)) {
      const damage = itemUtils.getActivityByIdentifier(feature, "quivering-palm-damage");
      const result = await workflowUtils.syntheticActivityRoll(damage, [target], {
        spellSlot: false, options: { workflowOptions: { targetConfirmation: "none" } }
      });
      if (!result || result.aborted) return;
    } else return;
  }
  await documentUtils.deleteDocument(effect);
  if (!effect.parent.effects.has(effect.id) && feature.getFlag(scope, mark) === uuid) {
    await documentUtils.update(feature, { ["flags." + scope + ".-=" + mark]: null });
  }
}

export const quiveringPalm = {
  name: "渗透劲", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorRollFinished", macro: offerStrike, priority: 200 },
    { pass: "itemPreambleComplete", macro: checkMark, priority: 50 },
    { pass: "itemRollFinished", macro: useQuiveringPalm, priority: 50 }
  ]
};

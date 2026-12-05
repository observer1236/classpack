async function offerBanishment({ document: effect, workflow, targetToken: target, ditem }) {
  const { dialogUtils, documentUtils, queryUtils, workflowUtils } = cat.utils;
  if (!workflow.activity.hasAttack || !ditem.isHit || ditem.totalDamage <= 0) return;
  const item = workflow.actor.identifiedItems.get("feat:mortal-bulwark")?.first();
  const save = item?.system.activities.find(activity => activity.identifier === "mortal-bulwark-banishment");
  if (!save || target.actor.effects.some(entry => entry.active && entry.flags.cat?.identifier === "mortal-bulwark-immunity")) return;
  const used = workflowUtils.getWorkflowProperty(workflow, "mortalBulwarkTargets") ?? [];
  if (used.includes(target.uuid)) return;
  workflowUtils.setWorkflowProperty(workflow, "mortalBulwarkTargets", [...used, target.uuid]);
  const userId = queryUtils.firstOwner(workflow.actor, true);
  if (!await dialogUtils.confirm(item.name, "迫使 " + foundry.utils.escapeHTML(target.name) + " 进行放逐豁免？", { userId })) return;
  const result = await workflowUtils.syntheticActivityRoll(save, [target], {
    userId, spellSlot: false, options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
  if (!result || result.aborted) return;
  if (result.saves.documents.some(token => token.uuid === target.uuid)) {
    const template = item.effects.find(entry => entry.flags.cat?.identifier === "mortal-bulwark-immunity").toObject();
    delete template._id;
    template.system.origin = { activity: save.uuid };
    await documentUtils.createEmbeddedDocuments(target.actor, "ActiveEffect", [template]);
  } else if (result.failedSaves.documents.some(token => token.uuid === target.uuid)) {
    await MidiQOL.addCardNote(result, "若目标并非此位面的原住民，由 GM 将其放逐回原位面。", {
      anchor: "bottom", key: "mortal-bulwark-banishment." + target.id
    });
  }
}

export const mortalBulwark = {
  name: "尘世壁垒", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorDamageComplete", macro: offerBanishment, priority: 300 }]
};

async function useMantle({ document: feature, workflow }) {
  if (workflow.aborted) return;
  const { activity, tokenDocument: token, actor } = workflow;
  const { actorUtils, documentUtils, effectUtils } = cat.utils;
  const current = actor.effects.find(effect => effect.flags.cat?.whisperDisguise);
  if (activity.id === "dnd5eactivity000") {
    const [target] = workflow.targets.documents;
    const species = target?.actor?.system.details?.race?.system?.type?.value ??
      (target?.actor && actorUtils.typeOrRace(target.actor));
    if (!target?.actor?.statuses.has("dead") || !/humanoid|类人/i.test(species)) {
      ui.notifications.warn("低语光环：选择 30 尺内已经死亡的类人生物。");
      await workflow.refundConsumption();
      return;
    }
    await documentUtils.setFlag(feature, "cat", "whisperShadow", { name: target.name, img: target.texture.src });
  } else if (activity.id === "whisperContest01" && current) {
    const [observer] = workflow.targets.documents;
    if (!observer) return;
    const [deception] = await actor.rollSkill({ skill: "dec", rolls: [{ parts: ["5[低语光环]"] }] }) ?? [];
    if (!deception) return;
    const insight = feature.system.activities.get("whisperInsight01");
    const data = insight.toObject();
    data.check.dc.formula = String(deception.total + 1);
    const result = await cat.utils.workflowUtils.syntheticActivityDataRoll(data, feature, [observer], {
      spellSlot: false, consumeResources: false, options: { workflowOptions: { targetConfirmation: "none" } }
    });
    if (!result || result.aborted) return;
    await MidiQOL.addCardNote(workflow,
      result.saves.has(observer) ? "洞悉胜出，识破伪装。" : "洞悉未胜出，伪装未被识破。",
      { anchor: "bottom", key: "mantle-of-whispers" });
  } else if (activity.id === "dismissWhisper01") {
    if (current) await documentUtils.deleteDocument(current);
  } else if (activity.id === "donWhisper000001" && token) {
    const shadow = feature.getFlag("cat", "whisperShadow");
    if (!shadow) return;
    if (current) await documentUtils.deleteDocument(current);
    const data = documentUtils.getEffectData(feature, "whisperDisguise1");
    data.flags.cat.whisperDisguise = { token: token.uuid, old: { name: token.name, img: token.texture.src }, shadow };
    const created = await effectUtils.createEffects(actor, [data]);
    if (!created?.length) return;
    await documentUtils.update(token, { name: shadow.name, "texture.src": shadow.img });
    await documentUtils.update(feature, { "flags.cat.-=whisperShadow": null });
  }
}

async function restoreToken({ document: effect }) {
  const state = effect.flags.cat?.whisperDisguise;
  const token = state && await fromUuid(state.token);
  if (!token) return;
  const update = {};
  if (token.name === state.shadow.name) update.name = state.old.name;
  if (token.texture.src === state.shadow.img) update["texture.src"] = state.old.img;
  if (Object.keys(update).length) await cat.utils.documentUtils.update(token, update);
}

async function releaseShadow({ document: feature }) {
  if (feature.getFlag("cat", "whisperShadow")) await cat.utils.documentUtils.update(feature, { "flags.cat.-=whisperShadow": null });
}

export const mantleOfWhispers = {
  name: "低语光环", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemRollFinished", macro: useMantle, priority: 50 }],
  rest: [{ pass: "actorLong", macro: releaseShadow, priority: 50 }],
  effect: [{ pass: "deleted", macro: restoreToken, priority: 50 }]
};

async function commandAttack({ document: feature, workflow }) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const { item, tokenDocument: caster } = workflow;
  if (!caster || workflow.aborted || item.type !== "spell" || workflow.spellLevel < 1
      || !workflow.chatCard?.system.deltas?.actor?.some(delta => /^system\.spells\.(spell[1-9]|pact)\.value$/.test(delta.keyPath))) return;
  const allies = workflow.targets.documents.filter(token => token.actor !== caster.actor && token.disposition === caster.disposition
    && !actorUtils.hasUsedReaction(token.actor) && !MidiQOL.checkIncapacitated(token.actor, false));
  if (!allies.length) return;
  const casterUser = queryUtils.firstOwner(caster.actor, true);
  const ally = allies.length === 1 ? allies[0] : (await dialogUtils.selectTargetDialog(feature.name, "选择一名受该法术指定的盟友。",
    allies, { userId: casterUser }))?.result;
  if (!ally) return;

  const attacks = actorUtils.getEquippedWeapons(ally.actor).flatMap(item => item.system.activities.filter(activity =>
    activity.type === "attack" && activity.canUse && !activity.midiProperties?.automationOnly
    && workflowUtils.isAttackType({ activity }, "weaponAttack")));
  const enemies = caster.parent.tokens.filter(token => token.actor && tokenUtils.isEnemy(caster, token) && tokenUtils.canSee(caster, token)
    && attacks.some(activity => MidiQOL.checkActivityRange(activity, ally, [token], false).result !== "fail"));
  if (!enemies.length) return;
  const target = (await dialogUtils.selectTargetDialog(feature.name, "指定一名你能看见的攻击目标。",
    enemies, { userId: casterUser }))?.result;
  if (!target) return;

  const userId = queryUtils.firstOwner(ally.actor, true);
  const available = attacks.filter(activity => MidiQOL.checkActivityRange(activity, ally, [target], false).result !== "fail");
  const id = await dialogUtils.buttonDialog(feature.name, "使用反应对 " + foundry.utils.escapeHTML(target.name) + " 发动武器攻击？",
    available.map(activity => [activity.item.name + " · " + (activity.name || "攻击"), activity.uuid]), { userId });
  const attack = available.find(activity => activity.uuid === id);
  if (!attack || actorUtils.hasUsedReaction(ally.actor)) return;
  const data = attack.toObject();
  data.activation = { ...data.activation, type: "reaction", value: 1, override: true };
  data.target.affects = { ...data.target.affects, type: "creature", count: "1", choice: false };
  data.target.prompt = false;
  await workflowUtils.syntheticActivityDataRoll(data, attack.item, [target], {
    userId, spellSlot: false, fast: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

export const voiceOfAuthority = {
  name: "权威之音", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: commandAttack, priority: 100 }]
};

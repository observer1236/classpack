const activityIdentifier = "counterspell";
const stateNamespace = "dnd5e_classpack";

async function offerCounterspell({ document: spell, workflow, token }) {
  if (workflow.aborted || workflow.item?.type !== "spell" || workflow.damageOnly || !token) return;
  const { activity, workflowOptions } = workflow;
  if (activity.midiProperties?.automationOnly || activity.isOverTimeFlag || workflowOptions.isOverTime
      || (activity.flags.cat?.hidden && !activity.consumption.spellSlot)) return;
  const { actorUtils, activityUtils, automationUtils, dialogUtils, itemUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const immunity = String(token.actor.flags.cat?.FI?.counterspell).split(",");
  if (actorUtils.hasAntimagic(token.actor) || immunity.some(value => /^(1|true)$/i.test(value.trim()))) return;

  const components = workflow.item.system.properties;
  const visibleComponents = components.has("somatic") || components.has("material");
  if (!visibleComponents && !components.has("vocal")) return;
  const actor = spell.actor;
  if (actor.uuid === workflow.actor.uuid || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)
      || !itemUtils.canCast(spell)) return;

  const counter = itemUtils.getActivityByIdentifier(spell, activityIdentifier);
  const level = workflowUtils.getCastLevel(workflow);
  if (!counter || !Number.isInteger(level) || !activityUtils.checkCosts(counter)) return;
  const spellRestriction = actor.flags["midi-qol"]?.fail?.spell?.all;
  if (spellRestriction && await MidiQOL.evalCondition(spellRestriction,
      MidiQOL.createConditionData({ actor, activity: counter }), { errorReturn: false, async: true })) return;
  const reactor = actorUtils.getTokens(actor).find(candidate =>
    candidate.parent === token.parent && tokenUtils.isEnemy(candidate, token)
    && tokenUtils.isWithinDistance(candidate, token, 60) && tokenUtils.canSee(candidate, token)
    && (visibleComponents || !candidate.hasStatusEffect("deafened")));
  if (!reactor) return;
  if (await automationUtils.calledEvent("counterspellImmunity", token.actor, {
    canOverlap: true,
    data: { workflow, activity: counter, sourceToken: reactor, targetToken: token }
  })) return;

  const userId = queryUtils.firstOwner(actor, true);
  const casterName = foundry.utils.escapeHTML(dialogUtils.getTokenName(token));
  const answer = await dialogUtils.runDialog(userId, spell.name, `要反制 ${casterName} 正在施展的法术吗？`, [], "yesNo", {
    timer: true,
    timeLimit: MidiQOL.configSettings().reactionTimeout
  });
  if (!answer?.buttons || actorUtils.hasUsedReaction(actor)) return;

  const result = await workflowUtils.completeActivityUse(counter, [token], {
    userId,
    dialog: { configure: true },
    options: {
      configureDialog: true,
      ignoreUserTargets: true,
      workflowOptions: { targetConfirmation: "none", [stateNamespace]: { counterspell: { level, targetUuid: token.uuid } } }
    }
  });
  if (result?.aborted || !result?.workflowOptions?.[stateNamespace]?.counterspell?.success) return;
  workflowUtils.setWorkflowProperty(workflow, "keepConsumption", true);
  workflow.aborted = true;
  const concentrationId = workflow.concentrationId;
  if (concentrationId) await workflow.actor.endConcentration(concentrationId);
  await automationUtils.calledEvent("spellEndedByCounterOrDispel", actor, {
    data: { workflow: result, targetUuid: token.uuid }
  });
  return true;
}

function confirmTarget({ workflow }) {
  if (workflow.activity.identifier !== activityIdentifier || workflow.aborted) return;
  const state = workflow.workflowOptions[stateNamespace]?.counterspell;
  if (state) state.ready = workflow.targets.documents.some(target => target.uuid === state.targetUuid);
}

async function resolveCounterspell({ workflow }) {
  if (workflow.activity.identifier !== activityIdentifier || workflow.aborted || workflow.outcome === "invalid") return;
  const state = workflow.workflowOptions[stateNamespace]?.counterspell;
  if (!state?.ready) return;
  const { activityUtils, itemUtils, workflowUtils } = cat.utils;
  const level = workflowUtils.getCastLevel(workflow);
  if (!Number.isInteger(level)) return;

  let success = level >= state.level;
  let detail = "";
  if (!success) {
    const caster = workflow.tokenDocument;
    const check = itemUtils.getActivityByIdentifier(workflow.item, "counterspell-check");
    if (!check || !caster) return;
    const dc = 10 + state.level;
    const activityData = activityUtils.getCheckDCModifiedActivityData(check, dc);
    const ability = workflow.activity.spellcastingAbility;
    if (ability) activityData.check.ability = ability;
    const options = {
      ignoreUserTargets: true,
      workflowOptions: { targetConfirmation: "none", noProvokeReaction: true, [stateNamespace]: { counterspell: { ...state } } }
    };
    if (workflowUtils.getWorkflowProperty(workflow, "counterspell.disadvantage")) {
      workflowUtils.grantRollModifier(options, "dis", caster.id, "counterspell", workflow.item.name);
    }
    const result = await workflowUtils.syntheticActivityDataRoll(activityData, workflow.item, [caster], {
      userId: game.user.id, consumeResources: false, spellSlot: false, fast: false, options
    });
    const roll = result?.saveRoll?.(caster) ?? result?.tokenSaves?.[caster.uuid];
    if (result?.aborted || !Number.isFinite(roll?.total)) {
      await MidiQOL.addCardNote(workflow, "法术反制检定未完成。", { anchor: "bottom", key: "counterspell.result" });
      return;
    }
    success = result.saves.has(caster);
    detail = `（${roll.total} / DC ${dc}）`;
  }

  state.success = success;
  await MidiQOL.addCardNote(workflow, `法术反制${success ? "成功" : "失败"}${detail}`, {
    anchor: "bottom", key: "counterspell.result"
  });
}

export const counterspell = {
  name: "法术反制",
  rules: "2014",
  version: "1.0.0",
  roll: [
    { pass: "nearbyPreambleComplete", macro: offerCounterspell, distance: 60, dispositions: ["enemy"], thirdParty: true, canOverlap: true, priority: 10 },
    { pass: "itemPreambleComplete", macro: confirmTarget, priority: 1000 },
    { pass: "itemRollFinished", macro: resolveCounterspell, priority: 50 }
  ]
};

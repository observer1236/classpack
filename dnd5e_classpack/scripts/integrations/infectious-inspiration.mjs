const effectBinding = { source: "dnd5e_classpack", identifier: "unfailing-inspiration", rules: "2014" };
const tag = "classpackInspiration";

function bindSource({ document: feature, data }) {
  if (data.rules !== "2014") return;
  if (feature.identifier === "infectious-inspiration"
      && cat.utils.actorUtils.getItemByIdentifier(feature.actor, "unfailing-inspiration")) return;
  const macros = foundry.utils.deepClone(data.effectData.flags?.cat?.macros ?? {});
  for (const event of ["roll", "check", "skill", "save", "tool"]) {
    macros[event] = [
      ...(macros[event] ?? []).filter(entry => !(entry.source === "chris-premades" && entry.identifier === "bardic-inspiration-effect")),
      effectBinding
    ];
  }
  return { flags: { cat: { macros, classpackInspirationToken: data.sourceToken?.uuid } } };
}

function offerDie({ document: effect, D20Bonus }) {
  const formula = effect.flags["chris-premades"]?.bardicInspiration;
  if (!formula) return;
  return new D20Bonus(effect, { action: "special", actor: effect.actor, formula, phase: "preResult" }).withOnUse(async ({ bonus, workflow }) => {
    const sourceActor = bonus.activity.actor;
    const die = bonus.roll.terms.find(term => term.faces);
    if (die) die.options[tag] = effect.uuid;
    await cat.utils.automationUtils.calledEvent("useBardicInspiration", bonus.actor, {
      canOverlap: true,
      data: { bonus, workflow, roll: bonus.roll, sourceActor, targetActor: bonus.targetActor }
    });
  });
}

async function offerInfectious(feature, recipient, preferredBardToken) {
  const actor = feature.actor;
  const { actorUtils, activityUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const bard = actorUtils.getTokens(actor).find(token => token.uuid === preferredBardToken)
    ?? actorUtils.getFirstToken(actor);
  if (!bard || !recipient || bard.parent !== recipient.parent || !tokenUtils.isWithinDistance(bard, recipient, 60)
      || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const action = feature.system.activities.get("dnd5eactivity000");
  if (!activityUtils.checkCosts(action)) return;
  const deafened = CONFIG.specialStatusEffects.DEAFENED ?? "deafened";
  const inaudible = CONFIG.specialStatusEffects.INAUDIBLE ?? "inaudible";
  if (actor.statuses.has(inaudible)) return;
  const nearby = tokenUtils.findNearby(bard, 60, { includeIncapacitated: true })
    .filter(token => token.actor.uuid !== actor.uuid && token.actor.uuid !== recipient.actor.uuid
      && !token.actor.statuses.has(deafened));
  if (!nearby.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  const choice = await dialogUtils.selectTargetDialog(feature.name, "使用反应，将诗人激励给予另一名生物？", nearby, { userId });
  if (!choice?.result || actorUtils.hasUsedReaction(actor) || !activityUtils.checkCosts(action)) return;
  await workflowUtils.completeActivityUse(action, [choice.result], { userId, spellSlot: false });
}

async function resolveInspiration(effect, roll, success, recipient) {
  if (!roll?.terms.some(term => term.options?.[tag] === effect.uuid)) return;
  const { actorUtils, documentUtils, effectUtils } = cat.utils;
  const activity = effectUtils.getOriginActivitySync(effect);
  const source = activity?.actor;
  if (success === false && source && actorUtils.getItemByIdentifier(source, "unfailing-inspiration")) return;
  await documentUtils.deleteDocument(effect);
  const infectious = success && source && actorUtils.getItemByIdentifier(source, "infectious-inspiration");
  if (infectious) await offerInfectious(infectious, recipient, effect.flags.cat?.classpackInspirationToken);
}

async function finishAttack({ document: effect, workflow }) {
  if (workflow.aborted || !workflow.targets.count) return;
  await resolveInspiration(effect, workflow.attackRoll, workflow.hitTargets.count > 0 || workflow.hitTargetsEC.count > 0,
    workflow.tokenDocument);
}

async function finishWorkflowSave({ document: effect, workflow, sourceToken }) {
  if (!sourceToken || workflow.aborted) return;
  const roll = workflow.tokenSaves?.[sourceToken.uuid];
  const success = workflow.saves.has(sourceToken) ? true : workflow.failedSaves.has(sourceToken) ? false : undefined;
  await resolveInspiration(effect, roll, success, sourceToken);
}

async function finishCheck({ document: effect, config, roll, token }) {
  if (config.midiOptions?.workflowId || config.midiOptions?.saveActivityUuid) return;
  const success = roll.isSuccess ? true : roll.isFailure ? false : undefined;
  await resolveInspiration(effect, roll, success, token);
}

async function passInspiration({ workflow }) {
  if (workflow.aborted) return;
  const { actorUtils, workflowUtils } = cat.utils;
  const inspiration = actorUtils.getItemByIdentifier(workflow.actor, "bardic-inspiration");
  if (!inspiration) return ui.notifications.warn("传播鼓舞：角色缺少诗人激励。");
  const activity = inspiration.system.activities.find(entry => entry.type === "utility");
  if (!activity) return;
  await workflowUtils.completeActivityUse(activity, workflow.targets.documents, {
    spellSlot: false, consumeResources: false,
    config: { consume: { action: false, resources: false, spellSlot: false } },
    options: { proceedChecks: { checkBonusAction: false, checkReaction: false },
      workflowOptions: { targetConfirmation: "none" } }
  });
}

const bindOnGrant = [{ pass: "actorPreCreateBardicInspiration", macro: bindSource, priority: 100 }];
const d20 = [
  { pass: "actorOptionalBonus", macro: offerDie, priority: 300 },
  { pass: "actorPost", macro: finishCheck, priority: 800 }
];

export const infectiousInspiration = {
  name: "传播鼓舞", rules: "2014", version: "1.0.0",
  called: bindOnGrant,
  roll: [{ pass: "itemRollFinished", macro: passInspiration, priority: 50 }]
};
export const unfailingInspiration = {
  name: "不竭鼓舞", rules: "2014", version: "1.0.0",
  called: bindOnGrant,
  roll: [
    { pass: "actorOptionalBonusAttack", macro: offerDie, priority: 300 },
    { pass: "actorAttackRollComplete", macro: finishAttack, priority: 900 },
    { pass: "targetSavesComplete", macro: finishWorkflowSave, priority: 900 }
  ],
  check: d20, skill: d20, save: d20, tool: d20
};

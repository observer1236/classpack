const identifier = "restore-balance";

async function useRestoreBalance(feature, target) {
  const { activityUtils, actorUtils, dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const actor = feature.actor;
  const activity = feature.system.activities.find(entry => entry.type === "utility");
  const caster = actorUtils.getFirstToken(actor);
  if (!activity || !caster || !target || actorUtils.hasUsedReaction(actor) || actor.statuses.has("incapacitated")) return;
  if (caster.uuid !== target.uuid && (!tokenUtils.isWithinDistance(caster, target, 60) || !tokenUtils.canSee(caster, target))) return;
  if (!activityUtils.checkCosts(activity)) return;

  const userId = queryUtils.firstOwner(actor, true);
  const confirmed = await dialogUtils.confirm(feature.name, "使用反应，使 " + foundry.utils.escapeHTML(dialogUtils.getTokenName(target)) + " 的这次掷骰忽略优势和劣势？", { userId });
  if (!confirmed || actorUtils.hasUsedReaction(actor)) return;

  const used = await workflowUtils.syntheticActivityRoll(activity, [target], {
    userId, consumeResources: true, spellSlot: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none", noProvokeReaction: true } }
  });
  if (!used || used.aborted) return;
  if (!actorUtils.hasUsedReaction(actor)) await actorUtils.setReactionUsed(actor);
  return true;
}

function hasRollMode(tracker) {
  return Boolean(tracker.hasAdvantage) !== Boolean(tracker.hasDisadvantage);
}

function suppressRollMode(tracker, feature) {
  tracker.advantage.suppress(identifier, feature.name);
  tracker.disadvantage.suppress(identifier, feature.name);
}

async function attack({ document: feature, workflow }) {
  const tracker = workflow.tracker;
  if (!hasRollMode(tracker) || !await useRestoreBalance(feature, workflow.tokenDocument)) return;
  suppressRollMode(tracker, feature);
}

async function ability({ document: feature, actor, config, options, token }, type, rollId) {
  const midi = config.midiOptions ??= {};
  const choices = type === "skill" ? midi.rollSkills : type === "tool" ? midi.rollTools : midi.rollAbilities;
  if (!rollId || choices?.length > 1 || options.restoreBalance) return;

  const workflow = midi.workflow ?? (midi.workflowId && MidiQOL.Workflow.findWorkflow(midi.workflowId));
  const source = { ...midi, ...config.rolls?.[0]?.options, ...options, workflow };
  source.advantage ??= config.advantage ?? config.event?.advantage;
  source.disadvantage ??= config.disadvantage ?? config.event?.disadvantage;
  const previous = midi.advantageByChoice?.[rollId]?.tracker;
  let tracker = previous;
  if (!tracker) {
    if (type === "skill") tracker = await MidiQOL.computeSkillAdvantage(actor, rollId, source, undefined, config.ability);
    else if (type === "tool") tracker = await MidiQOL.computeToolAdvantage(actor, rollId, config.ability, source);
    else ({ tracker } = await MidiQOL.computeAbilityAdvantage(actor, type, rollId, source, undefined,
      config.isConcentration ? "concentration" : "ability"));
  }

  if (!hasRollMode(tracker) || !await useRestoreBalance(feature, token ?? cat.utils.actorUtils.getFirstToken(actor))) return;
  suppressRollMode(tracker, feature);
  midi.advantageByChoice = { ...midi.advantageByChoice, [rollId]: { tracker, hasAdvantage: false, hasDisadvantage: false } };
  midi.recomputeAdvantage = false;
  options.advantage = false;
  options.disadvantage = false;
  options.advantageMode = CONFIG.Dice.D20Roll.ADV_MODE.NORMAL;
  options.restoreBalance = true;
}

export const restoreBalance = {
  name: "归复平衡",
  version: "1.0.0",
  rules: "2014",
  roll: [{ pass: "sceneAttackRollConfig", macro: attack, priority: 900 }],
  check: [{ pass: "sceneSituational", macro: args => ability(args, "check", args.checkId), priority: 900 }],
  skill: [{ pass: "sceneSituational", macro: args => ability(args, "skill", args.skillId), priority: 900 }],
  save: [{ pass: "sceneSituational", macro: args => ability(args, "save", args.saveId), priority: 900 }],
  tool: [{ pass: "sceneSituational", macro: args => ability(args, "tool", args.toolId), priority: 900 }]
};

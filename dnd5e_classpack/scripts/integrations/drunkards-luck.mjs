async function pay(feature) {
  const action = feature.system.activities.find(activity => activity.identifier === "drunkards-luck")
    ?? feature.system.activities.find(activity => activity.type === "utility");
  const { activityUtils, dialogUtils, queryUtils } = cat.utils;
  if (!action || !activityUtils.checkCosts(action)) return false;
  const userId = queryUtils.firstOwner(feature.actor, true);
  if (!await dialogUtils.confirm(feature.name, "消耗 2 点气，抵消本次掷骰的劣势？", { userId })) return false;
  return Boolean(await action.consume({ consume: { action: false, resources: true, spellSlot: false } }, {}));
}

async function attack({ document: feature, workflow }) {
  const tracker = workflow.tracker;
  if (tracker.hasAdvantage || !tracker.hasDisadvantage || !await pay(feature)) return;
  tracker.disadvantage.suppress("drunkards-luck", feature.name);
}

async function ability({ document: feature, actor, config, options }, type, id) {
  const midi = config.midiOptions ??= {};
  const choices = type === "skill" ? midi.rollSkills : type === "tool" ? midi.rollTools : midi.rollAbilities;
  if (!id || choices?.length > 1) return;
  const source = { ...midi, ...config.rolls?.[0]?.options, ...options };
  source.workflow ??= midi.workflowId && MidiQOL.Workflow.findWorkflow(midi.workflowId);
  source.advantage ??= config.advantage ?? config.event?.advantage;
  source.disadvantage ??= config.disadvantage ?? config.event?.disadvantage;
  let tracker = midi.advantageByChoice?.[id]?.tracker;
  if (!tracker) {
    if (type === "skill") tracker = await MidiQOL.computeSkillAdvantage(actor, id, source, undefined, config.ability);
    else if (type === "tool") tracker = await MidiQOL.computeToolAdvantage(actor, id, config.ability, source);
    else ({ tracker } = await MidiQOL.computeAbilityAdvantage(actor, type, id, source, undefined,
      config.isConcentration ? "concentration" : "ability"));
  }
  if (tracker.hasAdvantage || !tracker.hasDisadvantage || !await pay(feature)) return;
  tracker.disadvantage.suppress("drunkards-luck", feature.name);
  midi.advantageByChoice = { ...midi.advantageByChoice, [id]: { tracker, hasAdvantage: false, hasDisadvantage: false } };
  midi.recomputeAdvantage = false;
  options.advantage = false;
  options.disadvantage = false;
  options.advantageMode = CONFIG.Dice.D20Roll.ADV_MODE.NORMAL;
}

export const drunkardsLuck = {
  name: "醉汉机运", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorAttackRollConfig", macro: attack, priority: 900 }],
  check: [{ pass: "actorSituational", macro: args => ability(args, "check", args.checkId), priority: 900 }],
  skill: [{ pass: "actorSituational", macro: args => ability(args, "skill", args.skillId), priority: 900 }],
  tool: [{ pass: "actorSituational", macro: args => ability(args, "tool", args.toolId), priority: 900 }],
  save: [{ pass: "actorSituational", macro: args => ability(args, "save", args.saveId), priority: 900 }]
};

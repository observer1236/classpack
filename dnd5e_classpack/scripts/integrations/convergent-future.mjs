const path = "system.attributes.exhaustion";
const flag = "flags.cat.convergentExhaustion";
const restMacros = "flags.cat.macros.rest";
const restBinding = { source: "dnd5e_classpack", identifier: "convergent-future", rules: "2014" };

function bindsRecovery(macro) {
  return macro.source === restBinding.source && macro.identifier === restBinding.identifier && macro.rules === restBinding.rules;
}

export function registerConvergentFuture() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    const floor = actor.flags.cat?.convergentExhaustion ?? 0;
    if (!floor || options.classpackConvergentRecovery) return;
    const flat = Object.hasOwn(changes, path);
    const next = flat ? changes[path] : foundry.utils.getProperty(changes, path);
    if (!Number.isFinite(next) || next >= floor || next >= actor.system.attributes.exhaustion) return;
    if (flat) changes[path] = floor;
    else changes.system = { ...changes.system, attributes: { ...changes.system.attributes, exhaustion: floor } };
  });
}

async function recoverAfterLongRest({ actor, result }) {
  const floor = actor.flags.cat?.convergentExhaustion ?? 0;
  if (!floor) return;
  const previous = result.clone?.system.attributes.exhaustion;
  const planned = result.updateData[path] ?? foundry.utils.getProperty(result.updateData, path);
  if (!Number.isFinite(previous) || !Number.isFinite(planned)
      || actor.system.attributes.exhaustion > Math.max(floor, planned)) return;
  const recovered = Math.min(floor, previous - planned);
  if (recovered <= 0) return;

  const remaining = floor - recovered;
  // The native rest already applied any decrease above the protected floor.
  const deferred = Math.max(0, Math.min(recovered, floor - planned));
  const updates = { [flag]: remaining };
  if (deferred) updates[path] = Math.max(remaining, actor.system.attributes.exhaustion - deferred);
  if (!remaining) {
    const other = (actor.flags.cat.macros?.rest ?? []).filter(macro => !bindsRecovery(macro));
    if (other.length) updates[restMacros] = other;
    else updates["flags.cat.macros.-=rest"] = null;
  }
  await cat.utils.documentUtils.update(actor, updates, { classpackConvergentRecovery: true });
}

const extremeOptions = [
  { value: "legal", label: "仅改骰值" },
  { value: "force", label: "允许反转成败" },
  { value: "skip", label: "不提示使用" }
];
const targetOptions = [
  { value: "allies", label: "自己及盟友" },
  { value: "enemies", label: "敌人" },
  { value: "any", label: "任意生物" }
];
const configuration = {
  allSucceed: {
    type: "select", category: "mechanics", default: "legal", label: "掷出 1 也会成功时",
    hint: "仅改骰值时，可将骰值改为 1，结果仍然成功。允许反转成败时，也可以降低总值，让这次掷骰失败。",
    options: extremeOptions
  },
  allFail: {
    type: "select", category: "mechanics", default: "legal", label: "掷出 20 也会失败时",
    hint: "仅改骰值时，可将骰值改为 20，结果仍然失败。允许反转成败时，也可以提高总值，让这次掷骰成功。",
    options: extremeOptions
  },
  successTargets: { type: "select", category: "mechanics", default: "allies", label: "指定成功的对象", options: targetOptions },
  failureTargets: { type: "select", category: "mechanics", default: "enemies", label: "指定失败的对象", options: targetOptions }
};

function resultChoices(feature, wizard, token, modifier, dc, critical, fumble) {
  const getConfig = key => cat.utils.automationUtils.getConfigValue(feature, key) ?? configuration[key].default;
  const sameActor = token.actor === wizard.actor;
  const neutral = wizard.disposition === 0 || token.disposition === 0;
  const relationship = sameActor ? "allies" : neutral ? "neutral"
    : cat.utils.tokenUtils.isEnemy(wizard, token) ? "enemies" : "allies";
  const success = Math.max(fumble + 1, Math.min(Math.ceil(dc - modifier), critical));
  const failure = success - 1;
  const extreme = success === 1 ? getConfig("allSucceed") : success > 20 ? getConfig("allFail") : null;
  if (extreme === "skip") return [];

  const choices = [
    { key: "success", outcome: "成功", targets: getConfig("successTargets"), die: success, total: dc },
    { key: "failure", outcome: "失败", targets: getConfig("failureTargets"), die: failure, total: dc - 1 }
  ];
  return choices.filter(choice => (choice.targets === "any" || choice.targets === relationship)
    && ((choice.die >= 1 && choice.die <= 20)
      || (extreme === "force" && (choice.key === "success" ? 20 > fumble : 1 < critical)))).map(choice => {
    const dieValue = Math.min(20, Math.max(1, choice.die));
    const forced = dieValue !== choice.die;
    return {
      key: choice.key,
      dieValue,
      adjustment: forced ? choice.total - modifier - dieValue : 0,
      label: forced ? "强制" + choice.outcome + "（总值 " + choice.total + "）" : choice.outcome + "（骰值 " + dieValue + "）"
    };
  });
}

async function chooseResult(feature, token, roll, dc, limits) {
  const { actorUtils, dialogUtils, documentUtils, queryUtils, tokenUtils } = cat.utils;
  const { actor } = feature;
  const term = roll?.terms.find(term => term.faces === 20);
  const die = term?.results.find(result => result.active);
  if (!token || !die || !Number.isFinite(dc) || roll.options.midiAutoResult || roll.options.classpackConvergentFuture
      || actorUtils.hasUsedReaction(actor) || MidiQOL.checkIncapacitated(actor, false)) return;
  const wizard = actorUtils.getFirstToken(actor);
  if (!wizard || (token.actor !== actor &&
      (!tokenUtils.isWithinDistance(wizard, token, 60) || !tokenUtils.canSee(wizard, token)))) return;

  const modifier = roll.total - (die.count ?? die.result);
  const critical = limits ? term.options.criticalSuccess ?? 20 : 21;
  const fumble = limits ? term.options.criticalFailure ?? 1 : 0;
  const choices = resultChoices(feature, wizard, token, modifier, dc, critical, fumble);
  if (!choices.length) return;
  const userId = queryUtils.firstOwner(actor, true);
  const selected = await dialogUtils.buttonDialog(feature.name, "改变这次掷骰并获得一级只能通过长休移除的力竭？",
    choices.map(choice => [choice.label, choice.key]), { userId });
  const choice = choices.find(entry => entry.key === selected);
  if (!choice || actorUtils.hasUsedReaction(actor)) return;

  const exhaustion = actor.system.attributes.exhaustion ?? 0;
  const max = CONFIG.DND5E.conditionTypes.exhaustion?.levels ?? 6;
  if (exhaustion >= max) return;
  const updates = { [path]: exhaustion + 1, [flag]: (actor.flags.cat?.convergentExhaustion ?? 0) + 1 };
  const registered = actor.flags.cat?.macros?.rest ?? [];
  if (!registered.some(bindsRecovery)) updates[restMacros] = [...registered, restBinding];
  const updated = await documentUtils.update(actor, updates);
  if (!updated) return;
  await actorUtils.setReactionUsed(actor);
  roll.options.classpackConvergentFuture = true;
  const { rollUtils } = cat.utils;
  const result = rollUtils.replaceD20(roll, choice.dieValue);
  if (choice.adjustment) return await rollUtils.addToRoll(result, choice.adjustment + "[收束未来]");
  return result;
}

async function attack({ document: feature, workflow }) {
  if (workflow.targets.count !== 1 || !workflow.tokenDocument) return;
  const [target] = workflow.targets.documents;
  const cover = cat.utils.tokenUtils.checkCover(workflow.tokenDocument, target, { activity: workflow.activity });
  if (cover >= 999) return;
  const roll = await chooseResult(feature, workflow.tokenDocument, workflow.attackRoll,
    target.actor.system.attributes.ac.value + cover, true);
  if (roll) await workflow.setAttackRoll(roll);
}

async function ability({ document: feature, actor, token, roll, saveId, config }) {
  // Midi adds Dexterity cover after CAT's result callback.
  if (saveId === "dex" && (config?.midiOptions?.workflowId || config?.midiOptions?.saveActivityUuid)) return;
  const dc = roll.options.target;
  if (dc == null || dc === "") return;
  return await chooseResult(feature, token ?? cat.utils.actorUtils.getFirstToken(actor), roll, Number(dc),
    Boolean(saveId && MidiQOL.checkRule("criticalSaves")));
}

async function sceneAbility(event) {
  if (event.actor !== event.document.actor) return await ability(event);
}

export const convergentFuture = {
  name: "收束未来", rules: "2014", version: "1.0.0",
  config: configuration,
  rest: [{ pass: "actorLong", macro: recoverAfterLongRest, priority: 50 }],
  roll: [
    { pass: "actorAttackRoll", macro: attack, priority: 810 },
    { pass: "sceneAttackRoll", macro: event => event.actor !== event.document.actor && attack(event), priority: 810, thirdParty: true }
  ],
  check: [{ pass: "actorBonus", macro: ability, priority: 110 },
    { pass: "sceneBonus", macro: sceneAbility, priority: 110, thirdParty: true }],
  save: [{ pass: "actorBonus", macro: ability, priority: 110 },
    { pass: "sceneBonus", macro: sceneAbility, priority: 110, thirdParty: true }],
  skill: [{ pass: "actorBonus", macro: ability, priority: 110 },
    { pass: "sceneBonus", macro: sceneAbility, priority: 110, thirdParty: true }],
  tool: [{ pass: "actorBonus", macro: ability, priority: 110 },
    { pass: "sceneBonus", macro: sceneAbility, priority: 110, thirdParty: true }]
};

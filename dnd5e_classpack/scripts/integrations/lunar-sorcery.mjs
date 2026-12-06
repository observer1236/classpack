const phases = {
  full: { name: "满月", spellUuid: "Compendium.dnd5e_classpack.spell.Item.6EjLIIN4ug7eSp4P" },
  new: { name: "朔月", spellUuid: "Compendium.dnd5e_classpack.spell.Item.PZQqlG5R6G24aWtm" },
  crescent: { name: "新月", spellUuid: "Compendium.dnd5e_classpack.spell.Item.f9cAcIAOPQ46mkf6" }
};
const activeFreeCasts = new Set();

async function setPhase(actor, phase) {
  const { documentUtils, effectUtils } = cat.utils;
  await documentUtils.setFlag(actor, "cat", "lunarPhase", phase);
  const previous = actor.effects.filter(effect => effect.flags.cat?.lunarEmpowerment);
  if (previous.length) await documentUtils.deleteEmbeddedDocuments(actor, "ActiveEffect", previous.map(effect => effect.id));
  const empowerment = actor.identifiedItems.get("feat:lunar-empowerment")?.first();
  const effect = empowerment?.effects.find(effect => effect.flags.cat?.lunarEmpowerment === phase && phase !== "full");
  if (effect) await effectUtils.createEffects(actor, [documentUtils.getEffectData(empowerment, effect.id)]);
}

async function choosePhase(feature) {
  const { actor } = feature;
  const { dialogUtils, queryUtils } = cat.utils;
  const entries = Object.entries(phases).map(([id, { name }]) => ({ id, name, img: feature.img }));
  const choice = await dialogUtils.selectDocumentDialog(feature.name, "选择月相。", entries, {
    userId: queryUtils.firstOwner(actor, true)
  });
  if (choice && phases[choice.id]) {
    await setPhase(actor, choice.id);
    return choice.id;
  }
}

async function restoreLunarCasting({ document: feature }) {
  if (feature.getFlag("cat", "lunarCastPhases")) {
    await cat.utils.documentUtils.update(feature, { "flags.cat.-=lunarCastPhases": null });
  }
  await choosePhase(feature);
}

async function freeLunarCast({ document: feature, workflow }) {
  if (workflow.aborted || activeFreeCasts.has(feature.uuid)) return;
  if (!feature.system.uses.value) return ui.notifications.warn("月之化身的免费施法次数已用完。");
  const { actor } = feature;
  const { dialogUtils, documentUtils, queryUtils, workflowUtils } = cat.utils;
  activeFreeCasts.add(feature.uuid);
  try {
    const phase = actor.getFlag("cat", "lunarPhase") || await choosePhase(feature);
    if (!phase) return;
    if (feature.getFlag("cat", "lunarCastPhases")?.includes(phase)) {
      return ui.notifications.warn("当前月相的免费施法次数已用完。");
    }

    const { name, spellUuid } = phases[phase];
    const known = actor.sourcedItems.get(spellUuid)?.find(spell =>
      spell.system.classIdentifier === "sorcerer" && !spell.getFlag("dnd5e", "cachedFor"));
    const spell = known ?? await fromUuid(spellUuid);
    if (!spell) return;
    const userId = queryUtils.firstOwner(actor, true);
    const choice = await dialogUtils.selectDocumentDialog(feature.name, "以" + name + "的力量免费施展此法术？", [spell], {
      userId, showSpellLevel: true
    });
    if (!choice || actor.getFlag("cat", "lunarPhase") !== phase || !feature.system.uses.value
        || feature.getFlag("cat", "lunarCastPhases")?.includes(phase)) return;

    const options = {
      userId, spellSlot: false, fast: false,
      config: { scaling: 0, spell: { slot: "spell1" } },
      options: { workflowOptions: { targetConfirmation: "always" } }
    };
    const cast = known ? await workflowUtils.completeItemUse(known, [], options)
      : await workflowUtils.syntheticItemDataRoll(spell.clone({
          "system.sourceItem": "class:sorcerer", "system.ability": "cha", "system.method": "spell", "system.prepared": 2
        }).toObject(), actor, [], options);
    if (!cast || cast.aborted) return;
    await documentUtils.update(feature, {
      "system.uses.spent": feature.system.uses.spent + 1,
      "flags.cat.lunarCastPhases": [...(feature.getFlag("cat", "lunarCastPhases") ?? []), phase]
    });
  } finally {
    activeFreeCasts.delete(feature.uuid);
  }
}

async function changePhase({ workflow }) {
  const phase = workflow.activity.flags.cat?.moonPhase;
  if (workflow.aborted || !phases[phase]) return;
  await setPhase(workflow.actor, phase);
  const phenomenon = workflow.actor.identifiedItems.get("feat:lunar-phenomenon")?.first();
  if (!phenomenon) return;
  const { activityUtils, dialogUtils, queryUtils } = cat.utils;
  const candidates = phenomenon.system.activities.filter(activity => activity.flags.cat?.moonPhase === phase
    && activityUtils.checkCosts(activity));
  if (!candidates.length) return;
  const userId = queryUtils.firstOwner(workflow.actor, true);
  const activity = await dialogUtils.selectDocumentDialog(phenomenon.name, "随这次月相转换使用月之异象？", candidates, { userId });
  if (!activity) return;
  await MidiQOL.completeActivityUse(activity, {
    consume: { action: false, resources: true, spellSlot: false },
    midiOptions: {
      asUser: userId,
      proceedChecks: { checkBonusAction: false },
      workflowOptions: { targetConfirmation: "always" }
    }
  });
}

async function toggleLight({ workflow }) {
  if (workflow.aborted || workflow.actor.getFlag("cat", "lunarPhase") !== "full") return;
  const token = workflow.tokenDocument;
  if (!token) return;
  const { documentUtils, effectUtils } = cat.utils;
  const old = workflow.actor.effects.find(effect => effect.flags.cat?.lunarEmpowerment === "full");
  if (old) return documentUtils.deleteDocument(old);
  const template = workflow.item.effects.find(effect => effect.flags.cat?.lunarEmpowerment === "full");
  const data = documentUtils.getEffectData(workflow.item, template.id);
  data.flags.cat.lunarLight = { token: token.uuid, bright: token.light.bright, dim: token.light.dim };
  await effectUtils.createEffects(workflow.actor, [data]);
  await documentUtils.update(token, { "light.bright": Math.max(token.light.bright, 10), "light.dim": Math.max(token.light.dim, 20) });
}

async function restoreLight({ document: effect }) {
  const state = effect.flags.cat?.lunarLight;
  if (!state) return;
  const token = await fromUuid(state.token);
  if (!token || token.light.bright !== Math.max(state.bright, 10) || token.light.dim !== Math.max(state.dim, 20)) return;
  await cat.utils.documentUtils.update(token, { "light.bright": state.bright, "light.dim": state.dim });
}

function fullMoonSkill({ document: feature, token, options, skillId }) {
  if (!token || !["inv", "prc"].includes(skillId)) return;
  const { actorUtils, distanceUtils, tokenUtils } = cat.utils;
  const glow = feature.actor.effects.find(effect => effect.active && effect.flags.cat?.lunarLight);
  const caster = actorUtils.getTokens(feature.actor).find(candidate => candidate.uuid === glow?.flags.cat.lunarLight.token);
  if (!caster || caster.parent !== token.parent
      || (caster.actor.uuid !== token.actor.uuid && (token.disposition === 0 || tokenUtils.isEnemy(caster, token)))) return;
  const light = canvas.effects.lightSources.get(caster.object?.sourceId);
  const point = token.getMovementOrigin();
  if (!light?.active || canvas.effects.testInsideDarkness(point) || !light.testPoint(point)) return;
  if (Math.hypot(point.x - light.data.x, point.y - light.data.y) > distanceUtils.convertDistance(canvas.scene, 10) * canvas.scene.dimensions.distancePixels) return;
  options.advantage = true;
}

function newMoonDefense({ document: feature, workflow, sourceToken: defender }) {
  if (!defender || !workflow.tokenDocument || !workflow.activity.hasAttack) return;
  const { tokenUtils } = cat.utils;
  if (!tokenUtils.isEnemy(defender, workflow.tokenDocument) || tokenUtils.getLightLevel(defender) !== "dark"
      || feature.actor.getFlag("cat", "lunarPhase") !== "new") return;
  workflow.tracker.disadvantage.add("lunar-empowerment", feature.name);
}

async function checkCrescentPassenger({ workflow }) {
  if (workflow.activity.flags.cat?.moonPhase !== "crescent") return;
  const caster = workflow.tokenDocument;
  if (!caster) return true;
  const { tokenUtils } = cat.utils;
  const passengers = workflow.targets.documents.filter(target => target.id !== caster.id);
  if (passengers.length <= 1 && passengers.every(target =>
    tokenUtils.isWithinDistance(caster, target, 5) && tokenUtils.canSee(caster, target))) return;
  ui.notifications.warn("月之异象：只能携带一名 5 尺内可见的自愿生物。");
  return true;
}

async function lunarFollowUp({ workflow }) {
  if (workflow.aborted || workflow.activity.flags.cat?.moonPhase !== "full") return;
  const { tokenDocument } = workflow;
  if (!tokenDocument) return;
  const { dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const nearby = tokenUtils.findNearby(tokenDocument, 30, { wallsBlock: false, includeIncapacitated: true });
  const userId = queryUtils.firstOwner(workflow.actor, true);
  const target = (await dialogUtils.selectTargetDialog(workflow.item.name, "选择一个恢复生命值的生物。", [tokenDocument, ...nearby], { userId }))?.result;
  if (!target) return;
  await workflowUtils.syntheticActivityRoll(workflow.item.system.activities.get("lunarFullHeal000"), [target], {
    userId, spellSlot: false, consumeResources: false, options: { workflowOptions: { targetConfirmation: "none" } }
  });
}

const discountedSchools = {
  full: ["abj", "div"],
  new: ["enc", "nec"],
  crescent: ["ill", "trs"]
};
const metamagicChoices = new Set([
  "careful-spell", "distant-spell", "extended-spell", "heightened-spell",
  "quickened-spell", "subtle-spell", "transmuted-spell", "twinned-spell"
]);
const metamagicCasts = new Map();
const spellMetamagic = new Map();

function watchMetamagic({ workflow }) {
  const { item, actor } = workflow;
  if (workflow.aborted || !metamagicChoices.has(item.identifier)
      || !item.flags.cat?.macros?.roll?.some(entry => entry.source === "chris-premades")) return;
  const pool = cat.utils.actorUtils.getItemByIdentifier(actor, "font-of-magic");
  if (!pool) return;
  const deltas = workflow.chatCard?.system.deltas?.item?.[pool.id];
  const paid = deltas?.some(delta => delta.keyPath === "system.uses.spent" && delta.delta > 0);
  if (!paid && item.identifier !== "twinned-spell") return;
  metamagicCasts.set(actor.uuid, { workflow, pool, spent: pool.system.uses.spent, paid });
}

function stopWatching({ workflow }) {
  if (metamagicCasts.get(workflow.actor.uuid)?.workflow === workflow) metamagicCasts.delete(workflow.actor.uuid);
}

async function discountMetamagic(boon, metamagic, spell, pool) {
  const actor = boon.actor;
  if (!boon.system.uses.value) return;
  const schools = discountedSchools[actor.getFlag("cat", "lunarPhase")];
  if (!schools?.includes(spell.system.school)) return;
  const { dialogUtils, documentUtils, queryUtils } = cat.utils;
  const name = foundry.utils.escapeHTML(spell.name);
  const option = foundry.utils.escapeHTML(metamagic.name);
  const userId = queryUtils.firstOwner(actor, true);
  if (!await dialogUtils.confirm(boon.name, "为「" + name + "」的「" + option + "」减免 1 点术法点？", { userId })) return;
  if (!boon.system.uses.value || pool.system.uses.spent < 1) return;
  await documentUtils.updateEmbeddedDocuments(actor, "Item", [
    { _id: boon.id, "system.uses.spent": boon.system.uses.spent + 1 },
    { _id: pool.id, "system.uses.spent": pool.system.uses.spent - 1 }
  ]);
}

async function lunarDiscount({ document: boon, workflow }) {
  const { actor, item } = workflow;
  if (workflow.aborted) return;
  const ongoing = spellMetamagic.get(actor.uuid);
  if (ongoing && ongoing.identifier === item.identifier) {
    const pool = cat.utils.actorUtils.getItemByIdentifier(actor, "font-of-magic");
    const deltas = pool && workflow.chatCard?.system.deltas?.item?.[pool.id];
    if (deltas?.some(delta => delta.keyPath === "system.uses.spent" && delta.delta > 0)) {
      await discountMetamagic(boon, item, ongoing.workflow.item, pool);
    }
    return;
  }
  const schools = discountedSchools[actor.getFlag("cat", "lunarPhase")];
  if (item.type !== "spell" || !schools?.includes(item.system.school)) return;
  const pending = metamagicCasts.get(actor.uuid);
  if (!pending || pending.offered || (!pending.paid && pending.pool.system.uses.spent <= pending.spent)) return;
  pending.offered = true;
  await discountMetamagic(boon, pending.workflow.item, item, pending.pool);
}

function watchSpellMetamagic(workflow, identifier) {
  if (workflow.aborted || workflow.item.type !== "spell") return;
  const option = cat.utils.actorUtils.getItemByIdentifier(workflow.actor, identifier);
  if (option?.flags.cat?.macros?.roll?.some(entry => entry.source === "chris-premades")) {
    spellMetamagic.set(workflow.actor.uuid, { workflow, identifier });
  }
}

function stopSpellMetamagic({ workflow }) {
  if (spellMetamagic.get(workflow.actor.uuid)?.workflow === workflow) spellMetamagic.delete(workflow.actor.uuid);
}

export const lunarBoons = {
  name: "月之恩泽", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorAttackRoll", macro: ({ workflow }) => watchSpellMetamagic(workflow, "seeking-spell"), priority: 790 },
    { pass: "actorAttackRoll", macro: stopSpellMetamagic, priority: 810 },
    { pass: "actorDamageRollComplete", macro: ({ workflow }) => watchSpellMetamagic(workflow, "empowered-spell"), priority: 40 },
    { pass: "actorDamageRollComplete", macro: stopSpellMetamagic, priority: 60 },
    { pass: "actorRollFinished", macro: watchMetamagic, priority: 10 },
    { pass: "actorRollFinished", macro: lunarDiscount, priority: 900 },
    { pass: "actorCleanup", macro: stopWatching, priority: 900 },
    { pass: "actorCleanup", macro: stopSpellMetamagic, priority: 900 }
  ]
};

export const lunarEmbodiment = {
  name: "月之化身", rules: "2014", version: "1.0.0",
  rest: [{ pass: "actorLong", macro: restoreLunarCasting, priority: 50 }],
  roll: [{ pass: "itemRollFinished", macro: freeLunarCast, priority: 50 }]
};
export const waxingAndWaning = {
  name: "阴晴圆缺", rules: "2014", version: "1.0.0",
  roll: [{ pass: "itemRollFinished", macro: changePhase, priority: 50 }]
};
export const lunarEmpowerment = {
  name: "月之赋能", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "itemRollFinished", macro: toggleLight, priority: 50 },
    { pass: "targetAttackRollConfig", macro: newMoonDefense, priority: 100 }
  ],
  skill: [{ pass: "sceneSituational", macro: fullMoonSkill, priority: 100 }],
  effect: [{ pass: "deleted", macro: restoreLight, priority: 50 }]
};
export const lunarPhenomenon = {
  name: "月之异象", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "itemPreambleComplete", macro: checkCrescentPassenger, priority: 100 },
    { pass: "itemRollFinished", macro: lunarFollowUp, priority: 50 }
  ]
};

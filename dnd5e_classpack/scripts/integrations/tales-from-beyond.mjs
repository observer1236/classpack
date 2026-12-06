const names = ["聪慧的动物", "著名决斗家", "挚友们", "逃亡者", "复仇者", "旅行者",
  "欺诈者", "鬼魅", "凶蛮恶汉", "巨龙", "天使", "夺魂"];

async function drawTale({ document: feature, workflow }) {
  const { documentUtils, dialogUtils, queryUtils } = cat.utils;
  const first = workflow.utilityRoll;
  if (!first || !names[first.total - 1]) return;
  let story = first.total;
  if (workflow.actor.identifiedItems.get("feat:mystical-connection")?.size) {
    const second = await new Roll(workflow.activity.roll.formula, workflow.activity.getRollData()).evaluate();
    await second.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: workflow.actor }),
      flavor: feature.name + " · 神秘连接"
    });
    const choices = second.total === first.total ? names.map((_, i) => i + 1) : [first.total, second.total];
    const docs = choices.map(id => ({ id: String(id), name: names[id - 1], img: feature.img }));
    const choice = await dialogUtils.selectDocumentDialog(feature.name, "选择一个故事。", docs, {
      userId: queryUtils.firstOwner(workflow.actor, true)
    });
    story = Number(choice?.id ?? first.total);
  }
  await documentUtils.setFlag(feature, "cat", "tale", story);
  await MidiQOL.addCardNote(workflow, "抽到的故事：" + names[story - 1], { anchor: "bottom", key: "tales-from-beyond" });
}

async function runAway(workflow, target) {
  const { actorUtils, dialogUtils, queryUtils, tokenUtils } = cat.utils;
  const title = "逃亡的故事";
  if (actorUtils.hasUsedReaction(target.actor)) return;
  const userId = queryUtils.firstOwner(target.actor, true);
  if (!await dialogUtils.confirm(title, "使用反应，传送至 30 尺内？", { userId })) return;
  const available = tokenUtils.findNearby(target, 30, { includeIncapacitated: true })
    .filter(token => !actorUtils.hasUsedReaction(token.actor) && tokenUtils.canSee(target, token));
  const limit = Math.min(available.length, Math.max(workflow.actor.system.abilities.cha.mod, 0));
  const selected = limit ? await dialogUtils.selectTargetDialog(title, "选择也可以使用反应传送的生物。", available, {
    type: "multiple", maxAmount: limit, userId
  }) : null;
  const first = await dnd5eClasspack.teleport(target, null, { range: 30, avoidOccupied: true, userId });
  if (first?.movement?.[target.id] !== true) return;
  await actorUtils.setReactionUsed(target.actor);
  for (const token of selected?.result ?? []) {
    if (actorUtils.hasUsedReaction(token.actor)) continue;
    const owner = queryUtils.firstOwner(token.actor, true);
    if (!await dialogUtils.confirm(title, "使用反应，传送至 30 尺内？", { userId: owner })) continue;
    const moved = await dnd5eClasspack.teleport(token, null, { range: 30, avoidOccupied: true, userId: owner });
    if (moved?.movement?.[token.id] === true) await actorUtils.setReactionUsed(token.actor);
  }
}

const tempPath = "system.attributes.hp.temp";

export function registerTravelerExpiry() {
  const getTemp = updates => updates[tempPath] ?? foundry.utils.getProperty(updates, tempPath);
  const findTraveler = actor => actor.effects.find(effect => effect.flags.cat?.identifier === "tale-traveler");
  Hooks.on("preUpdateActor", (actor, updates, options) => {
    const temp = getTemp(updates);
    if (temp == null || options.classpackTravelerGrant || !findTraveler(actor)) return;
    if (temp === 0 || temp > actor.system.attributes.hp.temp) options.classpackEndTraveler = true;
  });
  Hooks.on("updateActor", (actor, updates, options, userId) => {
    if (!options.classpackEndTraveler || userId !== game.user.id || getTemp(updates) == null) return;
    const effect = findTraveler(actor);
    if (effect) void cat.utils.documentUtils.deleteDocument(effect);
  });
}

async function grantTraveler(activity, token) {
  const roll = await new Roll("1@scale.bard.inspiration + @classes.bard.levels", activity.getRollData()).evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: activity.actor }), flavor: activity.name });
  const actor = token.actor;
  const { dialogUtils, documentUtils, effectUtils, queryUtils } = cat.utils;
  if (actor.system.attributes.hp.temp > 0 && !await dialogUtils.confirm(activity.name,
    "以 " + roll.total + " 点临时生命值替换现有的临时生命值？", { userId: queryUtils.firstOwner(actor, true) })) return;
  const update = await documentUtils.update(actor, { [tempPath]: roll.total }, { classpackTravelerGrant: true });
  if (!update) return false;
  const current = actor.effects.find(effect => effect.flags.cat?.identifier === "tale-traveler");
  if (!current) await effectUtils.createEffects(actor, [documentUtils.getEffectData(activity, "taleSpiritFx6000")]);
}

async function castDragon(activity, token) {
  const { distanceUtils, documentUtils, workflowUtils } = cat.utils;
  const scene = token.parent;
  const origin = token.getCenterPoint();
  const positionCone = ({ shape, position, preview }) => {
    shape.x = origin.x;
    shape.y = origin.y;
    if (position.x !== origin.x || position.y !== origin.y) {
      shape.rotation = Math.atan2(position.y - origin.y, position.x - origin.x) * 180 / Math.PI;
    }
    preview.document.updateSource({ shapes: [shape] });
    preview.renderFlags.set({ refreshShapes: true });
    return false;
  };
  const template = activity.target.template;
  const radius = distanceUtils.convertDistance(scene, Number(template.size)) * scene.dimensions.distancePixels;
  const preview = await canvas.regions.placeRegion({
    name: activity.name, color: game.user.color, levels: [token.level],
    displayMeasurements: true, highlightMode: "coverage",
    restriction: { enabled: true, type: "move" },
    elevation: { bottom: token.elevation, top: token.elevation + distanceUtils.convertDistance(scene, Number(template.size)) },
    shapes: [{ type: "cone", x: origin.x, y: origin.y, rotation: 0, radius, angle: CONFIG.MeasuredTemplate.defaults.angle }]
  }, { create: false, onMove: positionCone, allowRotation: false });
  if (!preview) return false;
  const data = preview.toObject();
  Object.assign(data.shapes[0], origin);
  const [region] = await documentUtils.createEmbeddedDocuments(scene, "Region", [data]) ?? [];
  if (!region) return false;
  try {
    const targets = scene.tokens.filter(candidate => candidate.id !== token.id && candidate.actor && candidate.testInsideRegion(region));
    if (!targets.length) return true;
    const result = await workflowUtils.syntheticActivityRoll(activity, targets, {
      spellSlot: false, consumeResources: false,
      config: { create: { measuredTemplate: false } },
      options: { workflowOptions: { templateUuid: region.uuid, noProvokeReaction: true, targetConfirmation: "none" } }
    });
    return Boolean(result && !result.aborted);
  } finally {
    if (scene.regions.has(region.id)) await documentUtils.deleteDocument(region);
  }
}

async function bestowTale({ document: feature, workflow }) {
  const story = feature.getFlag("cat", "tale");
  const [target] = workflow.targets.documents;
  if (!story || !target) return;
  const { dialogUtils, documentUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  const activity = feature.system.activities.find(entry => entry.identifier === "spirit-tale-" + story);
  if (story === 4) {
    await runAway(workflow, target);
  } else if (story === 6) {
    if (await grantTraveler(activity, target) === false) return;
  } else if (story === 10) {
    if (!await castDragon(activity, target)) return;
  } else if (activity) {
    let targets = [target];
    const userId = queryUtils.firstOwner(target.actor, true);
    if (story === 3) {
      const nearby = tokenUtils.findNearby(target, 5, { includeIncapacitated: true })
        .filter(token => tokenUtils.canSee(target, token));
      if (nearby.length) {
        const other = (await dialogUtils.selectTargetDialog(feature.name, "选择另一个获得临时生命值的生物。", nearby, { userId }))?.result;
        if (other) targets.push(other);
      }
    }
    if (story === 9) {
      const nearby = tokenUtils.findNearby(target, 30, { includeIncapacitated: true })
        .filter(token => tokenUtils.canSee(target, token));
      if (!nearby.length) return;
      const selected = await dialogUtils.selectTargetDialog(feature.name, "选择被震倒的生物。", nearby, {
        type: "multiple", maxAmount: nearby.length, userId
      });
      if (!selected?.result.length) return;
      targets = selected.result;
    }
    const resolution = await workflowUtils.syntheticActivityRoll(activity, targets, {
      spellSlot: false, consumeResources: false, options: { workflowOptions: { noProvokeReaction: true } }
    });
    if (!resolution || resolution.aborted) return;
    if (story === 11) {
      const curable = ["blinded", "deafened", "paralyzed", "petrified", "poisoned"];
      const conditions = target.actor.effects.filter(effect => effect.active && effect.statuses.size === 1
        && curable.some(status => effect.statuses.has(status)));
      if (conditions.length) {
        const selected = await dialogUtils.selectDocumentDialog(feature.name, "选择结束一个状态。", conditions, { userId });
        if (selected) await documentUtils.deleteDocument(selected);
      }
    }
  }
  await documentUtils.update(feature, { "flags.cat.-=tale": null });
}

async function useTales(data) {
  if (data.workflow.aborted) return;
  const identifier = data.workflow.activity.identifier;
  if (identifier === "draw-tale") await drawTale(data);
  if (identifier === "bestow-tale") await bestowTale(data);
}

async function clearTale({ document: feature }) {
  if (feature.getFlag("cat", "tale")) await cat.utils.documentUtils.update(feature, { "flags.cat.-=tale": null });
}

function originRollData(effect) {
  return cat.utils.effectUtils.getOriginActivitySync(effect)?.getRollData();
}

function cleverAnimal({ document: effect, config, D20Bonus }) {
  if (effect.flags.cat?.identifier !== "tale-clever-animal" || !["int", "wis", "cha"].includes(config.ability)) return;
  const data = originRollData(effect);
  if (!data?.scale?.bard?.inspiration) return;
  return new D20Bonus(effect, { formula: Roll.replaceFormulaData("1@scale.bard.inspiration", data), phase: "postResult" });
}

async function avenger({ document: effect, workflow, ditem }) {
  if (effect.flags.cat?.identifier !== "tale-avenger" || !ditem.isHit || !workflow.tokenDocument) return;
  const { workflowUtils } = cat.utils;
  if (!workflowUtils.isAttackType(workflow, "meleeAttack")) return;
  const data = originRollData(effect);
  if (!data?.scale?.bard?.inspiration) return;
  const roll = await new Roll("1@scale.bard.inspiration", data).evaluate();
  await workflowUtils.applyDamage([workflow.tokenDocument], roll.total, "force");
}

function phantom({ document: effect, workflow, DamageBonus }) {
  if (effect.flags.cat?.identifier !== "tale-phantom" || !workflow.activity.hasAttack || !workflow.hitTargets.count) return;
  const data = originRollData(effect);
  if (!data?.scale?.bard?.inspiration) return;
  const bonus = new DamageBonus(effect, { roll: new CONFIG.Dice.DamageRoll("1@scale.bard.inspiration", data),
    type: "necrotic", optional: false, maxTargets: 1, allowCritical: false });
  const target = workflow.hitTargets.documents[0];
  bonus.targets = [target];
  return bonus.withOnUse(async () => {
    const { documentUtils, effectUtils } = cat.utils;
    await effectUtils.createEffects(target.actor, [{
      name: "鬼魅", img: effect.img, type: "base", statuses: ["frightened"],
      duration: { units: "turns", value: null, expiry: "targetEnd" },
      system: { origin: { actor: workflow.actor.uuid } }
    }]);
    await documentUtils.deleteDocument(effect);
  });
}

const optionalCheck = [{ pass: "actorOptionalBonus", macro: cleverAnimal, priority: 250 }];
export const talesFromBeyond = {
  name: "彼岸故事", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "itemRollFinished", macro: useTales, priority: 50 },
    { pass: "targetDamageComplete", macro: avenger, priority: 300 },
    { pass: "actorOptionalBonusDamage", macro: phantom, priority: 150 }
  ],
  rest: [{ pass: "actorShort", macro: clearTale, priority: 50 }],
  check: optionalCheck, skill: optionalCheck, tool: optionalCheck
};

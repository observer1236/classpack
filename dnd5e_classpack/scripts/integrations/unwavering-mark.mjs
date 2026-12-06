import { chooseWeaponAttack, equippedWeaponAttacks } from "./fighter-feature-utils.mjs";

const markIdentifier = "unwavering-mark";
const stateKey = "unwaveringMark.retaliation";

function markSource(effect, scene) {
  const uuid = effect.flags.cat?.unwaveringMark?.sourceToken;
  const token = uuid && fromUuidSync(uuid);
  return token ?? scene.tokens.find(entry => entry.actor?.uuid === effect.system.origin?.actor);
}

function sourceDisabled(actor) {
  return actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED ?? "dead") || MidiQOL.checkIncapacitated(actor, false);
}

async function applyMark(feature, caster, target) {
  const { documentUtils, effectUtils } = cat.utils;
  const previous = target.actor.effects.filter(effect => effect.flags.cat?.identifier === markIdentifier);
  const template = feature.effects.find(effect => effect.flags.cat?.identifier === markIdentifier);
  if (!template) return;
  const data = documentUtils.getEffectData(feature, template.id);
  data.system.origin.actor = caster.actor.uuid;
  data.system.origin.item = feature.uuid;
  data.flags.cat.unwaveringMark = { sourceToken: caster.uuid };
  const [created] = await effectUtils.createEffects(target.actor, [data]) ?? [];
  if (created && previous.length) {
    await documentUtils.deleteEmbeddedDocuments(target.actor, "ActiveEffect", previous.map(effect => effect.id));
  }
}

async function markHits({ document: feature, workflow }) {
  const { tokenDocument: caster } = workflow;
  const { dialogUtils, queryUtils, tokenUtils, workflowUtils } = cat.utils;
  if (!caster || !workflowUtils.isAttackType(workflow, "meleeWeaponAttack") || workflow.aborted
      || sourceDisabled(feature.actor)) return;
  const hits = workflow.hitTargets.union(workflow.hitTargetsEC).documents.filter(token =>
    token.actor && tokenUtils.isEnemy(caster, token));
  if (!hits.length) return;
  const choice = await dialogUtils.selectTargetDialog(feature.name, "为命中的敌人加上印记？", hits, {
    type: "multiple", maxAmount: hits.length, userId: queryUtils.firstOwner(feature.actor, true)
  });
  for (const target of choice?.result ?? []) await applyMark(feature, caster, target);
}

// Condition changes use CAT. HP-only changes can happen without creating an effect.
const clearing = new WeakSet();

async function clearSourceMarks(actor) {
  if (!sourceDisabled(actor) || clearing.has(actor)) return;
  const { documentUtils } = cat.utils;
  const markedActors = new Map();
  for (const scene of game.scenes) {
    if (!scene.tokens.some(token => token.actor?.uuid === actor.uuid)) continue;
    for (const token of scene.tokens) {
      if (token.actor) markedActors.set(token.actor.uuid, token.actor);
    }
  }
  clearing.add(actor);
  try {
    for (const target of markedActors.values()) {
      const marks = target.effects.filter(effect => effect.flags.cat?.identifier === markIdentifier
        && effect.system.origin?.actor === actor.uuid);
      if (marks.length) await documentUtils.deleteEmbeddedDocuments(target, "ActiveEffect", marks.map(mark => mark.id));
    }
  } finally {
    clearing.delete(actor);
  }
}

export function registerUnwaveringMarkCleanup() {
  Hooks.on("updateActor", (actor, changes) => {
    const hp = changes.system?.attributes?.hp?.value ?? changes["system.attributes.hp.value"];
    if (hp === undefined || !cat.utils.queryUtils.isTheGM()
        || !cat.utils.actorUtils.getItemByIdentifier(actor, markIdentifier)) return;
    return clearSourceMarks(actor);
  });
}

function splitMixedAttack({ document: mark, workflow }) {
  const { activity, tokenDocument: attacker, targets } = workflow;
  if (!activity.hasAttack || activity.attacksEachTarget !== false || targets.count < 2 || !attacker) return;
  const source = markSource(mark, attacker.parent);
  if (!source || sourceDisabled(source.actor) || !cat.utils.tokenUtils.isWithinDistance(attacker, source, 5)) return;
  const includesSource = targets.documents.some(target => target.actor?.uuid === source.actor.uuid);
  const includesOther = targets.documents.some(target => target.actor?.uuid !== source.actor.uuid);
  if (!includesSource || !includesOther) return;
  const data = activity.toObject();
  data.attackRollPerTarget = "always";
  workflow.activity = cat.utils.activityUtils.syntheticActivity(data, workflow.item);
}

function hinderAttack({ document: mark, workflow }) {
  const attacker = workflow.tokenDocument;
  if (!attacker || !workflow.targets.count) return;
  const source = markSource(mark, attacker.parent);
  if (!source || attacker.parent !== source.parent || sourceDisabled(source.actor)
      || !cat.utils.tokenUtils.isWithinDistance(attacker, source, 5)) return;
  if (workflow.targets.documents.some(target => target.actor?.uuid === source.actor.uuid)) return;
  workflow.tracker.disadvantage.add(markIdentifier, mark.name);
}

function currentState(feature, combat) {
  const state = feature.flags.cat?.unwaveringMark?.retaliation;
  return state?.combat === combat.id ? state : { combat: combat.id, pending: [], ready: [] };
}

async function readyRetaliation({ document: mark, targetToken, ditem, workflow }) {
  const attacker = workflow.tokenDocument;
  if (!attacker) return;
  const source = markSource(mark, attacker.parent);
  const combat = source?.combatant?.combat;
  if (!combat?.started || !attacker || attacker.parent !== source.parent
      || targetToken.actor?.uuid === source.actor.uuid || ditem.totalDamage <= 0
      || (workflow.activity.hasAttack && !ditem.isHit) || sourceDisabled(source.actor)) return;
  const { actorUtils, documentUtils } = cat.utils;
  const feature = actorUtils.getItemByIdentifier(source.actor, markIdentifier);
  if (!feature) return;
  const state = currentState(feature, combat);
  if (!state.pending.includes(attacker.uuid)) {
    await documentUtils.setFlag(feature, "cat", stateKey, { ...state, pending: [...state.pending, attacker.uuid] });
  }
}

async function advanceTurn({ document: feature, combat }) {
  const state = currentState(feature, combat);
  if (state.ready.length || state.pending.length) {
    await cat.utils.documentUtils.setFlag(feature, "cat", stateKey, { ...state, ready: state.pending, pending: [] });
  }
}

async function endTurn({ document: feature, combat }) {
  const state = currentState(feature, combat);
  if (state.ready.length) await cat.utils.documentUtils.setFlag(feature, "cat", stateKey, { ...state, ready: [] });
}

async function endCombat({ document: feature, combat }) {
  if (feature.flags.cat?.unwaveringMark?.retaliation?.combat === combat.id) {
    await cat.utils.documentUtils.setFlag(feature, "cat", stateKey, null);
  }
}

async function chooseRetaliation({ document: feature, workflow }) {
  if (workflow.activity.identifier !== "unwavering-mark-special-attack") return;
  const source = workflow.tokenDocument;
  const combat = source?.combatant?.combat;
  const { dialogUtils, queryUtils, workflowUtils } = cat.utils;
  if (!combat?.started || !workflow.isTurn) return true;
  const available = equippedWeaponAttacks(feature.actor, "meleeWeaponAttack");
  const targets = currentState(feature, combat).ready.map(uuid => fromUuidSync(uuid)).filter(target =>
    target?.actor && target.parent === source.parent && available.some(attack =>
      MidiQOL.checkActivityRange(attack, source, [target], false).result !== "fail"));
  if (!targets.length) {
    ui.notifications.warn("坚定之印：本回合没有可发动特殊攻击的目标。");
    return true;
  }
  const userId = queryUtils.firstOwner(feature.actor, true);
  const target = targets.length === 1 ? targets[0]
    : (await dialogUtils.selectTargetDialog(feature.name, "选择特殊攻击的目标。", targets, { userId }))?.result;
  if (!target) return true;
  const selected = await chooseWeaponAttack(feature, available.filter(attack =>
    MidiQOL.checkActivityRange(attack, source, [target], false).result !== "fail"), userId);
  if (!selected) return true;
  workflowUtils.setWorkflowProperty(workflow, "unwaveringMark.attack", { activity: selected.uuid, target: target.uuid });
}

async function finishMarkUse({ document: feature, workflow }) {
  if (workflow.aborted) return;
  if (workflow.activity.identifier === "apply-unwavering-mark") {
    const [target] = workflow.targets.documents;
    if (workflow.tokenDocument && target?.actor) await applyMark(feature, workflow.tokenDocument, target);
    return;
  }
  const { workflowUtils } = cat.utils;
  const selection = workflowUtils.getWorkflowProperty(workflow, "unwaveringMark.attack");
  if (!selection) return;
  const activity = fromUuidSync(selection.activity);
  const target = fromUuidSync(selection.target);
  if (!activity || !target) return;
  const data = activity.toObject();
  data.activation = { ...data.activation, type: "special", value: null, override: true };
  data.target = { ...data.target, affects: { ...data.target.affects, type: "creature", count: "1", choice: false } };
  const workflowOptions = { targetConfirmation: "none", ignoreUserTargets: true };
  workflowUtils.setWorkflowProperty({ workflowOptions }, "unwaveringMark.retaliating", target.uuid);
  await workflowUtils.syntheticActivityDataRoll(data, activity.item, [target], {
    spellSlot: false, fast: false, options: { workflowOptions }
  });
}

function advantage({ document: feature, workflow }) {
  if (cat.utils.workflowUtils.getWorkflowProperty(workflow, "unwaveringMark.retaliating")) {
    workflow.tracker.advantage.add(markIdentifier, feature.name);
  }
}

async function bonusDamage({ workflow }) {
  const { rollUtils, workflowUtils } = cat.utils;
  const target = workflowUtils.getWorkflowProperty(workflow, "unwaveringMark.retaliating");
  if (!target || !workflow.hitTargets.union(workflow.hitTargetsEC).documents.some(hit => hit.uuid === target)) return;
  const first = workflow.damageRolls?.[0];
  const value = Math.floor(workflow.actor.classes.fighter.system.levels / 2);
  if (!first?.options.type || !value) return;
  const bonus = await rollUtils.damageRoll(String(value), workflow.activity, {
    workflow, type: first.options.type, properties: first.options.properties
  });
  await workflow.setDamageRolls([...workflow.damageRolls, bonus]);
}

export const unwaveringMark = {
  name: "坚定之印", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorAttackRollComplete", macro: markHits, priority: 220 },
    { pass: "itemPreambleComplete", macro: chooseRetaliation, priority: 100 },
    { pass: "itemRollFinished", macro: finishMarkUse, priority: 100 },
    { pass: "actorAttackRollConfig", macro: advantage, priority: 100 },
    { pass: "actorDamageRollBonuses", macro: bonusDamage, priority: 100 }
  ],
  effect: [
    { pass: "actorCreated", macro: ({ document }) => clearSourceMarks(document.actor), priority: 100 },
    { pass: "actorUpdated", macro: ({ document }) => clearSourceMarks(document.actor), priority: 100 }
  ],
  combat: [
    { pass: "actorTurnStart", macro: advanceTurn, priority: 100 },
    { pass: "actorTurnEnd", macro: endTurn, priority: 100 },
    { pass: "actorCombatEnd", macro: endCombat, priority: 100 }
  ]
};

export const unwaveringMarkEffect = {
  name: "坚定之印", rules: "2014", version: "1.0.0",
  roll: [
    { pass: "actorPreambleComplete", macro: splitMixedAttack, priority: 100 },
    { pass: "actorAttackRollConfig", macro: hinderAttack, priority: 100 },
    { pass: "actorDamageComplete", macro: readyRetaliation, priority: 800 }
  ]
};

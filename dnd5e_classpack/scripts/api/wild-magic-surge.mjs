import { firstOwner, MODULE_ID } from "./utils.mjs";
import { pointDistance, tokenCenter, tokenDocument } from "./geometry.mjs";
import { registerAdditionalSurgeHooks, surgeMagicMissile, surgeMeasurement, surgeMessage, useSurgeActivity } from "./wild-magic-outcomes.mjs";

import { recordAstralPosition, registerSurgeForms } from "./wild-magic-forms.mjs";

const spendingUses = new WeakSet();

async function spendUse(feature, activity) {
  const source = activity ?? feature;
  const uses = activity?.uses ?? feature.system.uses;
  if (!uses.value || spendingUses.has(source)) return false;

  spendingUses.add(source);
  try {
    const key = activity ? `system.activities.${activity.id}.uses.spent` : "system.uses.spent";
    const updated = await feature.update({ [key]: uses.spent + 1 });
    return Boolean(updated);
  } finally {
    spendingUses.delete(source);
  }
}

function rangeInScene(feet, scene = canvas.scene) {
  return dnd5e.utils.convertLength(feet, "ft", { to: scene.grid.units, strict: false, legacy: false }).value;
}

function creaturesWithin(source, feet) {
  if (!source || tokenDocument(source).parent !== canvas.scene) return [];
  const range = Number.isFinite(feet) ? rangeInScene(feet) : Infinity;
  return canvas.tokens.placeables.filter(token => {
    if (!["character", "npc"].includes(token.actor?.type)) return false;
    const distance = MidiQOL.getDistance(source, token, { wallsBlock: false });
    return distance >= 0 && distance <= range;
  });
}

async function applyEffect(automation, feature, token) {
  const caster = feature.actor;
  const effect = automation.effect ? feature.effects.get(automation.effect) : await fromUuid(automation.uuid);
  if (effect?.documentName !== "ActiveEffect") return;

  const { _id, _stats, _key, folder, ...data } = effect.toObject();
  data.system.origin.item = feature.uuid;
  if (automation.astral) {
    if (!game.users.activeGM) return surgeMessage(feature, "<p>狂野魔法浪涌：施法者遁入星界。请在施法者下回合结束时返回。</p>");
    if (!recordAstralPosition(data, tokenDocument(token))) return;
  }
  if (effect.type === "enchantment") {
    data.transfer = true;
    const previous = feature.effects.find(active => active.isAppliedEnchantment && active.name === effect.name);
    if (previous?.active) return previous.update({ start: previous.constructor.getEffectStart() });
    return feature.createEmbeddedDocuments("ActiveEffect", [data]);
  }
  if (data.flags?.[MODULE_ID]?.wildMagicSurgeExpires === "damage") {
    const macro = data.system.changes.find(change => change.key === "flags.midi-qol.onUseMacroName");
    macro.value = `ItemMacro.${feature.uuid},postDamageRoll`;
  }
  if (automation.closestCreature) {
    const nearest = creaturesWithin(token, Infinity)
      .filter(candidate => candidate.actor.uuid !== caster.uuid && !candidate.actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED))
      .map(candidate => ({ candidate, distance: MidiQOL.getDistance(token, candidate, { wallsBlock: false }) }))
      .sort((a, b) => a.distance - b.distance)[0]?.candidate;
    if (!nearest) return;
    data.system.origin.actor = nearest.actor.uuid;
    data.description += `<p>@UUID[${nearest.document.uuid}]</p>`;
  }
  if (data.flags?.[MODULE_ID]?.wildMagicSurgeTurnEffect === "light" && token) {
    const source = tokenDocument(token);
    data.flags[MODULE_ID].wildMagicSurgeLightToken = source.uuid;
    data.system.changes[0].value = rangeInScene(30, source.parent);
  }
  const inaudible = CONFIG.specialStatusEffects.INAUDIBLE;
  if (automation.inaudible && inaudible && CONFIG.statusEffects[inaudible]) data.statuses.push(inaudible);
  let targets = [caster];
  if (automation.range) {
    const nearby = creaturesWithin(token, automation.range);
    if (!nearby.length) return;
    targets = [...new Map(nearby.map(token => [token.actor.uuid, token.actor])).values()];
  }
  if (automation.random) {
    const choice = await new Roll(`1d${targets.length}`).evaluate();
    targets = [targets[choice.total - 1]];
  }
  if (automation.duration) {
    const duration = await new Roll(automation.duration).evaluate();
    await duration.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: caster }),
      flavor: `${effect.name} · ${foundry.utils.escapeHTML(targets[0].name)}`
    });
    data.duration.value = duration.total;
  }
  for (const target of targets) {
    if (target.isOwner) await target.createEmbeddedDocuments("ActiveEffect", [data]);
    else await MidiQOL.createEffects({ actorUuid: target.uuid, effects: [data] });
  }
}

function isDamageRoll(roll) {
  const type = roll.options.type;
  return Object.hasOwn(CONFIG.DND5E.damageTypes, type) && !Object.hasOwn(CONFIG.DND5E.healingTypes, type);
}

async function maximizeSpellDamage(workflow) {
  if (workflow.item.type !== "spell") return;
  const maximize = rolls => Promise.all(rolls.map(roll => isDamageRoll(roll)
    ? roll.reroll({ maximize: true }) : roll));
  if (workflow.damageRolls?.some(isDamageRoll)) {
    await workflow.setDamageRolls(await maximize(workflow.damageRolls));
  }
  if (workflow.otherDamageRolls?.some(isDamageRoll)) {
    await workflow.setOtherDamageRolls(await maximize(workflow.otherDamageRolls));
  }
}

function expireUsedSpellEffects(caster, workflow) {
  if (workflow.item.type !== "spell") return;
  const used = caster.effects.filter(effect => {
    if (!effect.active) return false;
    const expires = effect.getFlag(MODULE_ID, "wildMagicSurgeExpires");
    if (expires === "save") return workflow.hasSave;
    if (expires === "damage") {
      return workflow.damageRolls?.some(isDamageRoll) || workflow.otherDamageRolls?.some(isDamageRoll);
    }
    return false;
  });
  if (used.length) return caster.deleteEmbeddedDocuments("ActiveEffect", used.map(effect => effect.id));
}

async function recoverSpellSlot(caster) {
  const spentSlots = Object.entries(caster.system.spells).flatMap(([key, slot]) => {
    const level = key === "pact" ? Number(slot.level) : Number(/^spell([1-9])$/.exec(key)?.[1]);
    return level && slot.value < slot.max ? [{ key, level, slot }] : [];
  }).sort((a, b) => a.level - b.level);
  const lowest = spentSlots[0];
  if (lowest) await caster.update({ [`system.spells.${lowest.key}.value`]: lowest.slot.value + 1 });
}

async function applyResult(result, { feature, token, userId }) {
  const caster = feature.actor;
  const automation = result.getFlag(MODULE_ID, "wildMagicSurge");
  switch (automation?.type) {
    case "effect":
      return applyEffect(automation, feature, token);
    case "activity":
    case "summon":
      return useSurgeActivity(automation, { feature, token, nearby: automation.range ? creaturesWithin(token, automation.range) : [] });
    case "measurement":
      return surgeMeasurement(feature, automation.measurement);
    case "missile":
      return surgeMagicMissile(feature, token, creaturesWithin(token, 120), userId);
    case "note":
      return surgeMessage(feature, `<p>${automation.text ?? result.description}</p>`, automation.formula);
    case "spellSlot":
      return recoverSpellSlot(caster);
    case "teleport": {
      if (!token?.document) return;
      return dnd5eClasspack.teleport([token], token, {
        range: rangeInScene(automation.range),
        avoidOccupied: true,
        validityFunctions: [point => !token.checkCollision(point, { origin: token.document.getCenterPoint(), type: "sight", mode: "any" })]
      });
    }
    case "lightning": {
      const nearby = creaturesWithin(token, automation.range);
      if (!nearby.length) return;
      const [selected] = await dnd5eClasspack.dialogUtils.selectTargetDialog(
        feature.name, game.i18n.localize("Classpack.WildSurge.SelectLightningTargets"), nearby,
        { type: "multiple", maxAmount: 3, skipDeadAndUnconscious: false, userId }
      );
      if (!selected?.length) return;
      return MidiQOL.completeActivityUse(feature.system.activities.get(automation.activity), {
        consume: { resources: false, spellSlot: false, action: false },
        midiOptions: {
          targetUuids: selected.map(token => token.document.uuid),
          ignoreUserTargets: true,
          workflowOptions: { targetConfirmation: "none", autoRollDamage: "always", fastForwardDamage: true }
        }
      }, { configure: false });
    }
    case "healing": {
      const healing = await new Roll(automation.formula).evaluate();
      await healing.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: caster }),
        flavor: game.i18n.localize("Classpack.WildSurge.Healing")
      });
      await caster.applyDamage([{ value: healing.total, type: "healing" }]);
      break;
    }
    case "sorceryPoints":
      return caster.items.find(item => item.type === "feat" && item.system.identifier === "sorcery-points"
        && item.system.source?.rules === "2014")?.update({ "system.uses.spent": 0 });
  }
}

async function pickResult(table, caster, { repeat, userId }) {
  const draw = () => table.roll(repeat ? { roll: new Roll("1d98 + 2") } : {});
  const first = await draw();
  if (!first.results.length || !caster.items.some(item => item.type === "feat"
    && item.system.identifier === "controlled-chaos" && item.system.source?.rules === "2014")) return first;

  const second = await draw();
  if (!second.results.length) return first;
  const choices = [first, second];
  const descriptions = await Promise.all(choices.map(async draw => {
    const results = await Promise.all(draw.results.map(result => result.getHTML()));
    return `<div><strong>${draw.roll.total}</strong>${results.join("")}</div>`;
  }));
  const selected = await dnd5eClasspack.dialogUtils.buttonDialog(
    game.i18n.localize("Classpack.WildSurge.ControlledChaos"),
    descriptions.join(""),
    choices.map(({ roll }, index) => [String(roll.total), String(index)]), { userId }
  );
  return selected === "1" ? second : first;
}

async function rollSurge(feature, { token, tides, repeat = false, combat = game.combat, userId } = {}) {
  const caster = feature.actor;
  const inCombat = combat?.started && combat.combatants.some(combatant => combatant.actor?.uuid === caster.uuid);
  if (inCombat && !feature.system.uses.value) return;
  const turn = inCombat && repeat ? { round: combat.round, turn: combat.turn } : null;
  const table = await fromUuid(feature.getFlag(MODULE_ID, "wildMagicSurge"));
  if (table?.documentName !== "RollTable") return;
  const { roll, results } = await pickResult(table, caster, { repeat, userId });
  if (turn && (combat.round !== turn.round || combat.turn !== turn.turn)) return;
  if (!results.length || (inCombat && !await spendUse(feature))) return;

  await table.toMessage(results, { roll, messageData: { speaker: ChatMessage.getSpeaker({ actor: caster }) } });
  if (tides) await tides.update({ "system.uses.spent": 0 });
  for (const result of results) await applyResult(result, { feature, token, userId });
}

function activeTurnEffect(actor, kind) {
  return actor?.effects.find(effect => effect.getFlag(MODULE_ID, "wildMagicSurgeTurnEffect") === kind
    && effect.active && effect.duration.remaining > 0);
}

function repeatSurgeOnTurnStart(combatant, periods) {
  if (!game.user.isActiveGM || !periods.includes("turnStart")) return;
  const combat = combatant.combat;
  if (combat.current.combatantId !== combatant.id) return;
  const effect = activeTurnEffect(combatant.actor, "reroll");
  if (!effect) return;
  const feature = fromUuidSync(effect.system.origin.item);
  if (!feature) return;
  return rollSurge(feature, {
    token: combatant.token?.object ?? combatant.token, repeat: true, combat, userId: firstOwner(combatant.actor, true)
  });
}

async function blindOnTurnEnd(combat, previous, current) {
  if (!game.user.isActiveGM || !previous.combatantId
    || current.round < previous.round || (current.round === previous.round && current.turn <= previous.turn)) return;
  const combatant = combat.combatants.get(previous.combatantId);
  const target = combatant?.token;
  if (!target || combatant.isDefeated || !["character", "npc"].includes(target.actor?.type)) return;

  const scene = target.parent;
  let radius;
  for (const source of scene.tokens) {
    if (source.actor?.uuid === target.actor.uuid) continue;
    const glow = activeTurnEffect(source.actor, "light");
    if (!glow || glow.getFlag(MODULE_ID, "wildMagicSurgeLightToken") !== source.uuid) continue;
    radius ??= rangeInScene(5, scene);
    const distance = scene === canvas.scene && source.object && target.object
      ? MidiQOL.getDistance(source.object, target.object, { wallsBlock: false })
      : pointDistance(scene, tokenCenter(source), tokenCenter(target));
    if (distance < 0 || distance > radius + 1e-6) continue;

    // The combat has already advanced, but the effect begins on the turn that just ended.
    const start = {
      ...CONFIG.ActiveEffect.documentClass.getEffectStart(combat),
      round: previous.round, turn: previous.turn, combatant: combatant.id, initiative: combatant.initiative
    };
    const existing = target.actor.effects.find(effect => effect.getFlag(MODULE_ID, "wildMagicSurgeTurnEffect") === "blind");
    if (existing) {
      await existing.update({
        start, disabled: false, "duration.expired": false,
        "system.origin.actor": source.actor.uuid, "system.origin.item": glow.system.origin.item,
        "system.origin.effect": glow.uuid
      });
    } else {
      const effect = await fromUuid("Compendium.dnd5e_classpack.effects.ActiveEffect.wmGlowBlindness1");
      const { _id, _stats, _key, folder, ...data } = effect.toObject();
      data.start = start;
      Object.assign(data.system.origin, { actor: source.actor.uuid, item: glow.system.origin.item, effect: glow.uuid });
      await target.actor.createEmbeddedDocuments("ActiveEffect", [data]);
    }
    return;
  }
}

export function registerWildMagicSurgeTurnEffects() {
  Hooks.on("dnd5e.postCombatRecovery", repeatSurgeOnTurnStart);
  Hooks.on("combatTurnChange", blindOnTurnEnd);
  registerAdditionalSurgeHooks();
  registerSurgeForms();
}

export const wildMagicSurge = { spendUse, rollSurge, applyResult, maximizeSpellDamage, expireUsedSpellEffects };

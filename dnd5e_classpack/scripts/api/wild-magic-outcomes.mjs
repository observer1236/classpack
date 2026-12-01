import { MODULE_ID } from "./utils.mjs";
import { tokenDocument } from "./geometry.mjs";

const summonClock = "Compendium.dnd5e_classpack.effects.ActiveEffect.wmSummonClock001";
const specialDamage = new Set(["maximum", "vitality", "midi-none"]);
const isDamage = part => Object.hasOwn(CONFIG.DND5E.damageTypes, part.type) && !specialDamage.has(part.type)
  && !(part.active?.absorption || part.active?.type?.absorption);

export async function surgeMessage(feature, text, formula) {
  const speaker = ChatMessage.getSpeaker({ actor: feature.actor });
  if (!formula) return ChatMessage.create({ speaker, content: text });
  const roll = await new Roll(formula).evaluate();
  return roll.toMessage({ speaker, flavor: typeof text === "function" ? text(roll.total) : text });
}

async function cardNote(workflow, text, key) {
  const card = workflow?.chatCard;
  if (!card) return;
  return MidiQOL.addCardNote(card, `<p>${text}</p>`, {
    anchor: "bottom", key,
    whisper: card.blind ? game.users.filter(user => user.isGM).map(user => user.id) : card.whisper
  });
}

export async function useSurgeActivity(automation, { feature, token, nearby = [] }) {
  const activity = feature.system.activities.get(automation.activity);
  const source = tokenDocument(token);
  let targets;

  if (automation.target === "self") {
    if (!source) return;
    targets = [source];
  } else if (automation.target === "random") {
    if (!nearby.length) return;
    const roll = await new Roll(`1d${nearby.length}`).evaluate();
    targets = [tokenDocument(nearby[roll.total - 1])];
  } else if (automation.target === "area") {
    if (!nearby.length) return;
    targets = nearby.map(tokenDocument);
  }

  if ((automation.centered || automation.type === "summon") && !source) return;
  const gm = automation.type === "summon" || automation.outcome === "sheep" ? game.users.activeGM : null;
  if (automation.type === "summon" && !gm) {
    return surgeMessage(feature, "<p>狂野魔法浪涌的召唤由 GM 选定并放置。</p>");
  }
  if (automation.placementNote) await surgeMessage(feature, `<p>${automation.placementNote}</p>`);
  const workflow = await MidiQOL.completeActivityUse(activity.uuid, {
    consume: { resources: false, spellSlot: false, action: false },
    create: automation.type === "summon" ? { summons: true } : undefined,
    midiOptions: {
      asUser: gm?.id, targetUuids: targets?.map(target => target.uuid),
      ignoreUserTargets: true,
      workflowOptions: {
        targetConfirmation: "none", autoRollDamage: "always", fastForwardDamage: true
      }
    }
  }, { configure: automation.type === "summon" });

  if (automation.outcome === "drain" && workflow) await healFromSurgeDamage(feature, workflow, targets);
  return workflow;
}

export function drainDamage(rows) {
  let total = 0;
  for (const row of rows ?? []) {
    if (!row.wasHit) continue;
    const parts = row.calculatedDamages.filter(isDamage);
    const necrotic = parts.filter(part => part.midiCategory === "defaultDamage" && part.type === "necrotic" && part.value > 0)
      .reduce((sum, part) => sum + part.value, 0);
    total += Math.max(0, Math.min(necrotic, parts.reduce((sum, part) => sum + part.value, 0)));
  }
  return total;
}

async function healFromSurgeDamage(feature, workflow, targets) {
  const { autoApplyDamage } = MidiQOL.configSettings();
  const automatic = targets.filter(target => autoApplyDamage.includes("yes")
    && (autoApplyDamage !== "yesCardNPC" || target.actor.type === "npc"));
  const healing = Math.floor(automatic.reduce((sum, target) => sum + drainDamage(workflow.targetDamage?.[target.uuid]), 0));
  if (healing > 0) await feature.actor.applyDamage([{ value: healing, type: "healing" }]);
  const details = [];
  if (healing > 0) details.push(`已恢复 ${healing} 点生命值。`);
  if (automatic.length < targets.length) details.push("手动扣血的目标由 GM 结算对应回复。");
  if (details.length) await cardNote(workflow, details.join(""), "wild-surge-drain");
}

export function surgeMeasurement(feature, kind) {
  return surgeMessage(feature, total => {
    const increased = total % 2 === 0;
    if (kind === "height") return `狂野魔法浪涌：身高${increased ? "增加" : "减少"} ${total} 英寸。`;
    return `狂野魔法浪涌：年龄${increased ? "增加" : "减少"} ${total} 岁，最低降至 1 岁。`;
  }, "1d10");
}

export async function surgeMagicMissile(feature, token, candidates, userId) {
  const targets = candidates.filter(target => MidiQOL.canSee(token, target)
    && MidiQOL.computeCoverBonus(token, target) !== Infinity);
  if (!targets.length) return surgeMessage(feature, "<p>狂野魔法浪涌：5 环魔法飞弹。请选定射程内可见且无全掩护的目标，分配 7 枚飞弹。</p>");
  let allocation;
  do {
    [allocation] = await dnd5eClasspack.dialogUtils.selectTargetDialog("浪涌：魔法飞弹",
      "将 7 枚飞弹分配给可见的生物。", targets, { type: "number", maxAmount: 7, userId, skipDeadAndUnconscious: false });
    if (!allocation) return;
    const counts = allocation.map(entry => Number(entry.value));
    if (counts.every(count => Number.isInteger(count) && count > 0)
      && counts.reduce((total, count) => total + count, 0) === 7) break;
    ui.notifications.warn("需要分配恰好 7 枚飞弹。");
  } while (true);

  const original = await fromUuid("Compendium.dnd5e_classpack.spell.Item.q0FYQJX9EBseJ9KN");
  const spell = new CONFIG.Item.documentClass(original.toObject(), { parent: feature.actor });
  const roll = await new Roll("1d4 + 1").evaluate();
  await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: feature.actor }), flavor: "浪涌：5 环魔法飞弹（每枚伤害）" });
  const damage = allocation.map(({ document, value }) => {
    const target = document.documentName === "Token" ? document : tokenDocument(document);
    const totalDamage = hasMissileShield(target.actor) ? 0 : Number(value) * roll.total;
    return { token: target, totalDamage, damageDetail: [{ type: "force", value: totalDamage, properties: new Set(["mgc", "spell"]) }] };
  });
  return MidiQOL.applyTokenDamageMany(damage, spell);
}

const hasSurgeShield = actor => actor.effects.some(effect => effect.active && effect.getFlag(MODULE_ID, "wildMagicSurgeShield"));

function hasMissileShield(actor) {
  return hasSurgeShield(actor) || actor.effects.some(effect => {
    if (!effect.active) return false;
    const origin = effect.system.origin;
    const source = origin?.item ? fromUuidSync(origin.item)
      : origin?.activity ? fromUuidSync(origin.activity)?.item : null;
    return source?.type === "spell" && source.system.identifier === "shield";
  });
}

function screenMagicMissile(actor, damages, options) {
  if (!hasSurgeShield(actor)) return;
  const message = options.originatingMessage ?? (options.midi?.itemCardUuid && fromUuidSync(options.midi.itemCardUuid));
  const spell = message?.getAssociatedItem?.();
  if (spell?.type !== "spell" || spell.system.identifier !== "magic-missile") return;
  for (const part of damages) if (part.type === "force" && part.value > 0) part.value = 0;
}

async function removeSurgeCurse(workflow) {
  if (workflow.item?.type !== "spell" || workflow.item.system.identifier !== "remove-curse") return;
  for (const target of workflow.targets.documents) {
    const actor = target.actor;
    const effects = actor?.effects.filter(effect => effect.getFlag(MODULE_ID, "wildMagicSurgeCurse")).map(effect => effect.id);
    if (!effects?.length) continue;
    if (actor.isOwner) await actor.deleteEmbeddedDocuments("ActiveEffect", effects);
    else await MidiQOL.removeEffects({ actorUuid: actor.uuid, effects });
  }
}

function isolateSummon(activity, _profile, data) {
  if (activity.flags[MODULE_ID]?.wildMagicSurgeSummon) data.actorLink = false;
}

async function trackSummons(activity, _profile, tokens) {
  const kind = activity.flags[MODULE_ID]?.wildMagicSurgeSummon;
  if (!kind || !game.user.isActiveGM || !tokens.length) return;
  const original = await fromUuid(summonClock);
  const { _id, _key, _stats, folder, ...effect } = original.toObject();
  effect.system.origin.item = activity.item.uuid;
  effect.flags[MODULE_ID] = { wildMagicSurgeSummons: tokens.map(token => token.uuid) };
  await activity.actor.createEmbeddedDocuments("ActiveEffect", [effect]);
  if (kind === "flumph") {
    await Promise.all(tokens.map(token => token.actor.createEmbeddedDocuments("ActiveEffect", [{
      name: "狂野魔法浪涌：畏惧召唤者",
      img: CONFIG.statusEffects.frightened.img, type: "base", statuses: ["frightened"],
      transfer: false, system: { origin: { actor: activity.actor.uuid, item: activity.item.uuid } }
    }])));
  }
}

function dismissSummons(effect) {
  const uuids = effect.getFlag(MODULE_ID, "wildMagicSurgeSummons");
  if (!uuids || !game.user.isActiveGM) return;
  return Promise.all(uuids.map(uuid => fromUuidSync(uuid)?.delete()));
}

function notifyReincarnation(effect, actor = effect.parent) {
  if (!game.user.isActiveGM || actor?.documentName !== "Actor" || !actor.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) return;
  const reminder = actor.effects.find(entry => entry.active && entry.getFlag(MODULE_ID, "wildMagicSurgeReincarnate"));
  if (!reminder) return;
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }), whisper: ChatMessage.getWhisperRecipients("GM").map(user => user.id),
    content: "<p>狂野魔法浪涌触发 @UUID[Compendium.dnd5e_classpack.spell.Item.8Q1GXPGBXIdBOoqY]{转生术}。请为角色结算转生。</p>"
  }).then(() => reminder.delete());
}

export function registerAdditionalSurgeHooks() {
  Hooks.on("dnd5e.preCalculateDamage", screenMagicMissile);
  Hooks.on("midi-qol.postActiveEffects", removeSurgeCurse);
  Hooks.on("dnd5e.summonToken", isolateSummon);
  Hooks.on("dnd5e.postSummon", trackSummons);
  Hooks.on("updateActiveEffect", effect => {
    if (effect.duration.expired) return dismissSummons(effect);
    if (effect.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) return notifyReincarnation(effect);
  });
  Hooks.on("deleteActiveEffect", dismissSummons);
  Hooks.on("createActiveEffect", effect => {
    if (effect.statuses.has(CONFIG.specialStatusEffects.DEFEATED)) return notifyReincarnation(effect);
  });
}

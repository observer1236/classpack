import { MODULE_ID } from "./utils.mjs";
import { occupied, pointDistance, positionAtCenter, tokenCenter, tokenPosition } from "./geometry.mjs";
import { moveTokens } from "./movement.mjs";

const astralEffect = "wildMagicSurgeAstral";
const sheepEffect = "wildMagicSurgeSheep";
const sheepOverflow = "wildMagicSurgeSheepOverflow";
// Expiration and deletion can both notify listeners for the same effect.
const resolvedEffects = new WeakSet();

export function recordAstralPosition(data, token) {
  if (!token) return false;
  const { x, y, elevation, level } = tokenPosition(token);
  const position = { uuid: token.uuid, x, y, elevation, level, hidden: token.hidden };
  const combatant = token.combatant;
  const combat = combatant?.combat;
  if (combat?.started) {
    const turn = combat.turns.findIndex(entry => entry.id === combatant.id);
    position.combatId = combat.id;
    position.combatantId = combatant.id;
    position.returnRound = combat.round + Number(turn <= combat.turn);
  } else data.duration.value = 6;
  data.flags[MODULE_ID] = { [astralEffect]: position };
  return true;
}

function hideAstralToken(effect) {
  const position = effect.getFlag(MODULE_ID, astralEffect);
  if (!position || !game.user.isActiveGM || !effect.active) return;
  return fromUuidSync(position.uuid)?.update({ hidden: true });
}

function nearestReturnPosition(token, original) {
  const scene = token.parent;
  const grid = scene.grid;
  const astralTokens = new Set([token.id]);
  for (const other of scene.tokens) {
    if (other.hidden && other.actor?.effects.some(effect => effect.active && effect.getFlag(MODULE_ID, astralEffect)?.uuid === other.uuid)) {
      astralTokens.add(other.id);
    }
  }
  const free = position => {
    const size = token.getSize({ ...tokenPosition(token), ...position });
    const bounds = scene.dimensions.sceneRect;
    return bounds.contains(position.x, position.y)
      && position.x + size.width <= bounds.right && position.y + size.height <= bounds.bottom
      && !occupied(token, position, astralTokens);
  };
  if (free(original)) return original;

  const center = tokenCenter(token, original);
  const gridless = grid.type === CONST.GRID_TYPES.GRIDLESS;
  const start = gridless ? { i: 0, j: 0 } : grid.getOffset(center);
  const adjacent = ({ i, j }) => gridless
    ? [{ i: i - 1, j }, { i: i + 1, j }, { i, j: j - 1 }, { i, j: j + 1 }]
    : grid.getAdjacentOffsets({ i, j });
  const visited = new Set([`${start.i},${start.j}`]);
  let offsets = [start];
  for (let ring = 1; ring <= 10; ring++) {
    offsets = offsets.flatMap(adjacent).filter(({ i, j }) => {
      const key = `${i},${j}`;
      if (visited.has(key)) return false;
      visited.add(key);
      return true;
    });
    const candidates = offsets.map(offset => {
      const point = gridless ? { x: center.x + offset.j * grid.size, y: center.y + offset.i * grid.size }
        : grid.getCenterPoint(offset);
      return { ...positionAtCenter(token, { ...point, elevation: original.elevation }), level: original.level };
    }).filter(free);
    if (candidates.length) return candidates.sort((a, b) =>
      pointDistance(scene, center, tokenCenter(token, a)) - pointDistance(scene, center, tokenCenter(token, b)))[0];
  }
}

async function returnFromAstral(effect) {
  const position = effect.getFlag(MODULE_ID, astralEffect);
  if (!position || !game.user.isActiveGM) return;
  const { x, y, elevation, level, hidden } = position;
  const token = fromUuidSync(position.uuid);
  if (!token) return;
  const landing = nearestReturnPosition(token, { x, y, elevation, level });
  if (!landing) ui.notifications.warn("狂野魔法浪涌：未找到可返回的空位，请调整施法者的位置。");
  if (landing && Object.entries(landing).some(([key, value]) => token[key] !== value)) {
    await moveTokens(token.parent.id, [{ _id: token.id, ...landing }], { teleport: true, animate: false });
  }
  return token.update({ hidden });
}

async function transformOnFailedSave(workflow) {
  const transformId = workflow.activity?.flags[MODULE_ID]?.wildMagicSurgeTransform;
  if (!transformId || workflow.aborted || !workflow.tokenDocument || !workflow.failedSaves.has(workflow.tokenDocument)) return;
  if (!game.user.isActiveGM && game.users.activeGM) return;
  const activity = workflow.item.system.activities.get(transformId);
  const sheep = await fromUuid(activity.profiles[0].uuid);
  const token = workflow.tokenDocument;
  if (!sheep || token.parent !== canvas.scene) return;
  const updated = await token.actor.transformInto(sheep, activity.settings, { renderSheet: false });
  if (!updated) return;
  await token.parent.tokens.get(token.id).actor.createEmbeddedDocuments("ActiveEffect", [{
    name: activity.name, type: "base", img: sheep.img, transfer: false,
    duration: activity.duration.getEffectData(), flags: { [MODULE_ID]: { [sheepEffect]: token.uuid } }
  }]);
}

async function restoreSheepForm(effect, surplus) {
  const actor = effect.parent;
  if (!actor?.isPolymorphed) return;
  const token = fromUuidSync(effect.getFlag(MODULE_ID, sheepEffect));
  if (!actor.isToken && token && token.parent !== canvas.scene) {
    // The system restores linked Tokens on the current canvas only.
    const original = game.actors.get(actor.getFlag("dnd5e", "originalActor"));
    const { sight, detectionModes } = (await original.getTokenDocument()).toObject();
    const updates = token.parent.tokens.filter(entry => entry.actorId === actor.id).map(entry => ({
      ...entry.getFlag("dnd5e", "previousTokenData"), _id: entry.id,
      actorId: original.id, sight, detectionModes,
      "flags.dnd5e.-=isPolymorphed": null, "flags.dnd5e.-=previousTokenData": null, "flags.dnd5e.-=originalActor": null
    }));
    await token.parent.updateEmbeddedDocuments("Token", updates);
  }
  const restored = await actor.revertOriginalForm({ renderSheet: false });
  if (surplus > 0 && restored) await (restored.actor ?? restored).applyDamage(surplus);
}

function resolveSurgeEffect(effect, surplus) {
  const astral = effect.getFlag(MODULE_ID, astralEffect);
  const sheep = effect.getFlag(MODULE_ID, sheepEffect);
  if (!astral && !sheep) return;
  if ((astral || game.users.activeGM) ? !game.user.isActiveGM : !effect.parent.isOwner) return;
  if (resolvedEffects.has(effect)) return;
  resolvedEffects.add(effect);
  return astral ? returnFromAstral(effect) : restoreSheepForm(effect, surplus);
}

async function finishAstralTurn(combatant, round = Infinity) {
  const effect = combatant.actor?.effects.find(effect => {
    const position = effect.getFlag(MODULE_ID, astralEffect);
    return position?.combatId === combatant.combat.id && position.combatantId === combatant.id
      && position.returnRound <= round;
  });
  if (!effect || resolvedEffects.has(effect)) return;
  await resolveSurgeEffect(effect);
  return effect.delete();
}

export function registerSurgeForms() {
  Hooks.on("midi-qol.postCleanup", transformOnFailedSave);
  Hooks.on("createActiveEffect", hideAstralToken);
  Hooks.on("deleteActiveEffect", effect => resolveSurgeEffect(effect));
  Hooks.on("combatTurnChange", (combat, previous, current) => {
    if (!game.user.isActiveGM || !previous.combatantId
      || current.round < previous.round || (current.round === previous.round && current.turn <= previous.turn)) return;
    const combatant = combat.combatants.get(previous.combatantId);
    if (combatant) return finishAstralTurn(combatant, previous.round);
  });
  Hooks.on("deleteCombat", combat => {
    if (game.user.isActiveGM) return Promise.all(combat.combatants.map(combatant => finishAstralTurn(combatant)));
  });
  Hooks.on("deleteCombatant", combatant => {
    if (game.user.isActiveGM) return finishAstralTurn(combatant);
  });
  Hooks.on("updateActiveEffect", effect => {
    if (effect.duration.expired) return resolveSurgeEffect(effect);
  });
  Hooks.on("dnd5e.preApplyDamage", (actor, damage, updates) => {
    if (updates["system.attributes.hp.value"] !== 0 || damage <= 0) return;
    if (!actor.effects.some(effect => effect.active && effect.getFlag(MODULE_ID, sheepEffect))) return;
    const { value, temp } = actor.system.attributes.hp;
    const overflow = Math.floor(damage) - value - temp;
    if (overflow > 0) updates[`flags.${MODULE_ID}.${sheepOverflow}`] = overflow;
  });
  Hooks.on("updateActor", (actor, changes) => {
    if (changes.system?.attributes?.hp?.value !== 0) return;
    const effect = actor.effects.find(effect => effect.active && effect.getFlag(MODULE_ID, sheepEffect));
    if (effect) return resolveSurgeEffect(effect, changes.flags?.[MODULE_ID]?.[sheepOverflow]
      ?? changes[`flags.${MODULE_ID}.${sheepOverflow}`] ?? actor.getFlag(MODULE_ID, sheepOverflow));
  });
}

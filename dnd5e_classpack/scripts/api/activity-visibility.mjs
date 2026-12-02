import { MODULE_ID } from "./utils.mjs";

let activityVisibilityInstalled = false;
const hiddenByClasspack = activity => activity?.flags?.[MODULE_ID]?.hidden === true;

function isClassSpell(activity) {
  const actor = activity.actor;
  const spellLists = dnd5e.registry.spellLists;
  if (!actor || !spellLists.ready) return true;
  const lists = spellLists.forSpell(activity.spell.uuid);
  return [...lists].some(({ metadata }) => [...actor.items].some(item =>
    item.type === metadata.type && item.system.identifier === metadata.identifier
      && (item.type === "class" || item.type === "subclass")
  ));
}

function isOutsideClassSpellList(activity) {
  return activity?.flags?.[MODULE_ID]?.requiresClassSpell === true && !isClassSpell(activity);
}

function hiddenFromUse(activity) {
  return hiddenByClasspack(activity) || isOutsideClassSpellList(activity);
}

/** Persistently hide an activity from use and the item editor. Pass false to show it again. */
export async function hideActivity(activity, hidden = true) {
  const uuid = typeof activity === "string" ? activity : activity.uuid;
  if (game.user.isGM) return hideActivityOnGM(uuid, hidden);
  const socket = globalThis.dnd5eClasspack.socket;
  if (!socket) throw new Error("ClassPack activity visibility requires socketlib and an online GM.");
  return socket.executeAsGM("hideActivity", uuid, hidden);
}

export async function hideActivityOnGM(uuid, hidden = true) {
  if (!game.user.isGM) throw new Error("ClassPack activity visibility must execute on a GM client.");
  const activity = await fromUuid(uuid);
  await activity.update({ [`flags.${MODULE_ID}.hidden`]: hidden });
  return activity.uuid;
}

export function installActivityVisibility() {
  if (activityVisibilityInstalled || !globalThis.libWrapper) return false;
  const classes = new Set();
  for (const [type, { documentClass }] of Object.entries(CONFIG.DND5E.activityTypes)) {
    if (!documentClass || classes.has(documentClass)) continue;
    classes.add(documentClass);
    const target = `CONFIG.DND5E.activityTypes.${type}.documentClass.prototype`;
    libWrapper.register(MODULE_ID, `${target}.isHidden`, function (wrapped) {
      const hidden = wrapped();
      return hidden || hiddenFromUse(this);
    }, "WRAPPER");
    libWrapper.register(MODULE_ID, `${target}.canConfigure`, function (wrapped) {
      const configurable = wrapped();
      return configurable && !hiddenFromUse(this);
    }, "WRAPPER");
  }
  libWrapper.register(MODULE_ID, "dnd5e.applications.actor.CharacterActorSheet.prototype._prepareFavorites",
    async function (wrapped, ...args) {
      const favorites = await wrapped(...args);
      return favorites.filter(entry => entry.type !== "activity" || !hiddenFromUse(
        this.actor.items.get(entry.itemId)?.system.activities.get(entry.activityId)
      ));
    }, "WRAPPER");
  libWrapper.register(MODULE_ID, "CONFIG.DND5E.activityTypes.cast.documentClass.prototype.getSpellChanges",
    function (wrapped) {
      const changes = wrapped();
      const flags = this.flags?.[MODULE_ID];
      const midiActive = game.modules.get("midi-qol")?.active;
      if (flags?.sensorTargeting) {
        changes.push({ key: "activities[save].range.override", type: "override", value: false });
        if (midiActive) changes.push(
          { key: "activities[save].midiProperties.ignoreFullCover", type: "override", value: true },
          { key: "activities[save].midiProperties.targetMustBeSeen", type: "override", value: false }
        );
      }
      if (flags?.onlyCastEffect) {
        for (const type of ["utility", "save"]) {
          const effect = { _id: flags.onlyCastEffect, level: {} };
          if (type === "save") effect.onSave = false;
          changes.push({ key: `activities[${type}].effects`, type: "override", value: JSON.stringify([effect]) });
          if (midiActive) changes.push({ key: `activities[${type}].midiProperties.chooseEffects`, type: "override", value: false });
        }
      }
      if (flags?.hiddenSpellActivity) changes.push({
        key: `system.activities.${flags.hiddenSpellActivity}.flags.${MODULE_ID}.hidden`, type: "override", value: true
      });
      if (flags?.useCastRange) changes.push({ key: "activities[save].range.override", type: "override", value: false });
      if (flags?.fixedTeleportDestination) changes.push({
        key: "activities[utility].roll.formula", type: "override", value: ""
      });
      if (flags?.fixedCantripDamage) changes.push({
        key: "activities[attack].damage.parts", type: "override", value: JSON.stringify(flags.fixedCantripDamage)
      });
      if (flags?.summonProfiles) changes.push({
        key: "activities[summon].profiles", type: "override", value: JSON.stringify(flags.summonProfiles)
      });
      if (flags?.manualAreaTargets && midiActive) changes.push(
        { key: "activities[save].midiProperties.autoTargetAction", type: "override", value: "none" },
        { key: "activities[save].midiProperties.confirmTargets", type: "override", value: "always" }
      );
      return changes;
    }, "WRAPPER");
  // Cast.use starts the cached spell directly, so hide and reject the marked Casts before any charge is spent.
  Hooks.on("dnd5e.preUseLinkedSpell", activity => {
    if (isOutsideClassSpellList(activity)) return false;
  });
  activityVisibilityInstalled = true;
  return true;
}

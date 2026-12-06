async function chooseFeyConcentration({document: feature, activity, config}) {
  const spell = activity.item;
  if (spell.type !== "spell" || spell.identifier !== "summon-fey") return;
  const {dialogUtils, queryUtils} = cat.utils;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const choice = await dialogUtils.buttonDialog(feature.name, "选择这次施法的持续时间。", [
    ["维持专注（至多 1 小时）", "concentration"],
    ["无需专注（1 分钟）", "one-minute"]
  ], {userId});
  if (!choice) return true;
  const withoutConcentration = choice === "one-minute";
  const properties = [...spell.system.properties].filter(property =>
    property !== "material" && (!withoutConcentration || property !== "concentration"));
  const updates = {"system.properties": properties};
  if (withoutConcentration) {
    updates["system.duration"] = {units: "minute", value: "1", expiry: null};
    updates["system.activities." + activity.id + ".duration"] = {
      override: true, units: "minute", value: "1", concentration: false, expiry: null
    };
    config.concentration = {begin: false};
  }
  // Midi passes the item clone for this use to preTargeting.
  spell.updateSource(updates);
}

export const feyReinforcements = {
  name: "精宸所与", rules: "2014", version: "1.0.0",
  roll: [{pass: "actorPreTargeting", macro: chooseFeyConcentration, priority: 60}]
};

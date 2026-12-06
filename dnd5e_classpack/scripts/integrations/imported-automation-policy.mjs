export const CPR = "chris-premades";
export const GPS = "gambits-premades";
export const supportedRules = new Set(["2014", "2024"]);
const classpackAutomationSources = new Set(["dnd5e_classpack", "classpack-automation"]);

export function isPortent(item) {
  return item.type === "feat" && item.system?.identifier === "portent";
}

export function hasExternalAutomation(item) {
  const flags = item.flags ?? {};
  return Boolean((flags.cat?.automation && !classpackAutomationSources.has(flags.cat.automation.source))
    || flags["chris-premades"]?.info || flags[GPS]?.gpsUuid);
}

export function automationBindings({ flags = {}, system = {} }) {
  return {
    itemMacro: flags.dae?.macro?.command || flags.itemacro?.macro?.command || null,
    midiOnUse: flags["midi-qol"]?.onUseMacroName || null,
    midiOnUseParts: flags["midi-qol"]?.onUseMacroParts?.items ?? null,
    midiItemCondition: flags["midi-qol"]?.itemCondition || null,
    midiEffectCondition: flags["midi-qol"]?.effectCondition || null,
    catMacros: flags.cat?.macros ?? null,
    catGenericConfig: flags.cat?.genericConfig ?? null,
    classpack: flags.dnd5e_classpack ?? null,
    identifier: system.identifier ?? null
  };
}

export function builtInAutomation(item, { omitEffectId } = {}) {
  const reasons = [];
  if (classpackAutomationSources.has(item.flags?.cat?.automation?.source)) reasons.push("classpack-automation");
  const bindings = automationBindings(item);
  if (Object.entries(bindings).some(([key, value]) => key !== "identifier" && value
    && (typeof value !== "object" || Object.keys(value).length))) reasons.push("macro-or-module-config");
  if ((item.effects ?? []).some(effect => effect._id !== omitEffectId)) reasons.push("active-effects");
  const activities = Object.values(item.system?.activities ?? {});
  if (activities.some(activity => activity.macroData?.command || activity.behaviors?.length
    || activity.useConditionText || activity.effectConditionText
    || (activity.midiProperties?.triggeredActivityId && activity.midiProperties.triggeredActivityId !== "none")
    || activity.flags?.cat?.macros || activity.flags?.cat?.genericConfig
    || activity.midiProperties?.automationOnly || activity.effects?.length
    || ["cast", "enchant", "forward", "summon", "transform"].includes(activity.type))) reasons.push("custom-activity");
  if (Object.values(item.system?.advancement ?? {}).length) reasons.push("advancement");
  return reasons;
}

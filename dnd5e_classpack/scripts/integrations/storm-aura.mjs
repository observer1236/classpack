import { freezeTundraTarget } from "./raging-storm.mjs";
import { inStormAura, stormEnvironment, stormAuraItem } from "./storm-environment.mjs";
import { refreshStormShield } from "./shielding-storm.mjs";

const pulseIdentifier = "storm-aura";

async function useFreeAuraActivity(activity, targets = []) {
  const data = activity.toObject();
  data.activation = { type: "special", value: 0, override: true };
  data.flags.cat.hidden = false;
  await cat.utils.workflowUtils.syntheticActivityDataRoll(data, activity.item, targets, {
    spellSlot: false, consumeResources: false,
    options: { workflowOptions: { ignoreUserTargets: true, targetConfirmation: "none" } }
  });
}

async function startAura({ document: feature, data: { token } }) {
  if (stormAuraItem(feature.actor)?.id !== feature.id) return;
  const { itemUtils } = cat.utils;
  await itemUtils.unhideActivities(feature, [pulseIdentifier], { favorite: true });
  if (!token?.object) return;
  await useFreeAuraActivity(itemUtils.getActivityByIdentifier(feature, pulseIdentifier));
}

async function endAura({ document: feature, effect, updates }) {
  if (effect.flags.cat?.identifier !== "rage" || !effect.flags["chris-premades"]?.rage
    || (updates && effect.active)) return;
  if (feature.actor.effects.some(other => other.id !== effect.id && other.active
    && other.flags.cat?.identifier === "rage" && other.flags["chris-premades"]?.rage)) return;
  await cat.utils.itemUtils.rehideActivities(feature, [pulseIdentifier], { favorite: true });
}

export async function syncStormAuraAfterAdvancement({ actor }) {
  const rage = actor.effects.find(effect => effect.active && effect.flags.cat?.identifier === "rage"
    && effect.flags["chris-premades"]?.rage);
  if (!rage) return;
  const feature = stormAuraItem(actor);
  const { itemUtils } = cat.utils;
  if (feature) {
    const pulse = itemUtils.getActivityByIdentifier(feature, pulseIdentifier);
    if (!pulse?.flags.cat?.hidden) return;
    await itemUtils.unhideActivities(feature, [pulseIdentifier], { favorite: true });
  }
  const token = actor.token ?? actor.getActiveTokens(false, true)[0];
  await refreshStormShield(actor, token, rage);
}

async function selectAuraTargets({ document: feature, activity, config, token }) {
  if (activity.item.id !== feature.id) return;
  const environment = stormEnvironment(feature.actor);
  if (activity.identifier !== pulseIdentifier) return;
  if (stormAuraItem(feature.actor)?.id !== feature.id) return true;
  if (environment === "tundra") return;
  if (!token?.object) return true;

  const { dialogUtils, queryUtils, tokenUtils } = cat.utils;
  const desert = environment === "desert";
  let targets = token.parent.tokens.filter(target => target.actor && target !== token
    && inStormAura(token, target) && (desert || tokenUtils.canSee(token, target)));
  if (!targets.length) return true;
  if (!desert) {
    const selected = await dialogUtils.selectTargetDialog(feature.name, "选择承受闪电伤害的生物。", targets, {
      skipDeadAndUnconscious: false, userId: queryUtils.firstOwner(feature.actor, true)
    });
    if (!selected?.result) return true;
    targets = [selected.result];
  }

  config.midiOptions.targetsToUse = new Set(targets);
  config.midiOptions.workflowOptions.targetConfirmation = "none";
}

async function finishTundraAura({ document: feature, workflow, token }) {
  if (workflow.item.id !== feature.id || workflow.activity.identifier !== pulseIdentifier
    || workflow.aborted || !token || feature.system.identifier !== "storm-aura-tundra"
    || stormAuraItem(feature.actor)?.id !== feature.id) return;

  const { dialogUtils, itemUtils, queryUtils } = cat.utils;
  const candidates = token.parent.tokens.filter(target => target.actor && inStormAura(token, target));
  const selected = await dialogUtils.selectTargetDialog(feature.name, "选择获得临时生命的生物。", candidates, {
    type: "multiple", maxAmount: candidates.length, skipDeadAndUnconscious: false,
    userId: queryUtils.firstOwner(feature.actor, true)
  });
  if (selected?.result.length) {
    await useFreeAuraActivity(itemUtils.getActivityByIdentifier(feature, "storm-aura-temphp"), selected.result);
  }

  await freezeTundraTarget(feature.actor, token);
}

export const stormAura = {
  name: "风暴灵光",
  rules: "2014",
  version: "1.0.0",
  called: [{ pass: "actorRageBegin", macro: startAura, priority: 200 }],
  effect: [
    { pass: "actorDeleted", macro: endAura, priority: 200 },
    { pass: "actorUpdated", macro: endAura, priority: 200 }
  ],
  roll: [
    { pass: "itemPreTargeting", macro: selectAuraTargets, priority: 200 },
    { pass: "itemRollFinished", macro: finishTundraAura, priority: 200 }
  ]
};

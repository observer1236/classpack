import { stormEnvironment } from "./storm-environment.mjs";

async function applyShield(feature, rage, targetUuids) {
  const { actor } = feature;
  const environment = stormEnvironment(actor);
  if (!environment || !targetUuids.length || !rage.active) return;
  const resistance = feature.effects.find(effect => effect.flags.cat?.identifier === "shielding-storm-" + environment);
  if (!resistance) return;

  await cat.utils.effectUtils.createEffects(actor, [{
    name: feature.name, img: feature.img, type: "base", origin: feature.uuid,
    system: { origin: { item: feature.uuid } },
    flags: {
      dnd5e: { dependentOn: rage.uuid },
      cat: {
        identifier: "shielding-storm",
        config: { stormShieldTargets: targetUuids },
        macros: { aura: [{ source: "cat", identifier: "aura", rules: "all" }] },
        genericConfig: {
          cat: { aura: {
            radius: "10", dispositions: ["all"], includeSelf: false, walls: true,
            effect: resistance.id, filter: "dnd5e_classpack|2014|shielding-storm"
          } }
        }
      }
    }
  }]);
}

async function startShield({ document: feature, data: { token, effect: rage } }) {
  if (!token?.object || !stormEnvironment(feature.actor)) return;
  const { dialogUtils, queryUtils } = cat.utils;
  const candidates = token.parent.tokens.filter(target => target.actor && target !== token && !target.hidden);
  if (!candidates.length) return;
  const selected = await dialogUtils.selectTargetDialog(feature.name, "选择进入灵光时获得抗性的生物。", candidates, {
    type: "multiple", maxAmount: candidates.length, skipDeadAndUnconscious: false,
    userId: queryUtils.firstOwner(feature.actor, true)
  });
  if (selected?.result?.length) await applyShield(feature, rage, selected.result.map(target => target.uuid));
}

export async function refreshStormShield(actor, token, rage) {
  const feature = actor.items.find(item => item.system.identifier === "shielding-storm" && item.system.source.rules === "2014");
  if (!feature) return;
  const shield = actor.effects.find(effect => effect.active && effect.flags.cat?.identifier === "shielding-storm");
  if (!shield) return startShield({ document: feature, data: { token, effect: rage } });
  const targets = shield.flags.cat.config.stormShieldTargets;
  await cat.utils.documentUtils.deleteDocument(shield);
  await applyShield(feature, rage, targets);
}

function filterShieldTarget({ source, targetToken }) {
  const aura = cat.utils.actorUtils.getEffectByIdentifier(source, "shielding-storm");
  return aura?.flags.cat.config.stormShieldTargets.includes(targetToken.uuid) ?? false;
}

export const shieldingStorm = {
  name: "风暴之盾",
  rules: "2014",
  version: "1.0.0",
  called: [{ pass: "actorRageBegin", macro: startShield, priority: 190 }],
  aura: [{ pass: "filter", macro: filterShieldTarget, priority: 50 }]
};

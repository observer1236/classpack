import { isAllyInRangeWhoCanSeeOrHear, chooseWeaponAttack, equippedWeaponAttacks } from "./fighter-feature-utils.mjs";

async function inspire({ document: feature, workflow }) {
  const caster = workflow.tokenDocument;
  if (!caster || workflow.aborted || workflow.item.identifier !== "action-surge") return;
  const { actorUtils, dialogUtils, queryUtils, workflowUtils } = cat.utils;
  const eligible = caster.parent.tokens.filter(token => isAllyInRangeWhoCanSeeOrHear(caster, token)
    && !actorUtils.hasUsedReaction(token.actor) && !MidiQOL.checkIncapacitated(token.actor, false)
    && equippedWeaponAttacks(token.actor).length);
  if (!eligible.length) return;
  const limit = Number(feature.actor.system.scale?.["purple-dragon-knight"]?.["inspiring-surge"]?.value
    ?? (feature.actor.classes.fighter.system.levels >= 18 ? 2 : 1));
  const chosen = await dialogUtils.selectTargetDialog(feature.name, "选择可以用反应发动武器攻击的友方生物。",
    eligible, { type: "multiple", maxAmount: limit, userId: queryUtils.firstOwner(feature.actor, true) });
  for (const ally of chosen?.result ?? []) {
    if (actorUtils.hasUsedReaction(ally.actor)) continue;
    const userId = queryUtils.firstOwner(ally.actor, true);
    if (!await dialogUtils.confirm(feature.name, "使用反应发动一次武器攻击？", { userId })) continue;
    const attack = await chooseWeaponAttack(feature, equippedWeaponAttacks(ally.actor), userId);
    if (!attack) continue;
    const data = attack.toObject();
    data.activation = { ...data.activation, type: "reaction", value: 1, override: true };
    await workflowUtils.syntheticActivityDataRoll(data, attack.item, [], { userId, spellSlot: false, fast: false,
      options: { workflowOptions: { targetConfirmation: "always" } } });
  }
}

export const inspiringSurge = {
  name: "振奋之潮", rules: "2014", version: "1.0.0",
  roll: [{ pass: "actorRollFinished", macro: inspire, priority: 100 }]
};

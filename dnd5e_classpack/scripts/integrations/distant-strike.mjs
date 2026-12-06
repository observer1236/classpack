import {chooseAttack, rollWeapon} from "./ranger-rogue-weapon-attacks.mjs";

async function distantStrikeAction({document: feature, workflow}) {
  const token = workflow.tokenDocument;
  if (!token || workflow.aborted) return;
  const {combatUtils, dialogUtils, queryUtils, tokenUtils} = cat.utils;
  if (!combatUtils.isOwnTurn(token)) return;
  const userId = queryUtils.firstOwner(feature.actor, true);
  const attacks = new Set();
  const fighter = feature.actor.classes.fighter?.system.levels ?? 0;
  const number = fighter >= 20 ? 4 : fighter >= 11 ? 3 : 2;
  for (let i = 0; i <= number; i++) {
    const extra = i === number;
    if (extra && attacks.size < 2) break;
    if (await dialogUtils.confirm(feature.name, "在这次攻击前传送至多 10 尺？", {userId})) {
      await tokenUtils.teleportToken(token, {range: 10, userId});
    }
    const targets = extra ? token.parent.tokens.filter(target => !attacks.has(target.actor?.uuid)) : undefined;
    const selected = await chooseAttack(feature, token, targets);
    if (!selected) break;
    const attack = await rollWeapon(selected, "distant-strike");
    if (!attack?.attackRoll || attack.aborted) break;
    attacks.add(selected.target.actor.uuid);
  }
}

export const distantStrike = {
  name: "闪现打击", rules: "2014", version: "1.0.0",
  roll: [{pass: "itemRollFinished", macro: distantStrikeAction, priority: 200}]
};
